#!/usr/bin/env node
// Static auditor for AI-slop UI patterns listed in RULES. Zero dependencies, Node 18.3+.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs as parseCliArgs } from "node:util";

import { audit, formatText } from "./lib/audit.mjs";
import { RULES, RULE_SET } from "./lib/constants.mjs";
import { maskSource } from "./lib/mask.mjs";

export { RULES, audit, maskSource };

function parseCli(argv) {
  const { values, positionals } = parseCliArgs({
    args: argv,
    strict: true,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      "include-tests": { type: "boolean", default: false },
      rule: { type: "string", multiple: true },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) return { help: true };
  const rules = [];
  for (const entry of values.rule ?? []) {
    for (const id of entry.split(",")) {
      const trimmed = id.trim();
      if (!RULE_SET.has(trimmed)) throw new Error(`Unknown rule '${trimmed}'. Available: ${RULES.join(", ")}`);
      rules.push(trimmed);
    }
  }
  if (positionals.length === 0) throw new Error("Provide at least one file or directory path to audit");
  for (const p of positionals) if (!fs.existsSync(p)) throw new Error(`Path not found: ${p}`);
  return { paths: positionals, rules: rules.length ? rules : null, json: values.json, includeTests: values["include-tests"] };
}

function main(argv) {
  const opts = parseCli(argv);
  if (opts.help) {
    console.log(
      "Usage: audit-ui-slop.mjs <path...> [--json] [--rule <id[,id...]>] [--include-tests]\n" +
        `Rules: ${RULES.join(", ")}\n` +
        "Exit codes: 0 = clean, 1 = findings printed, 2 = usage error.",
    );
    return 0;
  }
  const result = audit({ paths: opts.paths, rules: opts.rules, includeTests: opts.includeTests });
  console.log(opts.json ? JSON.stringify(result, null, 2) : formatText(result, process.cwd()));
  return result.findings.length > 0 ? 1 : 0;
}

const isEntrypoint = (() => {
  try {
    return Boolean(process.argv[1]) && fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(path.resolve(process.argv[1]));
  } catch {
    return false;
  }
})();

if (isEntrypoint) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`audit-ui-slop: ${error.message}`);
    process.exitCode = 2;
  }
}
