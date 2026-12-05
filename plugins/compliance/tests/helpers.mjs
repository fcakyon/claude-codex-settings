import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

export const HARDENED_HTML_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": "default-src 'self'; frame-ancestors 'self'; object-src 'none'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "referrer-policy": "strict-origin-when-cross-origin",
};

export const GOOGLE_PRIVACY_TEXT =
  "Adheres to the Google API Services User Data Policy including Limited Use. Does not use data to train generalized AI models. Human access requires consent. Users can revoke and delete data.\n";

/** Create an ephemeral loopback directory and clean it up when the test finishes. */
export function makeTempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Index a findings list by finding ID. */
export function indexById(findings) {
  return Object.fromEntries(findings.map((finding) => [finding.id, finding]));
}

/** Start a local HTTP fixture server and close it cleanly when the test completes. */
export async function startFixtureServer(t, handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const addr = server.address();
  return `http://127.0.0.1:${addr.port}`;
}

/** Start a fixture server returning hardened HTML headers on an exact route allowlist. */
export function startHardenedRouteServer(t, routes, extraHeaders = {}) {
  const allowed = new Set(routes);
  return startFixtureServer(t, (req, res) => {
    if (allowed.has(req.url)) {
      res.writeHead(200, { ...HARDENED_HTML_HEADERS, ...extraHeaders });
      res.end("<html><body>ok</body></html>");
      return;
    }
    res.writeHead(404).end();
  });
}

/** Run a CLI script synchronously (use only for local offline args like --repo without HTTP requests to this process). */
export function runCliSync(cliPath, args, opts = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: "utf8", ...opts });
}

/** Run a CLI script asynchronously so local HTTP fixture servers in this process can serve concurrent requests. */
export function runCliAsync(cliPath, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], { stdio: ["ignore", "pipe", "pipe"], ...opts });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ status: code, stdout, stderr }));
  });
}
