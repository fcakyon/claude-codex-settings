import {
  DEFAULT_LIMITS,
  DEFAULT_VERSION,
  inspectWidgetHtml,
  isNonEmpty,
  isObject,
  jsonPayloadChars,
  makeFinding,
  mcpRpc,
  paginateRpc,
  sha256Hex,
} from "./common.mjs";

const UI_MIME = "text/html;profile=mcp-app";
const GENERIC_TOOL_NAMES = new Set([
  "search",
  "list",
  "get",
  "create",
  "update",
  "delete",
  "fetch",
  "query",
  "run",
  "execute",
  "info",
  "status",
]);
const VALID_TASK_SUPPORT = new Set(["optional", "required", "forbidden"]);

/** Audit tool catalog hygiene, annotations, profile tool, MCP Apps views, Skills over MCP, and Tasks. */
export async function auditToolsAndExtensions(endpointUrl, discovery, opts = {}) {
  const findings = [];
  const token = opts.token || "";
  if (!opts.skipOAuth && !token) return findings;

  const protocolVersion = opts.protocol === "2025-11-25" ? "2025-11-25" : DEFAULT_VERSION;
  const timeoutMs = opts.timeoutMs;
  const maxTools = opts.maxTools ?? DEFAULT_LIMITS.maxTools;
  const maxToolListChars = opts.maxToolListChars ?? DEFAULT_LIMITS.maxToolListChars;
  const maxResultChars = opts.maxResultChars ?? DEFAULT_LIMITS.maxResultChars;
  const maxWidgetBytes = opts.maxWidgetBytes ?? DEFAULT_LIMITS.maxWidgetBytes;

  const listPage = await paginateRpc(endpointUrl, { token, protocolVersion, timeoutMs }, "tools/list", "tools");
  if (!listPage.ok) {
    findings.push(
      makeFinding(
        "tools-list",
        "tools",
        "FAIL",
        "high",
        listPage.cursorLoop ? "tools/list cursor loop detected" : "tools/list failed",
        listPage.lastResponse?.networkError || `Collected ${listPage.items.length} tool(s) before error (HTTP ${listPage.lastResponse?.status}).`,
      ),
    );
    return findings;
  }

  const tools = listPage.items;
  if (listPage.truncated) {
    findings.push(makeFinding("tools-list-truncated", "tools", "WARN", "medium", "tools/list hit pagination cap", `Stopped after ${tools.length} tool(s). Remaining tools were not audited.`));
  }
  findings.push(makeFinding("tools-list", "tools", "PASS", "none", "tools/list paginated cleanly", `${tools.length} tool(s), ${listPage.totalChars} serialized chars.`));

  for (const required of opts.requiredTools || []) {
    if (!tools.some((t) => t.name === required)) {
      findings.push(makeFinding(`required-tool-${required}`, "tools", "FAIL", "high", `Missing required tool ${required}`, "Declared via --require-tool."));
    }
  }

  findings.push(
    tools.length > maxTools || listPage.totalChars > maxToolListChars
      ? makeFinding(
          "tool-catalog-budget",
          "tools",
          "WARN",
          "medium",
          "Tool catalog exceeds recommended context budget",
          `${tools.length} tools (${maxTools} limit), ${listPage.totalChars} chars (${maxToolListChars} limit). Merge CRUD endpoints into workflow tools.`,
        )
      : makeFinding("tool-catalog-budget", "tools", "PASS", "none", "Tool catalog within context budget", `${tools.length}/${maxTools} tools, ${listPage.totalChars}/${maxToolListChars} chars.`),
  );

  evaluateToolHygiene(findings, tools, opts);

  const extensions = isObject(discovery?.capabilities?.extensions) ? discovery.capabilities.extensions : {};
  const extNames = Object.keys(extensions);
  const rpcCtx = { token, protocolVersion, timeoutMs };

  const [profileFindings, appFindings, skillFindings, taskFindings] = await Promise.all([
    evaluateProfileTool(endpointUrl, tools, { ...rpcCtx, maxResultChars, requireProfile: opts.requireProfileTool }),
    evaluateMcpApps(endpointUrl, tools, { ...rpcCtx, maxWidgetBytes, expectedAppHashes: opts.expectedAppHashes || {} }),
    "io.modelcontextprotocol/skills" in extensions ? evaluateSkillsExtension(endpointUrl, rpcCtx) : Promise.resolve([]),
    "io.modelcontextprotocol/tasks" in extensions ? evaluateTasksExtension(endpointUrl, rpcCtx) : Promise.resolve([]),
  ]);

  findings.push(
    ...profileFindings,
    ...appFindings,
    makeFinding("extensions-inventory", "extensions", "PASS", "none", "Advertised MCP extensions", extNames.length > 0 ? extNames.join(", ") : "None advertised in discovery capabilities."),
    ...skillFindings,
    ...taskFindings,
  );
  return findings;
}

function evaluateToolHygiene(findings, tools, opts) {
  const genericNames = [];
  const shortDescriptions = [];
  const missingTitles = [];
  const missingAnnotations = [];
  const contradictoryAnnotations = [];
  const invalidSchemas = [];
  const invalidTaskSupport = [];

  for (const tool of tools) {
    const isProfile = tool?._meta?.["openai/profile"] === true;
    const name = String(tool?.name || "");
    if (!isProfile && (GENERIC_TOOL_NAMES.has(name.toLowerCase()) || !/[_.-]/.test(name))) genericNames.push(name || "<unnamed>");
    if (!isNonEmpty(tool?.title)) missingTitles.push(name);
    const words = String(tool?.description || "").trim().split(/\s+/).filter(Boolean);
    if (words.length < 8) shortDescriptions.push(`${name}(${words.length}w)`);
    if (tool?.inputSchema !== undefined && (!isObject(tool.inputSchema) || tool.inputSchema.type !== "object")) invalidSchemas.push(name);

    const ann = tool?.annotations;
    const hasHint = isObject(ann) && ["readOnlyHint", "destructiveHint", "openWorldHint"].some((k) => typeof ann[k] === "boolean");
    if (!hasHint) missingAnnotations.push(name);
    if (isObject(ann) && ann.readOnlyHint === true && ann.destructiveHint === true) contradictoryAnnotations.push(name);

    const taskSupport = tool?.execution?.taskSupport;
    if (taskSupport !== undefined && !VALID_TASK_SUPPORT.has(taskSupport)) invalidTaskSupport.push(`${name}=${taskSupport}`);
  }

  if (genericNames.length > 0) findings.push(makeFinding("tool-namespacing", "tools", "WARN", "low", "Unprefixed or generic tool names", `Use <app>_<verb>_<object> prefix: ${genericNames.join(", ")}.`));
  if (missingTitles.length > 0) findings.push(makeFinding("tool-titles", "tools", "WARN", "low", "Tools missing human-readable title", missingTitles.join(", ")));
  if (shortDescriptions.length > 0) findings.push(makeFinding("tool-descriptions", "tools", "WARN", "medium", "Weak tool descriptions (<8 words)", shortDescriptions.join(", ")));
  if (invalidSchemas.length > 0) findings.push(makeFinding("tool-input-schemas", "tools", "FAIL", "medium", "Tool inputSchema must have type object", invalidSchemas.join(", ")));
  if (invalidTaskSupport.length > 0) findings.push(makeFinding("tool-task-support", "tools", "FAIL", "medium", "Invalid execution.taskSupport value", invalidTaskSupport.join(", ")));
  if (contradictoryAnnotations.length > 0) findings.push(makeFinding("tool-annotation-contradiction", "tools", "FAIL", "high", "Contradictory readOnlyHint and destructiveHint", contradictoryAnnotations.join(", ")));

  findings.push(
    missingAnnotations.length > 0
      ? makeFinding("tool-annotations", "tools", opts.requireToolAnnotations ? "FAIL" : "WARN", opts.requireToolAnnotations ? "medium" : "low", "Tools missing safety hint annotations", missingAnnotations.join(", "))
      : makeFinding("tool-annotations", "tools", "PASS", "none", "Tool safety annotations complete", `Checked ${tools.length} tool(s).`),
  );
}

async function evaluateProfileTool(endpointUrl, tools, { token, protocolVersion, maxResultChars, requireProfile, timeoutMs }) {
  const profiles = tools.filter((t) => t?._meta?.["openai/profile"] === true);
  if (profiles.length > 1) return [makeFinding("profile-tool", "branding", "FAIL", "high", "Multiple openai/profile tools declared", profiles.map((p) => p.name).join(", "))];
  if (profiles.length === 0) {
    return requireProfile ? [makeFinding("profile-tool", "branding", "FAIL", "medium", "Missing openai/profile tool", "Declare one read-only profile tool with _meta['openai/profile']=true.")] : [];
  }

  const [profile] = profiles;
  if (!isObject(profile.outputSchema) || profile.annotations?.readOnlyHint !== true) {
    return [makeFinding("profile-tool", "branding", "FAIL", "medium", `Profile tool ${profile.name} missing readOnlyHint or outputSchema`, "Mark readOnlyHint: true and declare outputSchema.")];
  }
  const callRes = await mcpRpc(endpointUrl, { token, method: "tools/call", params: { name: profile.name, arguments: {} }, protocolVersion, timeoutMs });
  const chars = jsonPayloadChars(callRes);
  const ok = !callRes.networkError && callRes.status === 200 && !callRes.error && callRes.result?.isError !== true && chars <= maxResultChars && isNonEmpty(callRes.result?.structuredContent?.id);
  return [
    ok
      ? makeFinding("profile-tool", "branding", "PASS", "none", `Profile tool ${profile.name} verified`, `Returned stable non-empty structuredContent.id (${chars} chars).`)
      : makeFinding("profile-tool", "branding", "FAIL", "high", `Profile tool ${profile.name} call failed`, callRes.networkError || `HTTP ${callRes.status}, chars=${chars}, missing structuredContent.id.`),
  ];
}

function findReadText(res, uri, mimeType) {
  if (res.networkError || res.status !== 200) return { item: null, error: res.networkError || `HTTP ${res.status}.` };
  const contents = Array.isArray(res.result?.contents) ? res.result.contents : [];
  const item = contents.find((c) => c?.uri === uri && (!mimeType || c?.mimeType === mimeType));
  if (!isNonEmpty(item?.text)) return { item: null, error: mimeType ? `Expected ${mimeType} HTML payload.` : `HTTP ${res.status}.` };
  return { item, error: "" };
}

function resolveToolUiUri(tool) {
  const nested = tool?._meta?.ui?.resourceUri;
  const flat = tool?._meta?.["ui/resourceUri"];
  const chosen = isNonEmpty(nested) ? nested : flat;
  return { nested, flat, chosen };
}

async function evaluateMcpApps(endpointUrl, tools, { token, protocolVersion, maxWidgetBytes, expectedAppHashes, timeoutMs }) {
  const findings = [];
  const expectedEntries = Object.entries(expectedAppHashes || {});
  const appTools = tools.filter((t) => t?._meta?.ui?.resourceUri !== undefined || t?._meta?.["ui/resourceUri"] !== undefined);

  const deprecatedFlat = [];
  const mismatchedUris = [];
  const invalidUris = [];
  const viewByUri = new Map();

  for (const tool of appTools) {
    const { nested, flat, chosen } = resolveToolUiUri(tool);
    if (isNonEmpty(flat)) deprecatedFlat.push({ name: tool.name, alone: !isNonEmpty(nested) });
    if (isNonEmpty(nested) && isNonEmpty(flat) && nested !== flat) mismatchedUris.push(tool.name);
    if (!isNonEmpty(chosen) || !chosen.startsWith("ui://")) {
      invalidUris.push(tool.name);
      continue;
    }
    viewByUri.set(chosen, "");
  }

  if (deprecatedFlat.length > 0) {
    const anyAlone = deprecatedFlat.some((d) => d.alone);
    findings.push(
      makeFinding(
        "mcp-apps-deprecated-flat-uri",
        "ui",
        "WARN",
        anyAlone ? "medium" : "low",
        "Tools emit deprecated flat _meta['ui/resourceUri']",
        `Use nested _meta.ui.resourceUri only on: ${deprecatedFlat.map((d) => d.name).join(", ")}.`,
      ),
    );
  }
  if (mismatchedUris.length > 0) {
    findings.push(makeFinding("mcp-apps-uri-mismatch", "ui", "FAIL", "medium", "Conflicting ui.resourceUri and ui/resourceUri", mismatchedUris.join(", ")));
  }
  if (invalidUris.length > 0) {
    findings.push(makeFinding("mcp-apps-uri", "ui", "FAIL", "high", "Invalid ui:// resource URI", invalidUris.join(", ")));
  }

  if (viewByUri.size > 0) {
    const uris = [...viewByUri.keys()];
    const reads = await Promise.all(
      uris.map((uri) =>
        mcpRpc(endpointUrl, { token, method: "resources/read", params: { uri }, protocolVersion, timeoutMs }).then((res) => ({ uri, res })),
      ),
    );

    for (const { uri, res } of reads) {
      const { item: view, error: readErr } = findReadText(res, uri, UI_MIME);
      if (!view) {
        findings.push(
          makeFinding(`mcp-apps-read-${uri}`, "ui", "FAIL", "high", `MCP App resource unreadable: ${uri}`, readErr),
        );
        continue;
      }
      const hasCsp = isObject(view?._meta?.ui?.csp);
      if (!hasCsp) {
        findings.push(makeFinding(`mcp-apps-csp-${uri}`, "ui", "FAIL", "medium", `MCP App missing _meta.ui.csp: ${uri}`, "Declare explicit csp.connectDomains and csp.resourceDomains."));
      }
      inspectWidgetHtml(findings, { html: view.text, key: uri, category: "ui", prefix: "mcp-apps", maxWidgetBytes, cspOk: hasCsp });
      viewByUri.set(uri, sha256Hex(view.text));
    }
  }

  for (const [toolName, expectedHash] of expectedEntries) {
    const tool = tools.find((t) => t.name === toolName);
    const uri = tool ? resolveToolUiUri(tool).chosen : "";
    const actualHash = uri ? viewByUri.get(uri) || "" : "";
    findings.push(
      actualHash && actualHash === expectedHash
        ? makeFinding(`mcp-apps-hash-${toolName}`, "ui", "PASS", "none", `MCP App hash matches build for ${toolName}`, expectedHash.slice(0, 12))
        : makeFinding(`mcp-apps-hash-${toolName}`, "ui", "FAIL", "high", `MCP App hash mismatch for ${toolName}`, `Expected ${expectedHash.slice(0, 12)}, got ${(actualHash || "missing").slice(0, 12)}.`),
    );
  }
  return findings;
}

async function evaluateSkillsExtension(endpointUrl, { token, protocolVersion, timeoutMs }) {
  const findings = [];
  const skillPage = await paginateRpc(endpointUrl, { token, protocolVersion, timeoutMs }, "skills/list", "skills");
  if (!skillPage.ok) {
    findings.push(
      makeFinding(
        "skills-list",
        "extensions",
        "FAIL",
        "high",
        skillPage.cursorLoop ? "skills/list cursor loop detected" : "skills/list failed",
        skillPage.lastResponse?.networkError || `HTTP ${skillPage.lastResponse?.status || "unknown"}.`,
      ),
    );
    return findings;
  }

  const skills = skillPage.items;
  if (skillPage.truncated) {
    findings.push(makeFinding("skills-list-truncated", "extensions", "WARN", "medium", "skills/list hit pagination cap", `Stopped after ${skills.length} skill(s).`));
  }

  const schemaErrors = [];
  const validSkills = [];
  for (const skill of skills) {
    const hasUri = isNonEmpty(skill?.uri) && skill.uri.startsWith("skill://");
    if (!hasUri) schemaErrors.push(`${skill?.uri || "<no-uri>"} invalid uri`);
    if (!isNonEmpty(skill?.frontmatter?.name) || !isNonEmpty(skill?.frontmatter?.description)) schemaErrors.push(`${skill?.uri || "<skill>"} missing frontmatter name or description`);
    if (skill?.resources !== "dynamic" && !Array.isArray(skill?.resources)) schemaErrors.push(`${skill?.uri || "<skill>"} resources must be array or "dynamic"`);
    if (hasUri) validSkills.push(skill);
  }
  findings.push(
    schemaErrors.length === 0
      ? makeFinding("skills-list", "extensions", "PASS", "none", "Skills over MCP catalog valid", `${skills.length} skill(s) listed cleanly.`)
      : makeFinding("skills-list", "extensions", "FAIL", "medium", "Invalid skills/list metadata", schemaErrors.join(", ")),
  );

  const sampled = await Promise.all(
    validSkills.slice(0, 5).map(async (skill) => {
      const [getRes, readRes] = await Promise.all([
        mcpRpc(endpointUrl, { token, method: "skills/get", params: { uri: skill.uri }, protocolVersion, timeoutMs }),
        mcpRpc(endpointUrl, { token, method: "resources/read", params: { uri: skill.uri }, protocolVersion, timeoutMs }),
      ]);
      return { skill, getRes, readRes };
    }),
  );

  for (const { skill, getRes, readRes } of sampled) {
    const label = skill.frontmatter?.name || skill.uri;
    if (getRes.networkError || getRes.status !== 200 || getRes.error || getRes.result?.skill?.uri !== skill.uri) {
      findings.push(makeFinding(`skills-get-${label}`, "extensions", "FAIL", "medium", `skills/get failed for ${skill.uri}`, getRes.networkError || `HTTP ${getRes.status}.`));
    }
    const { item, error: readErr } = findReadText(readRes, skill.uri);
    if (!item) {
      findings.push(makeFinding(`skills-read-${label}`, "extensions", "FAIL", "high", `Skill SKILL.md unreadable: ${skill.uri}`, readErr));
      continue;
    }
    const staticEntry = Array.isArray(skill.resources) ? skill.resources.find((r) => r?.uri === skill.uri && isNonEmpty(r.digest)) : null;
    if (staticEntry?.digest?.startsWith("sha256:")) {
      const expectedHex = staticEntry.digest.slice("sha256:".length).toLowerCase();
      const actualHex = sha256Hex(item.text);
      findings.push(
        actualHex === expectedHex
          ? makeFinding(`skills-digest-${label}`, "extensions", "PASS", "none", `Skill digest verified: ${label}`, expectedHex.slice(0, 12))
          : makeFinding(`skills-digest-${label}`, "extensions", "FAIL", "high", `Skill SHA-256 digest mismatch: ${skill.uri}`, `Expected ${expectedHex.slice(0, 12)}, got ${actualHex.slice(0, 12)}.`),
      );
    }
  }
  return findings;
}

async function evaluateTasksExtension(endpointUrl, { token, protocolVersion, timeoutMs }) {
  const probe = await mcpRpc(endpointUrl, {
    token,
    method: "tasks/get",
    params: { taskId: "remote-mcp-audit-nonexistent-0000" },
    protocolVersion,
    timeoutMs,
  });
  const detailText = [probe.error?.message, probe.error?.data, typeof probe.body === "string" ? probe.body : ""].filter(Boolean).join(" ");
  const leaksTrace = /\bat\s+\S+\s+\(|goroutine\s+\d+|panic:|Traceback \(most recent call/i.test(detailText);
  if (probe.networkError || probe.status >= 500 || leaksTrace || !isObject(probe.error)) {
    return [
      makeFinding("tasks-unknown-id", "extensions", "FAIL", "high", "tasks/get mishandled unknown taskId", probe.networkError || `HTTP ${probe.status}, leaksTrace=${leaksTrace}, error=${detailText.slice(0, 120) || "missing JSON-RPC error"}.`),
    ];
  }
  return [makeFinding("tasks-unknown-id", "extensions", "PASS", "none", "tasks/get unknown ID probe", `Returned clean JSON-RPC error (${probe.error.code}).`)];
}
