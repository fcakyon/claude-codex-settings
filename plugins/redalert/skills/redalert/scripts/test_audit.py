"""Unit tests for the read-only native OpenShip failure logging audit script."""

import io
import json
import re
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

import audit


class AuditTests(unittest.TestCase):
    def test_excludes_sensitive_tests_logs_and_vendored(self):
        """Skip hidden dirs, case variants, hyphenated sensitive files, tests, vendored deps, and symlinks."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            skipped_files = [
                ".env",
                ".env.local",
                "app.log",
                "server.key",
                "cert.pem",
                "salary_notes.py",
                "tax-return.py",
                "TAX-RETURN.ts",
                "bank-statement.js",
                "private-key.go",
                "my-income.ts",
                "id-rsa.py",
                "id-ed25519.go",
                "pay-slip.ts",
                ".secret_cache/hidden.go",
                "Tests/helper.go",
                "SECRETS/token.py",
                "node_modules/a/index.js",
                "vendor/a/a.go",
                "pb_data/data.db",
                "a_test.go",
                "a.test.ts",
                "test-a.mjs",
                "test_a.py",
                "FeatureTESTS.swift",
            ]
            for rel in skipped_files:
                target = root / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text("catch {}\n", encoding="utf-8")
            outside = Path(tmp) / "outside.go"
            outside.write_text("package main\n", encoding="utf-8")
            outside_dir = Path(tmp) / "outside_dir"
            outside_dir.mkdir()
            (outside_dir / "ext.go").write_text("package main\n", encoding="utf-8")
            (root / "linked.go").symlink_to(outside)
            (root / "linked_dir").symlink_to(outside_dir)
            (root / "broken_link.go").symlink_to(Path(tmp) / "missing.go")
            (root / "app.go").write_text("package app\n", encoding="utf-8")
            (root / "incoming.go").write_text("package app\n", encoding="utf-8")

            report = audit.scan_repo("repo", root)
            self.assertEqual(report["files_scanned"], 2)
            self.assertEqual(report["findings"], [])
            skipped = report["files_skipped"]
            self.assertGreaterEqual(skipped.get("excluded_dir", 0), 6)
            self.assertGreaterEqual(skipped.get("excluded_file", 0), 17)
            self.assertEqual(skipped.get("symlink", 0), 3)

    def test_output_never_leaks_raw_lines_or_secrets(self):
        """Never emit raw source lines, credentials, tokens, or emails in findings."""
        sentinels = [
            "sk-proj-FAKESECRET999",
            "Bearer super-secret-token-xyz",
            "private@example.com",
            "UNIQUE_RAW_MARKER_777",
        ]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "demo"
            root.mkdir()
            (root / "server.ts").write_text(
                "\n".join(
                    [
                        f'console.error("UNIQUE_RAW_MARKER_777", authorization, "{sentinels[0]}")',
                        f'const hdr = "{sentinels[1]}"',
                        f'console.log("user", "{sentinels[2]}", password)',
                        f"try {{ work() }} catch {{ /* {sentinels[3]} */ }}",
                    ]
                )
                + "\n",
                encoding="utf-8",
            )
            json_buf = io.StringIO()
            text_buf = io.StringIO()
            with redirect_stdout(json_buf):
                audit.main([str(root), "--json"])
            with redirect_stdout(text_buf):
                audit.main([str(root)])
            for output in (json_buf.getvalue(), text_buf.getvalue()):
                for sentinel in sentinels:
                    self.assertNotIn(sentinel, output)
                self.assertNotIn(str(root), output)

    def test_detects_all_eight_categories_and_confidence(self):
        """Trigger findings across all eight categories with evidence and heuristic labels."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "multi"
            (root / "web").mkdir(parents=True)
            (root / "server").mkdir(parents=True)
            (root / "web" / "Panel.tsx").write_text(
                "export function Panel() {\n"
                "  fetch('/items').catch(() => [])\n"
                "  return null\n"
                "}\n",
                encoding="utf-8",
            )
            (root / "app.py").write_text(
                "def run():\n"
                "    try:\n"
                "        step()\n"
                "    except Exception:\n"
                "        pass\n",
                encoding="utf-8",
            )
            (root / "server" / "main.go").write_text(
                "package main\n"
                "import (\n"
                '    "bufio"\n'
                '    "net/http"\n'
                '    "os"\n'
                '    "github.com/pocketbase/pocketbase"\n'
                ")\n"
                "func main() {\n"
                "    app := pocketbase.New()\n"
                "    _ = app.Save(nil)\n"
                "    sc := bufio.NewScanner(os.Stdin)\n"
                "    for sc.Scan() {\n"
                "        _ = sc.Text()\n"
                "    }\n"
                "    go func() {\n"
                "        work()\n"
                "    }()\n"
                "    _ = http.StatusOK\n"
                "}\n",
                encoding="utf-8",
            )
            (root / "server" / "auth.ts").write_text(
                "export async function POST() {\n"
                "  try {\n"
                "    return verify()\n"
                "  } catch {\n"
                "    return new Response(null, { status: 401 })\n"
                "  }\n"
                "}\n",
                encoding="utf-8",
            )
            (root / "server" / "warn.ts").write_text(
                "export function check(password: string) {\n"
                "  console.error(password)\n"
                "  return new Buffer('x')\n"
                "}\n",
                encoding="utf-8",
            )

            report = audit.scan_repo("multi", root)
            counts = report["counts"]
            for category in audit.CATEGORIES:
                self.assertGreater(counts["by_category"][category], 0, f"missing category {category}")
            self.assertGreater(counts["by_confidence"]["evidence"], 0)
            self.assertGreater(counts["by_confidence"]["heuristic"], 0)
            for item in report["findings"]:
                self.assertRegex(item["location"], r"^[^:]+:\d+$")
                self.assertTrue(item["verify"])

    def test_recognizes_existing_redalert_instrumentation(self):
        """Avoid false positives for valid native OpenShip Go, Next TS, and Next JS instrumentation."""
        with tempfile.TemporaryDirectory() as tmp:
            go_app = Path(tmp) / "goapp"
            go_app.mkdir()
            (go_app / "redalert.go").write_text(
                "package main\n"
                'import ("encoding/json"\n"os"\n"github.com/pocketbase/pocketbase/core")\n'
                "func redalert(level, journey, code string) {\n"
                '    _ = json.NewEncoder(os.Stderr).Encode(map[string]any{"openship": "application.failure", "level": level, "journey": journey, "code": code})\n'
                "}\n"
                "func bindRedalert(se *core.ServeEvent) {}\n",
                encoding="utf-8",
            )
            (go_app / "main.go").write_text(
                "package main\n"
                'import "github.com/pocketbase/pocketbase"\n'
                "func save(app *pocketbase.PocketBase) error {\n"
                "    if err := app.Save(nil)\x3b err != nil {\n"
                "        return nil, err\n"
                "    }\n"
                "    return nil\n"
                "}\n"
                "func main() {\n"
                "    app := pocketbase.New()\n"
                "    bindRedalert(nil)\n"
                "    _ = app\n"
                "}\n",
                encoding="utf-8",
            )
            (go_app / "model.py").write_text("def load(m):\n    return m.eval()\n", encoding="utf-8")
            go_lib = Path(tmp) / "golib"
            go_lib.mkdir()
            (go_lib / "helper.go").write_text("package mylib\nfunc Helper() {}\n", encoding="utf-8")

            next_app = Path(tmp) / "nextapp"
            (next_app / "app" / "api" / "demo").mkdir(parents=True)
            (next_app / "instrumentation.ts").write_text(
                "export const onRequestError = (_e: unknown, _r: unknown, ctx: { routePath: string }) => {\n"
                '  console.error(JSON.stringify({ openship: "application.failure", level: "error", journey: ctx.routePath, code: "request_failed" }))\n'
                "}\n",
                encoding="utf-8",
            )
            (next_app / "app" / "api" / "demo" / "route.ts").write_text(
                "export async function POST() {\n"
                '  console.error(JSON.stringify({ openship: "application.failure", level: "error", journey: "demo", code: "failed" }))\n'
                "  return Response.json({ error: 'boom' }, { status: 502 })\n"
                "}\n",
                encoding="utf-8",
            )

            next_js = Path(tmp) / "nextjs"
            (next_js / "src" / "app" / "en").mkdir(parents=True)
            (next_js / "next.config.js").write_text("module.exports = {}\n", encoding="utf-8")
            (next_js / "src" / "instrumentation.js").write_text(
                "export const onRequestError = (_e, _r, ctx) => {\n"
                '  console.error(JSON.stringify({ openship: "application.failure", level: "error", journey: ctx.routePath, code: "request_failed" }))\n'
                "}\n",
                encoding="utf-8",
            )
            (next_js / "src" / "app" / "en" / "error.js").write_text(
                "export default function ErrorPage() { return null }\n",
                encoding="utf-8",
            )

            self.assertEqual(audit.scan_repo("goapp", go_app)["findings"], [])
            self.assertEqual(audit.scan_repo("golib", go_lib)["findings"], [])
            self.assertEqual(audit.scan_repo("nextapp", next_app)["findings"], [])
            js_report = audit.scan_repo("nextjs", next_js)
            self.assertEqual(js_report["findings"], [])
            self.assertTrue(js_report["instrumentation"]["next_instrumentation"])
            self.assertTrue(js_report["instrumentation"]["ui_error_boundary"])

    def test_generic_helpers_and_legacy_marker_rejection(self):
        """Discover arbitrary helper names across languages and reject legacy markers."""
        with tempfile.TemporaryDirectory() as tmp:
            custom = Path(tmp) / "custom"
            custom.mkdir()
            (custom / "events.go").write_text(
                "package main\n"
                'import ("encoding/json"\n"fmt"\n"os"\n"github.com/pocketbase/pocketbase")\n'
                "func reportFailure(level, journey, code string) {\n"
                '    _ = json.NewEncoder(os.Stderr).Encode(map[string]any{"openship": "application.failure", "level": level, "journey": journey, "code": code})\n'
                "}\n"
                "func authAlert(code string) {\n"
                '    fmt.Fprintf(os.Stderr, `{"openship":"application.failure","level":"error","journey":"auth","code":"%s"}`+"\\n", code)\n'
                "}\n"
                "func main() {\n"
                "    _ = pocketbase.New()\n"
                '    reportFailure("error", "billing", "timeout")\n'
                '    authAlert("otp_failed")\n'
                "}\n",
                encoding="utf-8",
            )
            (custom / "worker.ts").write_text(
                "export const emitFailure = (level: string, journey: string, code: string) => {\n"
                "  console.error(\n"
                "    JSON.stringify({\n"
                '      openship: "application.failure",\n'
                "      level,\n"
                "      journey,\n"
                "      code,\n"
                "    }),\n"
                "  )\n"
                "}\n",
                encoding="utf-8",
            )
            (custom / "jobs.py").write_text(
                "import json, sys\n"
                "def emit_failure(level, journey, code):\n"
                '    sys.stderr.write(json.dumps({"openship": "application.failure", "level": level, "journey": journey, "code": code}) + "\\n")\n',
                encoding="utf-8",
            )
            report = audit.scan_repo("custom", custom)
            self.assertEqual(report["findings"], [])
            self.assertTrue(report["instrumentation"]["go_redalert"])

            legacy = Path(tmp) / "legacy"
            legacy.mkdir()
            (legacy / "main.go").write_text(
                "package main\n"
                'import ("encoding/json"\n"os"\n"github.com/pocketbase/pocketbase")\n'
                "func redalert(level, journey, code string) {\n"
                '    _ = json.NewEncoder(os.Stderr).Encode(map[string]any{"redalert": 1, "level": level, "journey": journey, "code": code})\n'
                "}\n"
                "func main() { _ = pocketbase.New() }\n",
                encoding="utf-8",
            )
            legacy_report = audit.scan_repo("legacy", legacy)
            self.assertFalse(legacy_report["instrumentation"]["go_redalert"])
            self.assertIn(
                "missing_go_redalert_middleware",
                {f["rule"] for f in legacy_report["findings"]},
            )

    def test_contract_violations_for_templates_multiline_levels_and_fprintf(self):
        """Flag extra keys after {id}, multiline records, invalid levels, and Go fmt.Fprintf leaks."""
        helper_re = re.compile(r"\breportEvent\s*\(")
        go_cases = {
            "extra_after_template": [
                'fmt.Fprintf(os.Stderr, `{"openship":"application.failure","level":"error","journey":"GET /users/{id}","code":"http_500","extra":"x"}`+"\\n")'
            ],
            "escaped_invalid_level": [
                'fmt.Fprintf(os.Stderr, "{\\"openship\\":\\"application.failure\\",\\"level\\":\\"info\\",\\"journey\\":\\"auth\\",\\"code\\":\\"x\\"}\\n")'
            ],
            "fprintf_err_error": [
                'fmt.Fprintf(os.Stderr, `{"openship":"application.failure","level":"error","journey":"auth","code":"%s"}`+"\\n", err.Error())'
            ],
            "helper_invalid_level": ['reportEvent("ERROR", "sync", "bad_level")'],
        }
        for name, lines in go_cases.items():
            self.assertTrue(
                audit.has_event_contract_violation(lines, 0, helper_call_re=helper_re, level_helper_call_re=helper_re),
                f"expected violation for {name}",
            )
        valid_go = [
            'fmt.Fprintf(os.Stderr, `{"openship":"application.failure","level":"%s","journey":"%s","code":"%s"}`+"\\n", level, journey, code)'
        ]
        self.assertFalse(
            audit.has_event_contract_violation(valid_go, 0, helper_call_re=helper_re, level_helper_call_re=helper_re)
        )

        ts_cases = {
            "multiline_extra_and_warn": [
                "console.error(JSON.stringify({",
                '  openship: "application.failure",',
                '  level: "WARN",',
                '  journey: "GET /items/{id}",',
                '  code: "boom",',
                '  extra: "secret",',
                "}))",
            ],
            "numeric_level": [
                "console.error(JSON.stringify({",
                '  openship: "application.failure",',
                "  level: 1,",
                '  journey: "jobs",',
                '  code: "bad_type",',
                "}))",
            ],
            "empty_level": [
                'console.error(JSON.stringify({ openship: "application.failure", level: "", journey: "j", code: "c" }))'
            ],
            "unknown_level": [
                'console.error(JSON.stringify({ openship: "application.failure", level: "critical_1", journey: "j", code: "c" }))'
            ],
        }
        for name, lines in ts_cases.items():
            marker_idx = next(i for i, text in enumerate(lines) if "openship" in text)
            self.assertTrue(
                audit.has_event_contract_violation(lines, marker_idx, helper_call_re=None, level_helper_call_re=None),
                f"expected violation for {name}",
            )

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "contracts"
            root.mkdir()
            (root / "handlers.go").write_text(
                "package main\n"
                'import ("fmt"\n"os")\n'
                "func reportEvent(level, journey, code string) {\n"
                '    fmt.Fprintf(os.Stderr, `{"openship":"application.failure","level":"%s","journey":"%s","code":"%s"}`+"\\n", level, journey, code)\n'
                "}\n"
                "func bad() {\n"
                '    fmt.Fprintf(os.Stderr, `{"openship":"application.failure","level":"error","journey":"GET /users/{id}","code":"http_500","extra":"x"}`+"\\n")\n'
                "}\n",
                encoding="utf-8",
            )
            (root / "route.ts").write_text(
                "export function bad() {\n"
                "  console.error(JSON.stringify({\n"
                '    openship: "application.failure",\n'
                '    level: "WARN",\n'
                '    journey: "GET /items/{id}",\n'
                '    code: "boom",\n'
                '    extra: "secret",\n'
                "  }))\n"
                "}\n",
                encoding="utf-8",
            )
            report = audit.scan_repo("contracts", root)
            hits = {
                (f["file"], f["line"]) for f in report["findings"] if f["rule"] == "redalert_contract_violation"
            }
            self.assertEqual(hits, {("handlers.go", 8), ("route.ts", 3)})

    def test_next_js_missing_instrumentation_and_execfile(self):
        """Require instrumentation for Next configs and avoid false positives on handled execFile."""
        with tempfile.TemporaryDirectory() as tmp:
            next_missing = Path(tmp) / "next_missing"
            next_missing.mkdir()
            (next_missing / "next.config.js").write_text("module.exports = {}\n", encoding="utf-8")
            (next_missing / "global-error.js").write_text("export default function G() { return null }\n", encoding="utf-8")
            missing_report = audit.scan_repo("next_missing", next_missing)
            self.assertIn("missing_next_instrumentation", {f["rule"] for f in missing_report["findings"]})
            self.assertTrue(missing_report["instrumentation"]["ui_error_boundary"])

            procs = Path(tmp) / "procs"
            (procs / "lib").mkdir(parents=True)
            (procs / "lib" / "ok.ts").write_text(
                "import { execFile } from 'node:child_process'\n"
                "export function runCb() {\n"
                "  return new Promise((resolve, reject) => {\n"
                "    execFile(\n"
                "      'echo',\n"
                "      ['hi'],\n"
                "      (err, out) => {\n"
                "        if (err) reject(err)\n"
                "        resolve(out)\n"
                "      },\n"
                "    )\n"
                "  })\n"
                "}\n"
                "export async function runAwait() {\n"
                "  await execFile('echo', ['hi'])\n"
                "}\n",
                encoding="utf-8",
            )
            (procs / "lib" / "bad.ts").write_text(
                "import { execFile, spawn } from 'node:child_process'\n"
                "export function fire() {\n"
                "  execFile('echo', ['hi'])\n"
                "  spawn('echo', ['hi'])\n"
                "}\n",
                encoding="utf-8",
            )
            proc_report = audit.scan_repo("procs", procs)
            ok_findings = [f for f in proc_report["findings"] if f["file"] == "lib/ok.ts"]
            bad_lines = [
                f["line"]
                for f in proc_report["findings"]
                if f["file"] == "lib/bad.ts" and f["rule"] == "child_process_unchecked_exit"
            ]
            self.assertEqual(ok_findings, [])
            self.assertIn(3, bad_lines)

    def test_no_private_project_symbols_or_forbidden_punctuation(self):
        """Keep audit.py free of private project symbol names, semicolons, and em-dashes."""
        scripts_dir = Path(__file__).parent
        audit_text = (scripts_dir / "audit.py").read_text(encoding="utf-8")
        test_text = (scripts_dir / "test_audit.py").read_text(encoding="utf-8")
        private_symbols = (
            "LogIncident",
            "authFailure",
            "emitRuntimeLog",
            "ops_logging.go",
            "addOwnEvalTool",
            "ToolSpec",
            "mcpUserError",
            "toolError",
            "deliverEmail",
            "scrubRuntimeLogText",
            "scrubSecretString",
            "apiRequest",
            "mockidp",
            "bindRedalert",
        )
        for symbol in private_symbols:
            self.assertNotIn(symbol, audit_text, f"private symbol leaked: {symbol}")
        for name, text in (("audit.py", audit_text), ("test_audit.py", test_text)):
            self.assertNotIn("\x3b", text, f"literal semicolon in {name}")
            self.assertNotIn("\u2014", text, f"em-dash in {name}")

    def test_cli_json_labels_filters_and_read_only(self):
        """Support alias labels, JSON file output, filters, deterministic sort, and zero mutations."""
        with tempfile.TemporaryDirectory() as tmp:
            r1 = Path(tmp) / "first"
            r2 = Path(tmp) / "second"
            r1.mkdir()
            r2.mkdir()
            f1 = r1 / "one.py"
            f2 = r2 / "two.js"
            f1_text = "try:\n    a()\nexcept Exception:\n    pass\n"
            f2_text = "fetch('/x').catch(() => null)\n"
            f1.write_text(f1_text, encoding="utf-8")
            f2.write_text(f2_text, encoding="utf-8")
            before = (f1.stat().st_mtime_ns, f2.stat().st_mtime_ns)
            out = Path(tmp) / "report.json"

            code = audit.main([f"alpha={r1}", str(r2), "--json", "--output", str(out)])
            self.assertEqual(code, 0)
            payload = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(payload["schema_version"], 1)
            self.assertEqual([r["repo"] for r in payload["repos"]], ["alpha", "second"])
            self.assertNotIn(str(r1), out.read_text(encoding="utf-8"))
            self.assertNotIn(str(r2), out.read_text(encoding="utf-8"))

            filtered = io.StringIO()
            with redirect_stdout(filtered):
                audit.main([f"alpha={r1}", str(r2), "--json", "--category", "suppression", "--confidence", "evidence"])
            f_payload = json.loads(filtered.getvalue())
            self.assertGreater(f_payload["summary"]["findings_total"], 0)
            for repo in f_payload["repos"]:
                for item in repo["findings"]:
                    self.assertEqual(item["category"], "suppression")
                    self.assertEqual(item["confidence"], "evidence")

            self.assertEqual((f1.stat().st_mtime_ns, f2.stat().st_mtime_ns), before)
            self.assertEqual(f1.read_text(encoding="utf-8"), f1_text)
            self.assertEqual(f2.read_text(encoding="utf-8"), f2_text)


if __name__ == "__main__":
    unittest.main()
