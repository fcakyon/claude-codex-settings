import { fetchJsonDoc, isNonEmpty, makeFinding } from "./common.mjs";

const REVERSE_DNS_NAME_RE = /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/;
const EXPECTED_CARD_SCHEMA = "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json";

/** Audit SEP-2127 Server Card and /.well-known/ai-catalog.json pre-connection discovery concurrently. */
export async function auditServerCard(endpointUrl, opts = {}) {
  const parsed = new URL(endpointUrl);
  const timeoutMs = opts.timeoutMs;
  const [missStatus, missSeverity] = opts.requireServerCard ? ["FAIL", "medium"] : ["WARN", "low"];

  const cardUrl = `${parsed.origin}${parsed.pathname.replace(/\/$/, "")}/server-card`;
  const catalogUrl = new URL("/.well-known/ai-catalog.json", parsed.origin).href;

  const [cardRes, catRes] = await Promise.all([
    fetchJsonDoc(cardUrl, timeoutMs),
    fetchJsonDoc(catalogUrl, timeoutMs),
  ]);

  const findings = [];
  evaluateCard(findings, cardUrl, cardRes, missStatus, missSeverity);
  evaluateCatalog(findings, catRes, missStatus, missSeverity);
  return { findings, serverCard: cardRes.doc };
}

function evaluateCard(findings, cardUrl, res, missStatus, missSeverity) {
  if (res.error) {
    findings.push(makeFinding("server-card", "discovery", missStatus, missSeverity, "Server Card probe failed", res.error));
    return;
  }
  if (!res.ok) {
    findings.push(
      makeFinding(
        "server-card",
        "discovery",
        missStatus,
        missSeverity,
        "SEP-2127 Server Card not found",
        `${new URL(cardUrl).pathname} returned HTTP ${res.status}. Publish static metadata for pre-connection discovery.`,
      ),
    );
    return;
  }
  const cardDoc = res.doc;
  if (!cardDoc) {
    findings.push(makeFinding("server-card", "discovery", "FAIL", "medium", "Invalid Server Card JSON", `${cardUrl} returned 200 without valid JSON.`));
    return;
  }

  const problems = [];
  if (cardDoc.$schema !== EXPECTED_CARD_SCHEMA) problems.push(`$schema must be "${EXPECTED_CARD_SCHEMA}"`);
  if (!isNonEmpty(cardDoc.name) || !REVERSE_DNS_NAME_RE.test(cardDoc.name)) problems.push("name must use reverse-DNS format (domain/server)");
  if (!isNonEmpty(cardDoc.version)) problems.push("missing version");
  if (!isNonEmpty(cardDoc.description)) problems.push("missing description");

  findings.push(
    problems.length > 0
      ? makeFinding("server-card", "discovery", "FAIL", "medium", "SEP-2127 Server Card invalid", problems.join(", "))
      : makeFinding("server-card", "discovery", "PASS", "none", "SEP-2127 Server Card valid", `${cardDoc.name} v${cardDoc.version} at ${new URL(cardUrl).pathname}.`),
  );

  const dynamicKeys = ["tools", "resources", "prompts"].filter((k) => k in cardDoc);
  if (dynamicKeys.length > 0) {
    findings.push(
      makeFinding(
        "server-card-static-only",
        "discovery",
        "WARN",
        "medium",
        "Dynamic primitives embedded in Server Card",
        `Omit ${dynamicKeys.join(", ")} from static Server Card and serve them from authenticated discovery.`,
      ),
    );
  }
}

function evaluateCatalog(findings, res, missStatus, missSeverity) {
  if (res.error) {
    findings.push(makeFinding("ai-catalog", "discovery", missStatus, missSeverity, "AI Catalog probe failed", res.error));
    return;
  }
  if (!res.ok) {
    findings.push(makeFinding("ai-catalog", "discovery", missStatus, missSeverity, "AI Catalog not published", `/.well-known/ai-catalog.json returned HTTP ${res.status}.`));
    return;
  }
  const catDoc = res.doc;
  const entries = Array.isArray(catDoc?.entries) ? catDoc.entries : [];
  const hasCardEntry = entries.some(
    (entry) =>
      entry &&
      typeof entry === "object" &&
      isNonEmpty(entry.identifier) &&
      entry.type === "application/mcp-server-card+json" &&
      (isNonEmpty(entry.url) || Boolean(entry.data && typeof entry.data === "object")),
  );
  findings.push(
    catDoc && isNonEmpty(catDoc.specVersion) && hasCardEntry
      ? makeFinding("ai-catalog", "discovery", "PASS", "none", "AI Catalog lists MCP Server Card", `${entries.length} catalog entry(ies) at /.well-known/ai-catalog.json.`)
      : makeFinding("ai-catalog", "discovery", "FAIL", "medium", "AI Catalog missing valid Server Card entry", 'Include specVersion and an entry with type "application/mcp-server-card+json".'),
  );
}
