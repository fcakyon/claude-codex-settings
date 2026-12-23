"""Unit tests for the read-only native OpenShip failure logging audit script."""

import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

import audit

SAMPLES = Path(__file__).parent.parent / "samples"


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
            (go_app / "redalert.go").write_bytes((SAMPLES / "redalert.go").read_bytes())
            main = go_app / "main.go"
            main.write_text("package main\nfunc main() { _ = pocketbase.New() }\n", encoding="utf-8")
            unbound = audit.scan_repo("goapp", go_app)
            self.assertFalse(unbound["instrumentation"]["go_redalert"])
            self.assertEqual([f["rule"] for f in unbound["findings"]], ["missing_go_redalert_middleware"])
            main.write_text(
                "package main\n"
                "func main() {\n"
                "    app := pocketbase.New()\n"
                "    app.OnServe().BindFunc(func(se *core.ServeEvent) error {\n"
                "        bindRedalert(se)\n"
                "        return se.Next()\n"
                "    })\n"
                "}\n",
                encoding="utf-8",
            )
            active = main.read_text(encoding="utf-8")
            for dormant in (active.replace("package main\nfunc main()", "func unused()"), "/*" + active + "*/"):
                main.write_text("package main\nfunc main() { _ = pocketbase.New() }\n" + dormant, encoding="utf-8")
                self.assertFalse(audit.scan_repo("goapp", go_app)["instrumentation"]["go_redalert"])
            main.write_text(active, encoding="utf-8")
            (go_app / "model.py").write_text("def load(m):\n    return m.eval()\n", encoding="utf-8")
            go_lib = Path(tmp) / "golib"
            go_lib.mkdir()
            (go_lib / "helper.go").write_text("package mylib\nfunc Helper() {}\n", encoding="utf-8")

            next_app = Path(tmp) / "nextapp"
            (next_app / "app" / "api" / "demo").mkdir(parents=True)
            (next_app / "instrumentation.ts").write_bytes((SAMPLES / "instrumentation.ts").read_bytes())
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
            self.assertEqual([f["rule"] for f in report["findings"]], ["missing_go_redalert_middleware"])
            self.assertFalse(report["instrumentation"]["go_redalert"])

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

    def test_named_go_middleware(self):
        """Trace registration and named handlers across packages within one server."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "hooks").mkdir()
            (root / "main.go").write_text(
                "package main\nfunc main() {\n    app := pocketbase.New()\n"
                "    app.OnServe().BindFunc(hooks.Register)\n}\n", encoding="utf-8",
            )
            (root / "hooks/register.go").write_text(
                "package hooks\nfunc Register(se *core.ServeEvent) error {\n"
                "    se.Router.BindFunc(logFailure)\n    return se.Next()\n}\n", encoding="utf-8",
            )
            (root / "hooks/log.go").write_text(
                "package hooks\nfunc logFailure(e *core.RequestEvent) error {\n"
                '    emit(map[string]string{"openship":"application.failure","level":"error","journey":"sync","code":"failed"})\n'
                "    return e.Next()\n}\n", encoding="utf-8",
            )
            self.assertTrue(audit.scan_repo("named", root)["instrumentation"]["go_redalert"])
            main = root / "main.go"
            main.write_text(main.read_text(encoding="utf-8").replace(
                "BindFunc(hooks.Register)", "Bind(&hook.Handler[*core.ServeEvent]{Func: hooks.Register})"
            ), encoding="utf-8")
            self.assertTrue(audit.scan_repo("named", root)["instrumentation"]["go_redalert"])

    def test_event_fields_match_openship(self):
        """Check the shipped examples, field limits, missing fields, shorthand and invalid literals."""
        examples = SAMPLES / "events.jsonl"
        valid = dict(openship="application.failure", level="error", journey="GET /" + "a" * 159, code="b" * 48)
        good = [
            *examples.read_text(encoding="utf-8").splitlines(),
            json.dumps(valid),
            '{openship: "application.failure", level, journey, code}',
            '{openship: "application.failure", // close }\nlevel, journey, /* fixed */ code, // done\n}',
        ]
        bad = [json.dumps({k: v for k, v in valid.items() if k != field}) for field in ("level", "journey", "code")]
        for field, values in {
            "code": [["bad"], {"bad": True}, "%s", "quota-exceeded", "A", "a" * 49, "", 500, None],
            "journey": ["https://example.test", "GET /a?x=1", "a" * 161, "", False],
        }.items():
            bad.extend(json.dumps({**valid, field: value}) for value in values)
        for event in good + bad:
            with self.subTest(event=event):
                self.assertEqual(
                    audit.has_event_contract_violation([event], 0, helper_call_re=None, helpers={}),
                    event in bad,
                )

    def test_warning_in_separate_branch(self):
        """Keep cancellations separate from real failures in the other branch."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            handler = root / "auth.go"
            warning = 'notify("warn", "login", "failed")'
            for noisy in (False, True):
                handler.write_text(
                    "package auth\n"
                    "func notify(level, journey, code string) {\n"
                    '    emit(map[string]string{"openship":"application.failure","level":level,"journey":journey,"code":code})\n'
                    "}\n"
                    "func login() {\n"
                    '    if reason == "cancelled" {\n'
                    f"        {warning if noisy else 'return'}\n"
                    "    } else {\n"
                    f"        {'return' if noisy else warning}\n"
                    "    }\n"
                    "}\n",
                    encoding="utf-8",
                )
                rules = {f["rule"] for f in audit.scan_repo("auth", root)["findings"]}
                self.assertEqual("noisy_warn_on_expected_or_loop" in rules, noisy)

    def test_warning_context(self):
        """Keep multi-line events in their branch and respect explicit cancellation exclusions."""
        self.assertTrue(audit._expected_warning(['  level: "warn",', '}))', 'return json({}, {status: 401})'], 0))
        self.assertFalse(audit._expected_warning(['if (err.name !== "AbortError") {', '  notify("warn")'], 1))
        self.assertFalse(audit._expected_warning(["if cancelled:", "    return", "notify('warn')"], 2))

    def test_next_coverage_is_per_app(self):
        """Check sibling apps with config files, src routes, and a route-only project."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for app in ("api", "admin", "portal", "src"):
                base = root / app if app == "src" else root / app / "src"
                route = base / "app/api/items/route.ts"
                route.parent.mkdir(parents=True)
                route.touch()
                if app in {"admin", "src"}:
                    (root / app / "next.config.mjs").touch()
            nested = root / "api/src/app/app/route.ts"
            nested.parent.mkdir()
            nested.touch()
            (root / "next.config.ts").touch()
            (root / "admin/instrumentation.ts").write_bytes(b"/*" + (SAMPLES / "instrumentation.ts").read_bytes() + b"*/")
            for target in ("instrumentation.ts", "api/src/instrumentation.ts", "src/instrumentation.ts"):
                (root / target).write_bytes((SAMPLES / "instrumentation.ts").read_bytes())
            report = audit.scan_repo("repo", root)
            self.assertFalse(report["instrumentation"]["next_instrumentation"])
            missing = [f["file"].split("/")[0] for f in report["findings"] if f["rule"] == "missing_next_instrumentation"]
            self.assertCountEqual(missing, ["admin", "portal"])

    def test_contract_violations_for_templates_multiline_levels_and_fprintf(self):
        """Flag extra keys after {id}, multiline records, invalid levels, and Go fmt.Fprintf leaks."""
        helpers = {"reportEvent": ["level", "journey", "code"]}
        _, helper_re, _ = audit._compile_helper_regexes(helpers)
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
            "fprintf_literal": [
                'fmt.Fprintf(os.Stderr, `{"openship":"application.failure","level":"%s","journey":"auth","code":"x"}`, "info")'
            ],
            "helper_commented_arg": ['reportEvent("error", "sync", // final, stable code', '"bad-code")'],
            "helper_invalid_code": ['reportEvent("error", "sync", "bad-code")'],
            "helper_invalid_journey": ['reportEvent("warn", "https://example.test", "failed")'],
            "helper_invalid_level": ['reportEvent("ERROR", "sync", "bad_level")'],
        }
        for name, lines in go_cases.items():
            self.assertTrue(
                audit.has_event_contract_violation(lines, 0, helper_call_re=helper_re, helpers=helpers),
                f"expected violation for {name}",
            )
        valid_go = [
            'fmt.Fprintf(os.Stderr, `{"openship":"application.failure","level":"%s","journey":"%s","code":"%s"}`+"\\n", level, journey, code)'
        ]
        self.assertFalse(
            audit.has_event_contract_violation(valid_go, 0, helper_call_re=helper_re, helpers=helpers)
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
                audit.has_event_contract_violation(lines, marker_idx, helper_call_re=None, helpers={}),
                f"expected violation for {name}",
            )

        for code in ("http_%d", r"\u0061"):
            event = '{"openship":"application.failure","level":"error","journey":"auth","code":"' + code + '"}'
            args = ", 500" if code == "http_%d" else ""
            line = f'fmt.Fprintf(os.Stderr, `{event}`{args})'
            self.assertFalse(audit.has_event_contract_violation([line], 0, helper_call_re=None, helpers={}))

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

    def test_go_db_if_err_and_bare_discarded_calls(self):
        """Skip RunInTransaction inner nil returns and flag discarded or bare DB writes."""
        cases = {
            "clean.go": (
                "package dbapp\n"
                "func good(app *App, e *Event, group []*Record) error {\n"
                "    if err := app.RunInTransaction(func(tx *App) error {\n"
                "        for _, r := range group {\n"
                "            if err := tx.Delete(r)\x3b err != nil {\n"
                "                return err\n"
                "            }\n"
                "        }\n"
                "        return nil\n"
                "    })\x3b err != nil {\n"
                '        return e.InternalServerError("cleanup failed", err)\n'
                "    }\n"
                "    if err := app.Save(group[0])\x3b err == nil {\n"
                "        return nil\n"
                "    }\n"
                "    if _, err := app.DB().Delete(\"t\", nil).Execute()\x3b err != nil {\n"
                "        return err\n"
                "    }\n"
                "    if err := wrap(app.Save(group[0]), func() error {\n"
                "        return nil\n"
                "    })\x3b err != nil {\n"
                '        return e.InternalServerError("save failed", err)\n'
                "    }\n"
                "    if err := e.\n"
                "        App.Save(group[0])\x3b err != nil {\n"
                "        return err\n"
                "    }\n"
                '    app.Delete("/items/:id", handleDelete)\n'
                '    app.DB().Select("*").From("t").Execute()\n'
                "    _, _ = app.DB().\n"
                '        Select("id").\n'
                "        All(&group)\n"
                "    // Execute() later\n"
                "    syncMap.Delete(group[0])\n"
                "    rootCmd.Execute()\n"
                "    check(\n"
                "        app.Save(group[0]),\n"
                "    )\n"
                "    return nil\n"
                "}\n",
                set(),
                set(),
            ),
            "bad_tx.go": (
                "package dbapp\n"
                "func badTx(app *App, group []*Record) error {\n"
                "    if err := app.RunInTransaction(func(tx *App) error {\n"
                "        return tx.Delete(group[0])\n"
                "    })\x3b err != nil {\n"
                '        app.Logger().Warn("cleanup failed")\n'
                "        return nil\n"
                "    }\n"
                "    return nil\n"
                "}\n",
                {3},
                set(),
            ),
            "bad_exec.go": (
                "package dbapp\n"
                "func badExec(app *App) error {\n"
                '    if _, err := app.DB().Delete("t", nil).Execute()\x3b err != nil {\n'
                "        return nil\n"
                "    }\n"
                "    return nil\n"
                "}\n",
                {3},
                set(),
            ),
            "discard_query.go": (
                "package dbapp\n"
                "func f(app *App) {\n"
                '    _, _ = app.DB().NewQuery("DELETE FROM t").Execute()\n'
                "}\n",
                set(),
                {3},
            ),
            "bare_save.go": (
                "package dbapp\n"
                "func f(app *App, r *Record) {\n"
                "    app.Save(r)\n"
                "}\n",
                set(),
                {3},
            ),
            "bare_delete.go": (
                "package dbapp\n"
                "func f(e *Event, r *Record) {\n"
                "    e.App.Delete(r)\n"
                "}\n",
                set(),
                {3},
            ),
            "bare_tx_exec.go": (
                "package dbapp\n"
                "func f(tx *App) {\n"
                '    tx.Exec("DELETE FROM t")\n'
                "}\n",
                set(),
                {3},
            ),
            "bare_execute.go": (
                "package dbapp\n"
                "func f(app *App) {\n"
                '    app.DB().Delete("t", nil).Execute()\n'
                "}\n",
                set(),
                {3},
            ),
            "bare_multiline.go": (
                "package dbapp\n"
                "func f(app *App) {\n"
                "    app.DB().\n"
                '        Delete("t", nil).\n'
                "        Execute()\n"
                "}\n",
                set(),
                {3},
            ),
            "discard_multiline_query.go": (
                "package dbapp\n"
                "func f(app *App) {\n"
                '    _, _ = app.DB().NewQuery("DELETE FROM t").\n'
                "        Execute()\n"
                "}\n",
                set(),
                {3},
            ),
            "discard_long_chain.go": (
                "package dbapp\n"
                "func f(app *App, p, q, r any) {\n"
                "    _, _ = app.DB().\n"
                '        NewQuery("DELETE FROM t").\n'
                "        Bind(p).\n"
                "        Bind(q).\n"
                "        Bind(r).\n"
                "        Execute()\n"
                "}\n",
                set(),
                {3},
            ),
        }
        for name, (source, expect_swallowed, expect_ignored) in cases.items():
            with self.subTest(case=name), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp) / "dbapp"
                root.mkdir()
                (root / name).write_text(source, encoding="utf-8")
                report = audit.scan_repo("dbapp", root)
                swallowed = {f["line"] for f in report["findings"] if f["rule"] == "db_error_swallowed_or_fallback"}
                ignored = {f["line"] for f in report["findings"] if f["rule"] == "db_ignored_write_error"}
                self.assertEqual(swallowed, expect_swallowed)
                self.assertEqual(ignored, expect_ignored)

    def test_package_qualified_go_alert_helpers(self):
        """Qualify exported Go helpers by package and match bare calls only in the owning package."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "pkgapp"
            for sub in ("redalert", "routes", "jobs", "events"):
                (root / sub).mkdir(parents=True)
            (root / "main.go").write_text(
                "package main\n"
                "func main() {\n"
                "    app := pocketbase.New()\n"
                "    app.OnServe().BindFunc(routes.Register)\n"
                "}\n",
                encoding="utf-8",
            )
            (root / "redalert" / "redalert.go").write_bytes((SAMPLES / "redalert_pkg.go").read_bytes())
            (root / "routes" / "middleware.go").write_text(
                "package routes\n"
                "func Register(se *core.ServeEvent) error {\n"
                "    se.Router.BindFunc(func(e *core.RequestEvent) error {\n"
                '        redalert.Emit("error", "GET /items", "http_500")\n'
                "        return e.Next()\n"
                "    })\n"
                "    return se.Next()\n"
                "}\n",
                encoding="utf-8",
            )
            (root / "jobs" / "sync.go").write_text(
                "package jobs\n"
                "func RegisterJobs(app *App) {\n"
                '    app.Cron().MustAdd("good", "* * * * *", func() {\n'
                '        redalert.Emit("error", "sync", "sync_failed")\n'
                "    })\n"
                '    app.Cron().MustAdd("bad_contract", "* * * * *", func() {\n'
                '        redalert.Emit("ERROR", "sync", "bad-code")\n'
                "    })\n"
                "}\n",
                encoding="utf-8",
            )
            (root / "events" / "bus.go").write_text(
                "package events\n"
                "func RegisterBus(app *App, bus *Bus) {\n"
                '    app.Cron().MustAdd("bus", "* * * * *", func() {\n'
                '        bus.Emit("not-a-level", "https://example.test", "bad-code")\n'
                "    })\n"
                "}\n",
                encoding="utf-8",
            )
            report = audit.scan_repo("pkgapp", root)
            self.assertTrue(report["instrumentation"]["go_redalert"])
            by_rule = {(f["rule"], f["file"], f["line"]) for f in report["findings"]}
            self.assertIn(("redalert_contract_violation", "jobs/sync.go", 7), by_rule)
            self.assertIn(("cron_job_without_redalert", "events/bus.go", 3), by_rule)
            self.assertFalse(any(f["file"] == "routes/middleware.go" for f in report["findings"]))
            self.assertFalse(any(f["file"] == "events/bus.go" and f["rule"] == "redalert_contract_violation" for f in report["findings"]))
            self.assertFalse(any(f["file"] == "jobs/sync.go" and f["line"] == 3 for f in report["findings"]))

            # Same-package middleware may call unqualified Emit, but bus.Emit still must not match.
            same_pkg = Path(tmp) / "samepkg"
            (same_pkg / "redalert").mkdir(parents=True)
            (same_pkg / "main.go").write_text(
                "package main\n"
                "func main() {\n"
                "    app := pocketbase.New()\n"
                "    app.OnServe().BindFunc(redalert.Register)\n"
                "}\n",
                encoding="utf-8",
            )
            (same_pkg / "redalert" / "redalert.go").write_bytes((root / "redalert" / "redalert.go").read_bytes())
            (same_pkg / "redalert" / "middleware.go").write_text(
                "package redalert\n"
                "func Register(se *core.ServeEvent) error {\n"
                "    se.Router.BindFunc(func(e *core.RequestEvent) error {\n"
                '        Emit("error", "GET /items", "http_500")\n'
                "        return e.Next()\n"
                "    })\n"
                "    return se.Next()\n"
                "}\n"
                "func Other(app *App, bus *Bus) {\n"
                '    app.Cron().MustAdd("bus", "* * * * *", func() {\n'
                '        bus.Emit("not-a-level", "https://example.test", "bad-code")\n'
                "    })\n"
                "}\n",
                encoding="utf-8",
            )
            same_report = audit.scan_repo("samepkg", same_pkg)
            self.assertTrue(same_report["instrumentation"]["go_redalert"])
            same_rules = {(f["rule"], f["file"], f["line"]) for f in same_report["findings"]}
            self.assertIn(("cron_job_without_redalert", "redalert/middleware.go", 10), same_rules)
            self.assertFalse(any(f["rule"] == "redalert_contract_violation" for f in same_report["findings"]))

            # Unrelated package with same function name must not shadow routes.Register,
            # and a second directory sharing package name must not gain bare Emit matching.
            shadow = Path(tmp) / "shadow"
            for sub in ("a", "b", "routes", "zpkg"):
                (shadow / sub).mkdir(parents=True)
            (shadow / "main.go").write_text(
                "/* package other */\n"
                "package main\n"
                "func main() {\n"
                "    app := pocketbase.New()\n"
                "    app.OnServe().BindFunc(routes.Register)\n"
                "}\n",
                encoding="utf-8",
            )
            (shadow / "a" / "emitter.go").write_text(
                "package logging\n"
                'import ("encoding/json"\n"os")\n'
                "func Emit(level, journey, code string) {\n"
                '    _ = json.NewEncoder(os.Stderr).Encode(map[string]any{"openship": "application.failure", "level": level, "journey": journey, "code": code})\n'
                "}\n",
                encoding="utf-8",
            )
            (shadow / "b" / "events.go").write_text(
                "package logging\n"
                "func Run(app *App) {\n"
                '    app.Cron().MustAdd("local", "* * * * *", func() {\n'
                '        Emit("error", "sync", "failed")\n'
                "    })\n"
                "}\n",
                encoding="utf-8",
            )
            (shadow / "routes" / "middleware.go").write_text(
                "package routes\n"
                "func Register(se *core.ServeEvent) error {\n"
                "    se.Router.BindFunc(func(e *core.RequestEvent) error {\n"
                '        logging.Emit("error", "GET /items", "http_500")\n'
                "        return e.Next()\n"
                "    })\n"
                "    return se.Next()\n"
                "}\n",
                encoding="utf-8",
            )
            (shadow / "zpkg" / "register.go").write_text(
                "package zpkg\n"
                "func Register() { registerMetrics() }\n",
                encoding="utf-8",
            )
            shadow_report = audit.scan_repo("shadow", shadow)
            self.assertTrue(shadow_report["instrumentation"]["go_redalert"])
            shadow_rules = {(f["rule"], f["file"]) for f in shadow_report["findings"]}
            self.assertIn(("cron_job_without_redalert", "b/events.go"), shadow_rules)

    def test_go_5xx_server_error_log_suppression(self):
        """Suppress redundant Go error-log alerts only in bound servers returning HTTP 5xx in-block."""
        with tempfile.TemporaryDirectory() as tmp:
            bound_root = Path(tmp) / "bound"
            bound_root.mkdir()
            (bound_root / "redalert.go").write_bytes((SAMPLES / "redalert.go").read_bytes())
            (bound_root / "main.go").write_text(
                "package main\n"
                "func main() {\n"
                "    app := pocketbase.New()\n"
                "    app.OnServe().BindFunc(func(se *core.ServeEvent) error {\n"
                "        bindRedalert(se)\n"
                "        return se.Next()\n"
                "    })\n"
                "}\n",
                encoding="utf-8",
            )
            files = {
                "direct_5xx.go": (
                    "package main\n"
                    "func handleDirect(app *App, e *core.RequestEvent, err error) error {\n"
                    "    if err != nil {\n"
                    '        app.Logger().Error("upstream failed", "err", err)\n'
                    '        return e.JSON(http.StatusBadGateway, map[string]string{"err": "bad"})\n'
                    "    }\n"
                    "    return nil\n"
                    "}\n",
                    False,
                ),
                "helper_5xx.go": (
                    "package main\n"
                    "func errMailFailed(e *core.RequestEvent) error {\n"
                    '    return e.JSON(http.StatusInternalServerError, map[string]string{"err": "mail"})\n'
                    "}\n"
                    "func handleHelper(app *App, e *core.RequestEvent, err error) error {\n"
                    "    if err != nil {\n"
                    '        app.Logger().Error("mail failed", "err", err)\n'
                    "        return errMailFailed(e)\n"
                    "    }\n"
                    "    return nil\n"
                    "}\n",
                    False,
                ),
                "swallowed.go": (
                    "package main\n"
                    "func handleSwallowed(app *App, err error) error {\n"
                    "    if err != nil {\n"
                    '        app.Logger().Error("swallowed", "err", err)\n'
                    "        return nil\n"
                    "    }\n"
                    "    return nil\n"
                    "}\n",
                    True,
                ),
                "ok_status.go": (
                    "package main\n"
                    "func handleOK(app *App, e *core.RequestEvent, err error) error {\n"
                    "    if err != nil {\n"
                    '        app.Logger().Error("ok status", "err", err)\n'
                    '        return e.JSON(http.StatusOK, map[string]string{"ok": "true"})\n'
                    "    }\n"
                    "    return nil\n"
                    "}\n",
                    True,
                ),
                "escaped.go": (
                    "package main\n"
                    "func handleEscaped(app *App, e *core.RequestEvent, err error) error {\n"
                    "    if err != nil {\n"
                    '        app.Logger().Error("escaped block", "err", err)\n'
                    "    }\n"
                    '    return e.JSON(http.StatusBadGateway, map[string]string{"err": "later"})\n'
                    "}\n",
                    True,
                ),
                "http_error_comma.go": (
                    "package main\n"
                    "func handleHTTPError(app *App, w http.ResponseWriter, err error) {\n"
                    "    if err != nil {\n"
                    '        app.Logger().Error("failed", "err", err)\n'
                    '        http.Error(w, "upstream failed, try later", 502)\n'
                    "    }\n"
                    "}\n",
                    False,
                ),
                "string_5xx.go": (
                    "package main\n"
                    "func handleString(app *App, err error) error {\n"
                    "    if err != nil {\n"
                    '        app.Logger().Error("bad", "err", err)\n'
                    '        return fmt.Errorf("InternalServerError: %w", err)\n'
                    "    }\n"
                    "    return nil\n"
                    "}\n",
                    True,
                ),
                "payload_5xx.go": (
                    "package main\n"
                    "func handlePayload(app *App, e *core.RequestEvent, err error) error {\n"
                    "    if err != nil {\n"
                    '        app.Logger().Error("payload", "err", err)\n'
                    '        return e.JSON(http.StatusOK, map[string]int{"code": http.StatusBadGateway})\n'
                    "    }\n"
                    "    return nil\n"
                    "}\n",
                    True,
                ),
                "nested_branch.go": (
                    "package main\n"
                    "func handleNested(app *App, e *core.RequestEvent, retry bool, err error) error {\n"
                    "    if err != nil {\n"
                    '        app.Logger().Error("nested", "err", err)\n'
                    "        if retry {\n"
                    '            return e.JSON(http.StatusBadGateway, map[string]string{"err": "bad"})\n'
                    "        }\n"
                    "        return nil\n"
                    "    }\n"
                    "    return nil\n"
                    "}\n",
                    True,
                ),
                "single_line_if.go": (
                    "package main\n"
                    "func handleSingle(app *App, e *core.RequestEvent, err error) error {\n"
                    '    if err != nil { app.Logger().Error("inline", "err", err) }\n'
                    '    return e.JSON(http.StatusBadGateway, map[string]string{"err": "outer"})\n'
                    "}\n",
                    True,
                ),
                "false_helpers.go": (
                    "package main\n"
                    'func errLabel() string { return "InternalServerError" }\n'
                    "func isRetryable(code int) bool { return code == http.StatusBadGateway }\n"
                    "func handleLabel(app *App) string {\n"
                    '    app.Logger().Error("label")\n'
                    "    return errLabel()\n"
                    "}\n",
                    True,
                ),
                "false_bool_helper.go": (
                    "package main\n"
                    "func handleRetry(app *App, code int) bool {\n"
                    '    app.Logger().Error("retry")\n'
                    "    return isRetryable(code)\n"
                    "}\n",
                    True,
                ),
                "cross_pkg_a/fail.go": (
                    "package cross_pkg_a\n"
                    "func fail(e *core.RequestEvent) error {\n"
                    '    return e.JSON(http.StatusInternalServerError, map[string]string{"err": "fail"})\n'
                    "}\n",
                    False,
                ),
                "cross_pkg_b/handle.go": (
                    "package cross_pkg_b\n"
                    "func fail(err error) error { return err }\n"
                    "func handle(app *App, err error) error {\n"
                    '    app.Logger().Error("other pkg", "err", err)\n'
                    "    return fail(err)\n"
                    "}\n",
                    True,
                ),
            }
            for name, (src, _) in files.items():
                target = bound_root / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(src, encoding="utf-8")
            bound_report = audit.scan_repo("bound", bound_root)
            self.assertTrue(bound_report["instrumentation"]["go_redalert"])
            bound_files = {
                f["file"]
                for f in bound_report["findings"]
                if f["rule"] == "server_error_log_without_redalert"
            }
            self.assertEqual(bound_files, {name for name, (_, flagged) in files.items() if flagged})

            unbound_root = Path(tmp) / "unbound"
            unbound_root.mkdir()
            (unbound_root / "main.go").write_text("package main\nfunc main() { _ = pocketbase.New() }\n", encoding="utf-8")
            for name, (src, _) in files.items():
                target = unbound_root / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(src, encoding="utf-8")
            unbound_report = audit.scan_repo("unbound", unbound_root)
            self.assertFalse(unbound_report["instrumentation"]["go_redalert"])
            unbound_files = {
                f["file"]
                for f in unbound_report["findings"]
                if f["rule"] == "server_error_log_without_redalert"
            }
            self.assertEqual(unbound_files, {name for name in files if name != "cross_pkg_a/fail.go"})

    def test_synchronized_waitgroup_goroutines(self):
        """Suppress WaitGroup workers that propagate errors and downgrade non-propagating ones."""
        cases = {
            "propagated.go": (
                "package workers\n"
                "func fetchAll(ctx context.Context, urls []string) error {\n"
                "    var wg sync.WaitGroup\n"
                "    var fetchErr error\n"
                "    for _, u := range urls {\n"
                "        wg.Add(1)\n"
                "        go func() {\n"
                "            defer wg.Done()\n"
                "            if _, err := get(ctx, u)\x3b err != nil {\n"
                "                fetchErr = err\n"
                "            }\n"
                "            <-ctx.Done()\n"
                "        }()\n"
                "    }\n"
                "    wg.Wait()\n"
                "    if fetchErr != nil {\n"
                "        return fetchErr\n"
                "    }\n"
                "    return nil\n"
                "}\n",
                {},
            ),
            "no_error_prop.go": (
                "package workers\n"
                "func releaseAll(items []Item) {\n"
                "    var wg sync.WaitGroup\n"
                "    for _, item := range items {\n"
                "        wg.Add(1)\n"
                "        go func() {\n"
                "            defer wg.Done()\n"
                "            release(item)\n"
                "        }()\n"
                "    }\n"
                "    wg.Wait()\n"
                "}\n",
                {6: "low"},
            ),
            "ctx_done_only.go": (
                "package workers\n"
                "func detachedCtx(ctx context.Context) {\n"
                "    go func() {\n"
                "        <-ctx.Done()\n"
                "        work()\n"
                "    }()\n"
                "}\n",
                {3: "medium"},
            ),
            "no_local_wait.go": (
                "package workers\n"
                "func detachedWg(wg *sync.WaitGroup) {\n"
                "    go func() {\n"
                "        defer wg.Done()\n"
                "        work()\n"
                "    }()\n"
                "}\n",
                {3: "medium"},
            ),
            "comment_brace.go": (
                "package workers\n"
                "func loggedComment() {\n"
                "    go func() {\n"
                "        // stray brace }\n"
                '        slog.Error("logged")\n'
                "    }()\n"
                "}\n",
                {},
            ),
            "comment_apostrophe.go": (
                "package workers\n"
                "func wgComment(items []Item) {\n"
                "    var wg sync.WaitGroup\n"
                "    for _, item := range items {\n"
                "        wg.Add(1)\n"
                "        go func() {\n"
                "            // don't panic here\n"
                "            defer wg.Done()\n"
                "            release(item)\n"
                "        }()\n"
                "    }\n"
                "    wg.Wait()\n"
                "}\n",
                {6: "low"},
            ),
            "commented_wait.go": (
                "package workers\n"
                "func commentedWait(wg *sync.WaitGroup) error {\n"
                "    go func() {\n"
                "        defer wg.Done()\n"
                "        if err := work()\x3b err != nil {\n"
                "            return\n"
                "        }\n"
                "    }()\n"
                "    // caller calls wg.Wait() later\n"
                "    if err := other()\x3b err != nil {\n"
                "        return err\n"
                "    }\n"
                "    return nil\n"
                "}\n",
                {3: "medium"},
            ),
            "unrelated_err.go": (
                "package workers\n"
                "func unrelatedErr(items []Item) error {\n"
                "    var wg sync.WaitGroup\n"
                "    for _, item := range items {\n"
                "        wg.Add(1)\n"
                "        go func() {\n"
                "            defer wg.Done()\n"
                "            if err := process(item)\x3b err != nil {\n"
                "                return\n"
                "            }\n"
                "        }()\n"
                "    }\n"
                "    wg.Wait()\n"
                "    if err := finalize()\x3b err != nil {\n"
                "        return err\n"
                "    }\n"
                "    return nil\n"
                "}\n",
                {6: "low"},
            ),
            "sibling_if_wait.go": (
                "package workers\n"
                "func siblingIf(a, b bool, wg *sync.WaitGroup) {\n"
                "    if a {\n"
                "        go func() {\n"
                "            defer wg.Done()\n"
                "            work()\n"
                "        }()\n"
                "    }\n"
                "    if b {\n"
                "        wg.Wait()\n"
                "    }\n"
                "}\n",
                {4: "medium"},
            ),
        }
        for name, (source, expected) in cases.items():
            with self.subTest(case=name), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp) / "workers"
                root.mkdir()
                (root / name).write_text(source, encoding="utf-8")
                report = audit.scan_repo("workers", root)
                goroutines = {
                    f["line"]: f["severity"]
                    for f in report["findings"]
                    if f["rule"] == "goroutine_unobserved"
                }
                self.assertEqual(goroutines, expected)

    def test_schedule_sample_dedupe_config(self) -> None:
        """Validate samples/schedule.json parses cleanly with journey-scoped dedupe templates."""
        sample = json.loads((SAMPLES / "schedule.json").read_text(encoding="utf-8"))
        dedupe = sample["schedule"]["dedupe"]
        self.assertEqual(dedupe["replayKey"], "{{body.id}}")
        for key in ("threadKey", "coalesceKey"):
            self.assertEqual(dedupe[key], "{{body.resourceId}}:{{body.payload.journey}}:{{body.payload.code}}")
        self.assertIsInstance(dedupe["coalesceWindowSeconds"], int)
        self.assertGreaterEqual(dedupe["coalesceWindowSeconds"], 10)
        self.assertLessEqual(dedupe["coalesceWindowSeconds"], 3600)


if __name__ == "__main__":
    unittest.main()
