#!/usr/bin/env node

import { execFile } from "node:child_process";
import { setDefaultResultOrder } from "node:dns";
import { accessSync, constants as fsConstants, statSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter as pathDelimiter, join as joinPath, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

setDefaultResultOrder("ipv4first");

const execFileAsync = promisify(execFile);
const MAX_JSON_LENGTH = 100_000;
const TIMEOUT_MS = 10_000;
const DATE_PROPERTIES = new Set([
  "dateCreated",
  "datePublished",
  "dateModified",
  "startDate",
  "endDate",
  "priceValidUntil",
  "validFrom",
  "validThrough",
]);
const URL_PROPERTIES = new Set(["url", "logo", "image", "item", "target", "sameAs", "license"]);
const ISO_8601 =
  /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const ABSOLUTE_URL = /^https?:\/\//i;
const LOOPBACK_HOST = /^(?:(?:.+\.)?localhost\.?|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[?(?:::1|::|::ffff:7f00:[0-9a-f]{1,4})\]?)$/i;
const SOFTWARE_APP_TYPES = new Set(["SoftwareApplication", "WebApplication", "MobileApplication"]);
const CHROME_CANDIDATES = [
  "google-chrome-stable",
  "google-chrome",
  "chromium",
  "chromium-browser",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/opt/google/chrome/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
];

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const asArray = (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
const isLoopbackHost = (hostname) => LOOPBACK_HOST.test(hostname) || /\.local$/i.test(hostname);
const stringValues = (value) =>
  typeof value === "string" ? [value] : Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
const typesOf = (node) => stringValues(node["@type"]);
const isEmptyValue = (value) =>
  value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);

function indexNodesById(root) {
  const byId = new Map();
  const seen = new WeakSet();
  const visit = (value) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!isObject(value) || seen.has(value)) return;
    seen.add(value);
    if (typeof value["@id"] === "string" && value["@id"].trim() && Object.keys(value).length > 1) {
      byId.set(value["@id"], value);
    }
    for (const fieldValue of Object.values(value)) visit(fieldValue);
  };
  visit(root);
  return byId;
}

function evaluateRichResults(value, nodeTypes, resolveNode, richResults, warnings) {
  const appType = nodeTypes.find((type) => SOFTWARE_APP_TYPES.has(type));
  if (appType) {
    const offers = asArray(value.offers).map(resolveNode).filter(isObject);
    const pricedOffers = offers.filter((offer) => !isEmptyValue(offer.price));
    const missing = [];
    if (pricedOffers.length === 0) {
      missing.push("offers.price");
    } else {
      const needsCurrency = pricedOffers.some((offer) => {
        const numericPrice =
          typeof offer.price === "number"
            ? offer.price
            : typeof offer.price === "string" && offer.price.trim() !== ""
              ? Number(offer.price)
              : NaN;
        return Number.isFinite(numericPrice) && numericPrice > 0 && isEmptyValue(offer.priceCurrency);
      });
      if (needsCurrency) missing.push("offers.priceCurrency");
    }
    if (isEmptyValue(value.aggregateRating) && isEmptyValue(value.review)) {
      missing.push("aggregateRating or review");
    }
    if (missing.length > 0) {
      const detail = `${appType} is missing ${missing.join(" and ")} for Google Software App rich-result eligibility (add ratings or reviews only when shown on the page).`;
      warnings.push(detail);
      richResults.push({ type: appType, status: "ineligible", missing, detail });
    } else {
      richResults.push({
        type: appType,
        status: "eligible",
        detail: `${appType} includes offers.price and aggregateRating or review for Google Software App rich-result eligibility.`,
      });
    }
  }

  if (nodeTypes.includes("FAQPage")) {
    const detail = "Google retired FAQPage rich results for all sites on May 7, 2026. Keep FAQPage only for other consumers and do not expect a Google rich result.";
    warnings.push(detail);
    richResults.push({ type: "FAQPage", status: "retired", detail });
  }
  if (nodeTypes.includes("HowTo")) {
    const detail = "Google retired HowTo rich results in 2023. Keep HowTo only for other consumers and do not expect a Google rich result.";
    warnings.push(detail);
    richResults.push({ type: "HowTo", status: "retired", detail });
  }
  if (nodeTypes.includes("WebSite")) {
    const actions = asArray(value.potentialAction).map(resolveNode).filter(isObject);
    if (actions.some((action) => typesOf(action).includes("SearchAction"))) {
      const detail = 'Google retired the sitelinks search box rich result (SearchAction) in November 2024. Keep WebSite "name" and "url" because they still set the site name.';
      warnings.push(detail);
      richResults.push({ type: "WebSite", feature: "SearchAction", status: "retired", detail });
    }
  }
  if (nodeTypes.includes("Event")) {
    const locations = asArray(value.location).map(resolveNode).filter(isObject);
    const hasVirtual = locations.some((loc) => typesOf(loc).includes("VirtualLocation"));
    const hasPhysicalWithAddress = locations.some(
      (loc) => typesOf(loc).includes("Place") && !isEmptyValue(loc.address),
    );
    const detail = !hasPhysicalWithAddress
      ? hasVirtual
        ? "Event location uses only VirtualLocation without a physical Place and address. Online-only events are not eligible for Google Event rich results."
        : "Event location lacks a physical Place with an address required for Google Event rich-result eligibility."
      : "";
    if (!hasPhysicalWithAddress) {
      warnings.push(detail);
      richResults.push({ type: "Event", status: "ineligible", missing: ["Place.address"], detail });
    } else {
      richResults.push({
        type: "Event",
        status: "eligible",
        detail: "Event includes a physical Place with an address for Google Event rich-result eligibility.",
      });
    }
  }
}

/**
 * Validate a parsed JSON-LD document against required/recommended field tables, value formats, and rich-result rules.
 */
export function validateDocument(document, { required = {}, recommended = {}, origin = null } = {}) {
  const errors = [];
  const warnings = [];
  const types = [];
  const richResults = [];

  if (isObject(document) && !document["@context"]) {
    warnings.push('Top level is missing "@context": "https://schema.org".');
  }

  const byId = indexNodesById(document);
  const resolveNode = (value) =>
    isObject(value) && typeof value["@id"] === "string" && typesOf(value).length === 0
      ? (byId.get(value["@id"]) ?? value)
      : value;

  const seen = new WeakSet();
  let entityCount = 0;

  const walk = (value, { checkShape, topLevel }) => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item, { checkShape, topLevel });
      return;
    }
    if (!isObject(value) || seen.has(value)) return;
    seen.add(value);

    const hasGraph = Array.isArray(value["@graph"]);
    if (hasGraph) walk(value["@graph"], { checkShape: true, topLevel: true });

    const nodeTypes = typesOf(value);
    if (nodeTypes.length === 0) {
      if (topLevel && !hasGraph) errors.push("An entity has no @type.");
    } else {
      entityCount++;
      types.push(...nodeTypes);
      if (checkShape) {
        for (const type of nodeTypes) {
          for (const [kind, table, target] of [["required", required, errors], ["recommended", recommended, warnings]]) {
            for (const property of table[type] ?? []) {
              if (isEmptyValue(value[property])) {
                target.push(`${type} is missing the ${kind} property "${property}".`);
              }
            }
          }
        }
        evaluateRichResults(value, nodeTypes, resolveNode, richResults, warnings);
      }
    }

    const label = nodeTypes[0] ?? "node";
    const isListItem = nodeTypes.includes("ListItem");
    for (const [key, fieldValue] of Object.entries(value)) {
      if (key === "@graph") continue;
      if (typeof fieldValue === "string" && DATE_PROPERTIES.has(key) && !ISO_8601.test(fieldValue)) {
        errors.push(`${label}.${key} is not an ISO 8601 date: "${fieldValue}".`);
      }
      if (URL_PROPERTIES.has(key)) {
        for (const candidate of stringValues(fieldValue)) {
          if (!ABSOLUTE_URL.test(candidate)) {
            errors.push(`${label}.${key} must be an absolute URL: "${candidate}".`);
            continue;
          }
          const parsed = URL.parse(candidate);
          if (parsed && isLoopbackHost(parsed.hostname) && (!origin || parsed.origin !== origin)) {
            const message = `${label}.${key} points to a local host: "${candidate}".`;
            if (origin) errors.push(message);
            else warnings.push(message);
          }
        }
      }
      const nextCheckShape =
        key === "itemListElement" ||
        ((key === "item" || key === "mainEntity") && isObject(fieldValue) && typesOf(fieldValue).length > 0 && (key === "mainEntity" || isListItem));
      walk(fieldValue, { checkShape: nextCheckShape, topLevel: false });
    }
  };

  walk(document, { checkShape: true, topLevel: true });

  if (entityCount === 0 && errors.length === 0) {
    errors.push("No JSON-LD entity found. Expected an object, an array, or an @graph.");
  }

  return { errors, richResults, types, valid: errors.length === 0, warnings };
}

export async function loadTables() {
  const [requiredRaw, recommendedRaw] = await Promise.all([
    readFile(new URL("../references/required-properties.json", import.meta.url), "utf8"),
    readFile(new URL("../references/recommended-properties.json", import.meta.url), "utf8"),
  ]);
  return { required: JSON.parse(requiredRaw), recommended: JSON.parse(recommendedRaw) };
}

function extractJsonLdScripts(html) {
  const blocks = [];
  const tokenRe = /<!--[\s\S]*?-->|<script\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script\s*>/gi;
  for (const match of html.matchAll(tokenRe)) {
    if (match[1] === undefined) continue;
    const typeMatch = match[1].match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const mime = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? "").split(";")[0].trim().toLowerCase();
    if (mime === "application/ld+json") {
      const content = match[2].trim();
      if (content) blocks.push(content);
    }
  }
  return blocks;
}

function canonicalJsonKey(raw) {
  try {
    const normalize = (value) => {
      if (Array.isArray(value)) return value.map(normalize);
      if (isObject(value)) {
        return Object.fromEntries(Object.keys(value).sort().map((k) => [k, normalize(value[k])]));
      }
      return value;
    };
    return `json:${JSON.stringify(normalize(JSON.parse(raw)))}`;
  } catch {
    return `raw:${String(raw).trim()}`;
  }
}

function isExecutableFile(filePath) {
  try {
    if (!statSync(filePath).isFile()) return false;
    accessSync(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveExecutable(cmd) {
  if (!cmd) return null;
  if (cmd.includes("/") || cmd.includes("\\")) return isExecutableFile(cmd) ? cmd : null;
  for (const dir of (process.env.PATH ?? "").split(pathDelimiter)) {
    if (!dir) continue;
    const candidate = joinPath(dir, cmd);
    if (isExecutableFile(candidate)) return candidate;
  }
  return null;
}

const SANDBOX_ERR_RE = /no usable sandbox|without --no-sandbox|zygote|namespace|setuid|sandbox/i;

function formatChromeError(err, timeoutMs) {
  if (err?.killed || err?.code === "ETIMEDOUT") {
    return `Headless Chrome timed out after ${timeoutMs} ms.`;
  }
  const stderrLines = String(err?.stderr ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const fatalLine = stderrLines.find((line) => /\b(?:ERROR|FATAL)\b|No usable|without --no-sandbox/i.test(line));
  return fatalLine || String(err?.message ?? "").trim().split(/\r?\n/)[0] || stderrLines[0] || "Headless Chrome execution failed.";
}

export function findChromePath(explicitPath = null) {
  const requested = explicitPath !== null ? explicitPath.trim() : (process.env.CHROME_PATH?.trim() || null);
  if (requested !== null) return resolveExecutable(requested);
  for (const candidate of CHROME_CANDIDATES) {
    const resolved = resolveExecutable(candidate);
    if (resolved) return resolved;
  }
  return null;
}

export async function renderDomWithChrome(targetUrl, { chromePath = null, timeoutMs = 20_000 } = {}) {
  const parsed = URL.parse(targetUrl);
  if (!parsed || !/^https?:$/i.test(parsed.protocol)) {
    return { available: false, chromePath: null, error: "Chrome render requires an http:// or https:// URL." };
  }
  if (parsed.username || parsed.password) {
    return { available: false, chromePath: null, error: "Chrome render URL must not embed credentials." };
  }
  const binary = findChromePath(chromePath);
  if (!binary) {
    return {
      available: false,
      chromePath: null,
      error: "Headless Chrome/Chromium binary not found. Pass --chrome <binary> or set CHROME_PATH.",
    };
  }
  const userDataDir = await mkdtemp(joinPath(tmpdir(), "seo-chrome-"));
  const baseArgs = [
    "--headless=new",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    `--user-data-dir=${userDataDir}`,
    "--dump-dom",
    "--virtual-time-budget=5000",
  ];
  const loopback = isLoopbackHost(parsed.hostname);
  if (loopback) baseArgs.push("--no-proxy-server");
  const env = { ...process.env };
  for (const key of ["DISPLAY", "WAYLAND_DISPLAY", "DBUS_SESSION_BUS_ADDRESS"]) delete env[key];
  if (loopback) {
    for (const key of ["http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "all_proxy"]) {
      delete env[key];
    }
  }
  const runOnce = async (extraArgs) =>
    execFileAsync(binary, [...baseArgs, ...extraArgs, parsed.href], {
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      env,
    });

  try {
    let lastError = "Headless Chrome execution failed.";
    for (const extraArgs of [[], ["--no-sandbox"]]) {
      try {
        const { stdout } = await runOnce(extraArgs);
        if (stdout && /<html[\s>]/i.test(stdout)) {
          return { available: true, chromePath: binary, usedNoSandbox: extraArgs.length > 0, html: stdout };
        }
        throw new Error("Headless Chrome exited without DOM output.");
      } catch (err) {
        lastError = formatChromeError(err, timeoutMs);
        const errText = `${err?.stderr ?? ""}\n${err?.message ?? ""}`;
        const canRetrySandbox =
          extraArgs.length === 0 &&
          err?.code !== "ENOENT" &&
          err?.code !== "EACCES" &&
          !err?.killed &&
          SANDBOX_ERR_RE.test(errText);
        if (!canRetrySandbox) break;
      }
    }
    return { available: false, chromePath: binary, error: lastError };
  } finally {
    await rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function validateFromUrl(parsedUrl, tables, { render = false, chromePath = null } = {}) {
  if (parsedUrl.username || parsedUrl.password) {
    return {
      url: parsedUrl.href,
      blocks: 0,
      errors: ["Schema URL must not embed credentials."],
      richResults: [],
      types: [],
      valid: false,
      warnings: [],
    };
  }
  const response = await fetch(parsedUrl.href, {
    headers: { accept: "text/html,application/xhtml+xml", "user-agent": "SEOAudit/1.0" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel();
    return {
      url: response.url,
      blocks: 0,
      errors: [`HTTP ${response.status} fetching ${response.url}.`],
      richResults: [],
      types: [],
      valid: false,
      warnings: [],
      ...(render ? { rendered: { available: false, error: `HTTP ${response.status} fetching ${response.url}.` } } : {}),
    };
  }
  const isHtml = /html/i.test(response.headers.get("content-type") ?? "");
  const html = await response.text();
  const rawBlocks = extractJsonLdScripts(html);
  const origin = new URL(response.url).origin;

  let renderMeta = null;
  let taggedBlocks = rawBlocks.map((raw) => ({ source: "server", raw }));
  let clientOnlyCount = 0;

  if (render) {
    if (!isHtml) {
      renderMeta = { available: false, error: "Entry URL did not return HTML." };
    } else {
      const renderRes = await renderDomWithChrome(response.url, { chromePath });
      if (renderRes.available) {
        const domBlocks = extractJsonLdScripts(renderRes.html);
        const serverCounts = new Map();
        for (const raw of rawBlocks) {
          const key = canonicalJsonKey(raw);
          serverCounts.set(key, (serverCounts.get(key) ?? 0) + 1);
        }
        const clientOnlyBlocks = [];
        for (const domBlock of domBlocks) {
          const key = canonicalJsonKey(domBlock);
          const remaining = serverCounts.get(key) ?? 0;
          if (remaining > 0) serverCounts.set(key, remaining - 1);
          else clientOnlyBlocks.push(domBlock);
        }
        clientOnlyCount = clientOnlyBlocks.length;
        taggedBlocks = [
          ...taggedBlocks,
          ...clientOnlyBlocks.map((raw) => ({ source: "client-only", raw })),
        ];
        renderMeta = {
          available: true,
          chromePath: renderRes.chromePath,
          usedNoSandbox: renderRes.usedNoSandbox,
          serverBlocks: rawBlocks.length,
          renderedBlocks: domBlocks.length,
          clientOnlyBlocks: clientOnlyCount,
        };
      } else {
        renderMeta = { available: false, error: renderRes.error };
      }
    }
  }

  const errors = [];
  const warnings = [];
  const types = [];
  const richResults = [];
  const blockDetails = [];

  if (render && renderMeta && !renderMeta.available) {
    warnings.push(`Headless Chrome unavailable (${renderMeta.error}). Only server-rendered JSON-LD was checked.`);
  }
  if (taggedBlocks.length === 0) {
    warnings.push(
      render && renderMeta?.available
        ? "No JSON-LD blocks found in server HTML or rendered DOM."
        : "No server-rendered JSON-LD blocks found. Check rendered DOM if injected client side.",
    );
  }
  if (render && renderMeta?.available && rawBlocks.length === 0 && clientOnlyCount > 0) {
    warnings.push(
      `No server-rendered JSON-LD blocks found. ${clientOnlyCount} client-only block(s) injected via JavaScript (crawlers that skip JS may miss them).`,
    );
  }

  for (const [index, { source, raw }] of taggedBlocks.entries()) {
    const label = render ? `Block ${index + 1} (${source})` : `Block ${index + 1}`;
    if (raw.length > MAX_JSON_LENGTH) {
      const message = `${label} exceeds ${MAX_JSON_LENGTH} characters.`;
      errors.push(message);
      blockDetails.push({ index: index + 1, source, types: [], valid: false, errors: [message], warnings: [], richResults: [] });
      continue;
    }
    let doc;
    try {
      doc = JSON.parse(raw);
    } catch (error) {
      const message = `${label} is not valid JSON: ${error.message}`;
      errors.push(message);
      blockDetails.push({ index: index + 1, source, types: [], valid: false, errors: [message], warnings: [], richResults: [] });
      continue;
    }
    const blockResult = validateDocument(doc, { ...tables, origin });
    const tagMsg = (msg) => (render && source === "client-only" ? `[client-only] ${msg}` : msg);
    const taggedErrors = blockResult.errors.map(tagMsg);
    const taggedWarnings = blockResult.warnings.map(tagMsg);
    const taggedRich = blockResult.richResults.map((entry) => (render ? { ...entry, source } : entry));
    errors.push(...taggedErrors);
    warnings.push(...taggedWarnings);
    types.push(...blockResult.types);
    richResults.push(...taggedRich);
    blockDetails.push({
      index: index + 1,
      source,
      types: blockResult.types,
      valid: blockResult.valid,
      errors: taggedErrors,
      warnings: taggedWarnings,
      richResults: taggedRich,
    });
  }

  return {
    url: response.url,
    blocks: taggedBlocks.length,
    errors,
    richResults,
    types,
    valid: errors.length === 0,
    warnings,
    ...(render
      ? {
          sources: { server: rawBlocks.length, "client-only": renderMeta?.available ? clientOnlyCount : null },
          blockDetails,
          rendered: renderMeta,
        }
      : {}),
  };
}

const USAGE = "Usage: node scripts/validate_schema.mjs <jsonld-file|-|--url https://... [--render] [--chrome <binary>]>";
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolvePath(process.argv[1]);
if (isMain) {
  let parsedArgs;
  try {
    parsedArgs = parseArgs({
      args: process.argv.slice(2),
      allowPositionals: true,
      options: {
        url: { type: "string" },
        render: { type: "boolean", default: false },
        chrome: { type: "string" },
      },
    });
  } catch {
    console.error(USAGE);
    process.exit(2);
  }

  const { values, positionals } = parsedArgs;
  let result = { errors: [], richResults: [], types: [], valid: false, warnings: [] };
  const finish = (exitCode) => {
    result.valid = result.errors.length === 0;
    console.log(JSON.stringify(result, null, 2));
    process.exit(exitCode ?? (result.valid ? 0 : 1));
  };

  if (values.url !== undefined) {
    const parsedUrl = URL.parse(values.url);
    if (positionals.length !== 0 || !parsedUrl || !/^https?:$/i.test(parsedUrl.protocol)) {
      console.error(USAGE);
      process.exit(2);
    }
    try {
      const tables = await loadTables();
      result = await validateFromUrl(parsedUrl, tables, {
        render: values.render,
        chromePath: values.chrome ?? null,
      });
      finish();
    } catch (error) {
      result.errors.push(error.message);
      finish(1);
    }
  } else if (positionals.length !== 1 || values.render || values.chrome !== undefined) {
    console.error(USAGE);
    process.exit(2);
  } else {
    const inputPath = positionals[0];
    let jsonld;
    try {
      jsonld =
        inputPath === "-"
          ? await new Promise((resolve, reject) => {
              let data = "";
              process.stdin.setEncoding("utf8");
              process.stdin.on("data", (chunk) => {
                data += chunk;
              });
              process.stdin.on("end", () => resolve(data));
              process.stdin.on("error", reject);
            })
          : await readFile(inputPath, "utf8");
    } catch (error) {
      result.errors.push(`Could not read JSON-LD: ${error.message}`);
      finish();
    }

    if (jsonld.length === 0) {
      result.errors.push("JSON-LD input is empty.");
      finish();
    }
    if (jsonld.length > MAX_JSON_LENGTH) {
      result.errors.push(`JSON-LD exceeds ${MAX_JSON_LENGTH} characters.`);
      finish();
    }

    let document;
    try {
      document = JSON.parse(jsonld);
    } catch (error) {
      result.errors.push(`Not valid JSON: ${error.message}`);
      finish();
    }

    let tables;
    try {
      tables = await loadTables();
    } catch (error) {
      result.errors.push(`Could not read the property maps: ${error.message}`);
      finish();
    }

    result = validateDocument(document, tables);
    finish();
  }
}
