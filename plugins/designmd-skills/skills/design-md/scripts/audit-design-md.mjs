#!/usr/bin/env node
/**
 * Zero-dependency auditor for Google-spec DESIGN.md files across repositories.
 * Checks YAML token blocks, canonical section ordering, token references,
 * WCAG AA contrast ratios, and AGENTS.md/CLAUDE.md wiring.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const CANONICAL_SECTIONS = [
  "Overview",
  "Colors",
  "Typography",
  "Layout",
  "Elevation & Depth",
  "Shapes",
  "Motion & Micro-interaction",
  "Voice & Content Strategy",
  "Components",
  "Do's and Don'ts",
];

const SECTION_ALIASES = new Map([
  ["overview", "Overview"],
  ["brand & style", "Overview"],
  ["colors", "Colors"],
  ["typography", "Typography"],
  ["layout", "Layout"],
  ["layout & spacing", "Layout"],
  ["elevation & depth", "Elevation & Depth"],
  ["elevation", "Elevation & Depth"],
  ["shapes", "Shapes"],
  ["motion & micro-interaction", "Motion & Micro-interaction"],
  ["motion & micro-interactions", "Motion & Micro-interaction"],
  ["motion", "Motion & Micro-interaction"],
  ["voice & content strategy", "Voice & Content Strategy"],
  ["components", "Components"],
  ["do's and don'ts", "Do's and Don'ts"],
]);

const KNOWN_TOP_KEYS = new Set([
  "version",
  "name",
  "description",
  "omitted",
  "colors",
  "typography",
  "spacing",
  "rounded",
  "components",
]);

const COMPONENT_SUBTOKENS = new Set([
  "backgroundColor",
  "textColor",
  "typography",
  "rounded",
  "padding",
  "size",
  "height",
  "width",
]);

const MD3_STANDARD_FAMILIES = new Set([
  "primary",
  "secondary",
  "tertiary",
  "error",
  "surface",
  "background",
  "outline",
]);

function stripCommentsAndQuotes(raw) {
  let s = raw.trim();
  if (!s) return "";
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  const hashIdx = s.indexOf(" #");
  if (hashIdx >= 0) s = s.slice(0, hashIdx).trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

/**
 * Minimal indentation-based YAML mapper sufficient for DESIGN.md front matter and token blocks.
 */
function parseSimpleYaml(text) {
  const root = {};
  const stack = [{ indent: -1, obj: root }];
  const lines = text.replace(/\r\n/g, "\n").split("\n");

  for (const rawLine of lines) {
    if (!rawLine.trim() || rawLine.trim().startsWith("#")) continue;
    const indent = rawLine.search(/\S/);
    const line = rawLine.trim();
    if (line.startsWith("- ")) {
      const top = stack[stack.length - 1];
      if (!Array.isArray(top.parentArr)) {
        const arr = [];
        if (top.parentObj && top.parentKey) {
          top.parentObj[top.parentKey] = arr;
          top.parentArr = arr;
        }
      }
      if (Array.isArray(top.parentArr)) {
        top.parentArr.push(stripCommentsAndQuotes(line.slice(2)));
      }
      continue;
    }

    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = stripCommentsAndQuotes(line.slice(0, colonIdx));
    const rest = line.slice(colonIdx + 1).trim();

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1].obj;
    if (!rest || rest.startsWith("#")) {
      const child = {};
      parent[key] = child;
      stack.push({ indent, obj: child, parentObj: parent, parentKey: key });
    } else {
      parent[key] = stripCommentsAndQuotes(rest);
    }
  }
  return root;
}

function flattenMap(obj, prefix = "", out = new Map()) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      flattenMap(v, key, out);
    } else {
      out.set(key, v);
    }
  }
  return out;
}

const srgbByte = (linear) => {
  const v = Math.min(1, Math.max(0, linear));
  return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
};

function hueDegrees(raw) {
  const v = parseFloat(raw);
  if (raw.endsWith("turn")) return v * 360;
  if (raw.endsWith("grad")) return v * 0.9;
  if (raw.endsWith("rad")) return (v * 180) / Math.PI;
  return raw === "none" ? 0 : v;
}

/** Parse a hex, rgb(), hsl() or oklch() color into sRGB channels (0-255) and alpha (0-1). */
function parseColor(val) {
  if (typeof val !== "string") return null;
  const s = val.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (hex) {
    const h = hex[1].length <= 4 ? [...hex[1]].map((c) => c + c).join("") : hex[1];
    return { rgb: [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)), alpha: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
  }
  const fn = /^(rgba?|hsla?|oklch)\(([^()]*)\)$/.exec(s);
  const parts = fn?.[2].split(/[\s,/]+/).filter(Boolean) ?? [];
  if (parts.length < 3 || parts.length > 4) return null;
  // Percentages scale to `full`, and CSS `none` reads as zero.
  const num = (raw, full) => (raw === "none" ? 0 : raw.endsWith("%") ? (parseFloat(raw) / 100) * full : parseFloat(raw));
  const alpha = parts[3] === undefined ? 1 : num(parts[3], 1);
  let rgb;
  if (fn[1].startsWith("rgb")) {
    rgb = parts.slice(0, 3).map((raw) => num(raw, 255));
  } else if (fn[1].startsWith("hsl")) {
    const [sat, light] = [parseFloat(parts[1]) / 100, parseFloat(parts[2]) / 100];
    const hue12 = (((hueDegrees(parts[0]) / 30) % 12) + 12) % 12;
    const a = sat * Math.min(light, 1 - light);
    rgb = [0, 8, 4].map((n) => {
      const k = (n + hue12) % 12;
      return 255 * (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    });
  } else {
    const [L, C, h] = [num(parts[0], 1), num(parts[1], 0.4), (hueDegrees(parts[2]) * Math.PI) / 180];
    const [a, b] = [C * Math.cos(h), C * Math.sin(h)];
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const k = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * k,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * k,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * k,
    ].map(srgbByte);
  }
  if ([...rgb, alpha].some((v) => !Number.isFinite(v))) return null;
  return { rgb: rgb.map((v) => Math.min(255, Math.max(0, v))), alpha: Math.min(1, Math.max(0, alpha)) };
}

function relativeLuminance([r, g, b]) {
  const chan = [r, g, b].map((v) => {
    const srgb = v / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
}

function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function md3Family(name) {
  let n = name.replace(/^on-/, "").replace(/^inverse-/, "").replace(/^on-/, "");
  n = n.replace(/-container.*$/, "").replace(/-fixed.*$/, "").replace(/-(dim|bright|tint|variant)$/, "");
  return n;
}

export function extractYamlAndSections(markdown) {
  const norm = String(markdown || "").replace(/\r\n/g, "\n");
  const blocks = [];
  const fm = norm.match(/^---\n([\s\S]*?)\n---(?=\n|$)/);
  if (fm) blocks.push({ source: "frontmatter", parsed: parseSimpleYaml(fm[1]) });

  const sections = [];
  // The file's lines with front matter and code left empty, so an index still gives the line number
  const prose = [];
  let fence = null;
  for (const line of norm.replace(fm?.[0] ?? "", (yaml) => yaml.replace(/[^\n]/g, "")).split("\n")) {
    const [, marker, info] = line.match(/^\s*(`{3,}|~{3,})(.*)$/) ?? [];
    const opens = !fence && marker && !(marker[0] === "`" && info.includes("`"));
    prose.push(fence || opens ? "" : line);
    if (opens) {
      fence = { marker, lang: info.trim().toLowerCase(), lines: [] };
    } else if (fence && marker?.startsWith(fence.marker) && !info.trim()) {
      if (fence.lang === "yaml" || fence.lang === "yml") {
        blocks.push({ source: "codeblock", parsed: parseSimpleYaml(fence.lines.join("\n")) });
      }
      fence = null;
    } else if (fence) {
      fence.lines.push(line);
    } else {
      const h2 = line.match(/^##\s+(.+?)\s*$/);
      if (h2) sections.push(h2[1].trim());
    }
  }

  return { hasFrontmatter: Boolean(fm), blocks, sections, prose };
}

const MAX_RULE_WORDS = 80;
const MAX_DOCUMENT_WORDS = 5000;
const countWords = (text) => text.split(/\s+/).filter(Boolean).length;

/** Warn about rules and files too long for a reader, or an agent, to hold while designing one screen. */
function lintLength(markdown, prose) {
  const findings = [];
  const total = countWords(markdown);
  if (total > MAX_DOCUMENT_WORDS) {
    findings.push({
      severity: "warning",
      rule: "long-document",
      path: "",
      message: `${total} words. Keep DESIGN.md under ${MAX_DOCUMENT_WORDS}: delete what the code, a token or a neighboring rule already says.`,
    });
  }
  let rule = null;
  const closeRule = () => {
    if (rule?.words > MAX_RULE_WORDS) {
      findings.push({
        severity: "warning",
        rule: "long-rule",
        path: `line ${rule.line}`,
        message: `${rule.words} words in one rule. State one rule in at most ${MAX_RULE_WORDS} and delete the history and exceptions behind it.`,
      });
    }
    rule = null;
  };
  prose.forEach((line, index) => {
    // Table rows are lookups, read one cell at a time
    if (/^\s*(?:$|#|\|)/.test(line)) return closeRule();
    if (/^\s*(?:[-*+]|\d+[.)])\s/.test(line)) closeRule();
    rule ??= { line: index + 1, words: 0 };
    rule.words += countWords(line);
  });
  closeRule();
  return findings;
}

export function lintDesignMarkdown(markdown) {
  const { hasFrontmatter, blocks, sections, prose } = extractYamlAndSections(markdown);
  const findings = lintLength(markdown, prose);
  const topKeys = {};
  const seenKeys = new Map();

  for (const b of blocks) {
    for (const [k, v] of Object.entries(b.parsed)) {
      if (seenKeys.has(k)) {
        findings.push({
          severity: "error",
          rule: "duplicate-key",
          path: k,
          message: `Top-level YAML key "${k}" is defined more than once across YAML blocks.`,
        });
      }
      seenKeys.set(k, b.source);
      topKeys[k] = v;
    }
  }

  if (!hasFrontmatter && blocks.length === 0) {
    findings.push({
      severity: "error",
      rule: "missing-tokens",
      path: "",
      message: "DESIGN.md defines no YAML front matter or fenced YAML token blocks.",
    });
  } else if (!topKeys.name) {
    findings.push({
      severity: "warning",
      rule: "missing-name",
      path: "name",
      message: "DESIGN.md front matter should declare `name`.",
    });
  }

  for (const k of Object.keys(topKeys)) {
    if (!KNOWN_TOP_KEYS.has(k)) {
      findings.push({
        severity: "warning",
        rule: "token-like-ignored",
        path: k,
        message: `"${k}" is outside the published @google/design.md top-level keys (${[...KNOWN_TOP_KEYS].join(", ")}).`,
      });
    }
  }

  // Canonical sections order and duplicate check
  const seenSections = new Set();
  const canonicalOrderMap = new Map(CANONICAL_SECTIONS.map((s, idx) => [s, idx]));
  const knownSections = [];
  for (const rawHeading of sections) {
    const key = rawHeading.toLowerCase();
    const canonical = SECTION_ALIASES.get(key) || rawHeading;
    if (seenSections.has(canonical)) {
      findings.push({
        severity: "error",
        rule: "duplicate-section",
        path: rawHeading,
        message: `Duplicate section heading "## ${rawHeading}" (canonical: ${canonical}).`,
      });
    }
    seenSections.add(canonical);
    if (canonicalOrderMap.has(canonical)) {
      knownSections.push(canonical);
    }
  }
  for (let i = 0; i < knownSections.length - 1; i += 1) {
    const cur = knownSections[i];
    const nxt = knownSections[i + 1];
    if (canonicalOrderMap.get(cur) > canonicalOrderMap.get(nxt)) {
      findings.push({
        severity: "warning",
        rule: "section-order",
        path: nxt,
        message: `Section "${cur}" appears before "${nxt}", which is out of canonical order.`,
      });
      break;
    }
  }

  const colorMap = flattenMap(topKeys.colors);
  const typoMap = topKeys.typography && typeof topKeys.typography === "object" ? Object.keys(topKeys.typography) : [];
  const spacingMap = flattenMap(topKeys.spacing);
  const roundedMap = flattenMap(topKeys.rounded);

  const symbolTable = new Map();
  for (const [k, v] of colorMap) symbolTable.set(`colors.${k}`, v);
  if (topKeys.typography && typeof topKeys.typography === "object") {
    for (const [k, v] of Object.entries(topKeys.typography)) {
      symbolTable.set(`typography.${k}`, v);
    }
  }
  for (const [k, v] of spacingMap) symbolTable.set(`spacing.${k}`, v);
  for (const [k, v] of roundedMap) symbolTable.set(`rounded.${k}`, v);

  if (colorMap.size > 0 && !colorMap.has("primary")) {
    findings.push({
      severity: "warning",
      rule: "missing-primary",
      path: "colors",
      message: "Colors are defined without top-level `colors.primary`.",
    });
  }
  if (colorMap.size > 0 && typoMap.length === 0) {
    findings.push({
      severity: "warning",
      rule: "missing-typography",
      path: "typography",
      message: "Colors are defined without any `typography` tokens.",
    });
  }
  if ((colorMap.size > 0 || typoMap.length > 0) && (spacingMap.size === 0 || roundedMap.size === 0)) {
    findings.push({
      severity: "info",
      rule: "missing-sections",
      path: "",
      message: "Consider defining both `spacing` and `rounded` scale tokens.",
    });
  }

  // A dark overlay that matches the dark surface lets popovers and toasts vanish into cards.
  const darkOverlay = parseColor(colorMap.get("dark.overlay"));
  const darkSurface = parseColor(colorMap.get("dark.surface"));
  if (darkOverlay?.alpha === 1 && darkSurface?.alpha === 1 && contrastRatio(darkOverlay.rgb, darkSurface.rgb) < 1.05) {
    findings.push({
      severity: "warning",
      rule: "dark-overlay-flat",
      path: "colors.dark.overlay",
      message: `colors.dark.overlay (${colorMap.get("dark.overlay")}) sits flat on colors.dark.surface (${colorMap.get("dark.surface")}). Lift dark.overlay one step above dark.surface so popovers and toasts separate from cards.`,
    });
  }

  const referencedPaths = new Set();
  const components = topKeys.components && typeof topKeys.components === "object" ? topKeys.components : {};

  const resolveValue = (val, pathLabel) => {
    if (typeof val !== "string") return val;
    const refMatch = val.match(/^\{([^}]+)\}$/);
    if (!refMatch) return val;
    const refPath = refMatch[1];
    referencedPaths.add(refPath);
    if (!symbolTable.has(refPath)) {
      findings.push({
        severity: "error",
        rule: "broken-ref",
        path: pathLabel,
        message: `Unresolved token reference "${val}".`,
      });
      return null;
    }
    return symbolTable.get(refPath);
  };

  for (const [compName, props] of Object.entries(components)) {
    if (!props || typeof props !== "object") continue;
    for (const propName of Object.keys(props)) {
      if (!COMPONENT_SUBTOKENS.has(propName)) {
        findings.push({
          severity: "warning",
          rule: "unknown-component-property",
          path: `components.${compName}.${propName}`,
          message: `Unknown component property "${propName}" outside spec sub-tokens.`,
        });
      }
    }
    const bgVal = resolveValue(props.backgroundColor, `components.${compName}.backgroundColor`);
    const fgVal = resolveValue(props.textColor, `components.${compName}.textColor`);
    for (const [k, v] of Object.entries(props)) {
      if (k !== "backgroundColor" && k !== "textColor") {
        resolveValue(v, `components.${compName}.${k}`);
      }
    }
    const bg = parseColor(bgVal);
    const fg = parseColor(fgVal);
    // A translucent background depends on what sits behind it, so only an opaque one gets a ratio.
    if (bg?.alpha === 1 && fg) {
      const ratio = contrastRatio(fg.rgb.map((v, i) => v * fg.alpha + bg.rgb[i] * (1 - fg.alpha)), bg.rgb);
      if (ratio < 4.5) {
        findings.push({
          severity: "warning",
          rule: "contrast-ratio",
          path: `components.${compName}`,
          message: `textColor (${fgVal}) on backgroundColor (${bgVal}) contrast is ${ratio.toFixed(2)}:1 (< 4.5:1 WCAG AA).`,
        });
      }
    }
  }

  if (Object.keys(components).length > 0) {
    const referencedFamilies = new Set();
    for (const p of referencedPaths) {
      if (p.startsWith("colors.")) referencedFamilies.add(md3Family(p.slice("colors.".length)));
    }
    for (const colorKey of colorMap.keys()) {
      const fullPath = `colors.${colorKey}`;
      if (referencedPaths.has(fullPath)) continue;
      if (!colorKey.includes(".")) {
        const fam = md3Family(colorKey);
        if (referencedFamilies.has(fam) || MD3_STANDARD_FAMILIES.has(fam)) continue;
      }
      findings.push({
        severity: "warning",
        rule: "orphaned-tokens",
        path: fullPath,
        message: `Color token "${colorKey}" is defined but never referenced in components.`,
      });
    }
  }

  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;
  const infos = findings.filter((f) => f.severity === "info").length;

  return {
    findings,
    summary: {
      errors,
      warnings,
      infos,
      colors: colorMap.size,
      typography: typoMap.length,
      spacing: spacingMap.size,
      rounded: roundedMap.size,
      components: Object.keys(components).length,
      sections: sections.length,
    },
  };
}

export function findDesignFile(targetPath) {
  const abs = path.resolve(targetPath || ".");
  if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return abs;
  for (const candidate of ["DESIGN.md", ".stitch/DESIGN.md", "docs/DESIGN.md"]) {
    const full = path.join(abs, candidate);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
  }
  return null;
}

export function auditRepository(targetPath = ".", { runCli = false } = {}) {
  const abs = path.resolve(targetPath || ".");
  const designFile = findDesignFile(abs);
  if (!designFile) {
    return {
      ok: false,
      root: abs,
      designFile: null,
      findings: [
        {
          severity: "error",
          rule: "missing-design-md",
          path: "DESIGN.md",
          message: "No DESIGN.md found at DESIGN.md or .stitch/DESIGN.md.",
        },
      ],
      summary: { errors: 1, warnings: 0, infos: 0 },
    };
  }

  const repoRoot = fs.statSync(abs).isDirectory() ? abs : path.dirname(designFile);
  const content = fs.readFileSync(designFile, "utf8");
  const report = lintDesignMarkdown(content);

  // Check AGENTS.md / CLAUDE.md linkage when inside a directory
  for (const guide of ["AGENTS.md", "CLAUDE.md"]) {
    const guidePath = path.join(repoRoot, guide);
    if (fs.existsSync(guidePath)) {
      const guideText = fs.readFileSync(guidePath, "utf8");
      if (!guideText.includes("DESIGN.md")) {
        report.findings.push({
          severity: "info",
          rule: "agents-linkage",
          path: guide,
          message: `${guide} does not reference DESIGN.md.`,
        });
        report.summary.infos += 1;
      }
      break;
    }
  }

  let cliSummary = null;
  if (runCli) {
    const out = execFileSync("npx", ["--yes", "@google/design.md", "lint", "--format", "json", designFile], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const parsed = JSON.parse(out);
    cliSummary = parsed.summary || null;
  }

  return {
    ok: report.summary.errors === 0 && report.summary.warnings === 0 && (!cliSummary || (cliSummary.errors === 0 && cliSummary.warnings === 0)),
    root: repoRoot,
    designFile,
    ...report,
    ...(cliSummary ? { cliSummary } : {}),
  };
}

if (process.argv[1] && fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1])) {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        cli: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
    if (values.help) {
      console.log("Usage: node scripts/audit-design-md.mjs [repo-or-file] [--cli] [--json]");
      process.exit(0);
    }
    const result = auditRepository(positionals[0] || ".", { runCli: values.cli });
    if (values.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(
        `DESIGN.md audit (${result.designFile || result.root}): errors=${result.summary.errors} warnings=${result.summary.warnings} infos=${result.summary.infos}`,
      );
      for (const f of result.findings) {
        console.log(`  [${f.severity.toUpperCase()}] ${f.rule}${f.path ? ` (${f.path})` : ""}: ${f.message}`);
      }
      if (result.cliSummary) {
        console.log(
          `  [@google/design.md CLI] errors=${result.cliSummary.errors} warnings=${result.cliSummary.warnings}`,
        );
      }
    }
    process.exitCode = result.ok ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
