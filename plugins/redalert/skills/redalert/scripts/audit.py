#!/usr/bin/env python3
"""Scan repositories read-only for native OpenShip application failure logging gaps."""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any, NamedTuple

SCHEMA_VERSION = 1
MAX_FILE_BYTES = 512 * 1024
DEFAULT_TEXT_MAX_FINDINGS = 25
ALLOWED_EVENT_KEYS = {"openship", "level", "journey", "code"}

CATEGORIES = (
    "user_friction",
    "api_failures",
    "db",
    "streams",
    "background",
    "auth",
    "warnings_security_deprecations",
    "suppression",
)

SOURCE_EXTENSIONS = {
    ".go",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    ".py",
    ".swift",
}

EXCLUDED_DIRS = {
    "node_modules",
    "vendor",
    "third_party",
    "extern",
    "external",
    "bower_components",
    "venv",
    "env",
    "__pycache__",
    "dist",
    "build",
    "out",
    "target",
    "coverage",
    "deriveddata",
    "pods",
    "pb_data",
    "pb_migrations",
    "migrations",
    "test",
    "tests",
    "__tests__",
    "spec",
    "specs",
    "e2e",
    "playwright",
    "testdata",
    "fixtures",
    "mocks",
    "__mocks__",
    "samples",
    "logs",
    "log",
    "secrets",
    "private",
    "credentials",
    "analysis",
    "benchmarks",
    "design",
    "docs",
    "public",
    "assets",
    "static",
}

SENSITIVE_STEM_RE = re.compile(
    r"(?:^|_)(?:salary|salaries|payslip|payslips|pay_slip|tax_return|taxreturn|bank_statement|bankstatement"
    r"|income|private_key|privatekey|id_rsa|id_ed25519)(?:_|$)"
    r"|salary|payslip|tax_return|taxreturn|bank_statement|bankstatement|private_key|id_rsa|id_ed25519"
)

SENSITIVE_EXTENSIONS = {
    ".pem",
    ".key",
    ".p12",
    ".pfx",
    ".jks",
    ".kdbx",
    ".crt",
    ".cer",
    ".sqlite",
    ".sqlite3",
    ".db",
    ".log",
}

EXCLUDED_FILE_SUFFIXES = (
    ".d.ts",
    ".min.js",
    ".min.mjs",
    ".bundle.js",
    ".pb.go",
    "_pb.go",
    ".gen.go",
)

NEXT_CONFIG_NAMES = {"next.config.ts", "next.config.js", "next.config.mjs"}
ERROR_BOUNDARY_FILENAMES = {
    "error.tsx",
    "error.jsx",
    "error.js",
    "global-error.tsx",
    "global-error.jsx",
    "global-error.js",
}
INSTRUMENTATION_NAMES = {"instrumentation.ts", "instrumentation.js"}
HELPER_FILENAMES = {"redalert.go", "instrumentation.ts", "instrumentation.js"}
NON_HELPER_NAMES = {
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "HEAD",
    "OPTIONS",
    "main",
    "init",
    "onRequestError",
    "handler",
    "serve",
}

SEVERITY_RANK = {"high": 0, "medium": 1, "low": 2}
CONFIDENCE_RANK = {"evidence": 0, "heuristic": 1}

JS_EXTENSIONS = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"}
UI_EXTENSIONS = {".tsx", ".jsx"}
SERVER_JS_PARTS = {"api", "server", "backend", "scripts", "lib", "auth", "routes"}
UI_JS_PARTS = {"web", "components", "ui", "pages"}

NATIVE_MARKER_RE = re.compile(r"""(?:\\?["']openship\\?["']|\bopenship)\s*:\s*\\?["']application\.failure\\?["']""")
FUNC_HEADER_RE = re.compile(
    r"^(?P<indent>[ \t]*)(?:export\s+)?(?:async\s+)?(?:"
    r"func\s+(?:\([^)]*\)\s*)?(?P<go_name>[A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*\((?P<go_params>[^)]*)\)"
    r"|function\s+(?P<fn_name>[A-Za-z_$][\w$]*)\s*\((?P<fn_params>[^)]*)\)"
    r"|(?:const|let|var)\s+(?P<var_name>[A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?\((?P<var_params>[^)]*)\)\s*(?::[^=]+)?=>"
    r"|def\s+(?P<py_name>[A-Za-z_]\w*)\s*\((?P<py_params>[^)]*)\)"
    r")"
)
SERVER_LOG_RE = re.compile(
    r"(?:Logger\(\)\.(?:Error|Warn)|slog\.(?:Error|Warn)|log\.(?:Printf|Println|Print|Error|Warn|Fatal)"
    r"|console\.(?:error|warn)|logger\.(?:error|warning|exception)|logging\.(?:error|warning|exception)"
    r"|fmt\.Fprintf\(os\.Stderr)"
)
AUTH_PATH_RE = re.compile(r"(?:^|/)(?:.*(?:auth|oauth|login|signin|callback|redirect|sso|session|otp).*)")
COMMENT_LINE_RE = re.compile(r"^\s*(?://|#|/\*|\*)")

# user_friction
DOT_CATCH_NOOP_RE = re.compile(
    r"\.catch\s*\(\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)?\s*=>\s*(?:\{\s*\}|null|undefined|false|\[\])\s*\)"
)
FETCH_CTX_RE = re.compile(r"\b(?:fetch|axios)\s*\(|pb\.collection\s*\(")
EMPTY_CATCH_HEAD_RE = re.compile(r"\bcatch\s*(?:\([^)]*\))?\s*\{")
EMPTY_CATCH_ONE_LINE_RE = re.compile(r"\bcatch\s*(?:\([^)]*\))?\s*\{\s*(?://[^\n]*)?\s*\}")
AWAIT_FETCH_RE = re.compile(r"\bawait\s+fetch\s*\(")
ERROR_BOUNDARY_RE = re.compile(r"\b(?:ErrorBoundary|componentDidCatch)\b")

# api_failures
GO_PACKAGE_MAIN_RE = re.compile(r"(?m)^\s*package\s+main\b")
GO_PB_SERVER_RE = re.compile(r"\b(?:OnServe\s*\(|pocketbase\.New\b)")
NEXT_ON_REQUEST_ERR_RE = re.compile(r"\bonRequestError\b")
FMT_FPRINT_RE = re.compile(r"\bfmt\.F(?:print|printf|println)\s*\(")
EVENT_BAD_ARG_RE = re.compile(r"\b(?:URL\.Path|req\.url|request\.url|String\s*\(\s*err)\b|\.Error\s*\(\s*\)|\.message\b")
EVENT_BAD_TEMPLATE_RE = re.compile(r"(?<!http_)\$\{")
EVENT_LEVEL_OBJ_RE = re.compile(r"""(?:["']level["']|\blevel)\s*:\s*(?:["']([^"']*)["']|(\d+|true|false|null)\b)""")
EVENT_LEVEL_CALL_ARG_RE = re.compile(r"""^\s*(?:["']([^"']*)["']|(\d+|true|false|null)\b)""")
LEVEL_WARN_OBJ_RE = re.compile(r"""(?:["']level["']|\blevel)\s*:\s*["']warn["']""")
NEXT_5XX_RE = re.compile(r"\b(?:status\s*:\s*50[0-4]|statusCode\s*=\s*50[0-4])\b")
MCP_FILE_RE = re.compile(r"\b(?:AddTool|registerTool|mcp\.NewServer|McpServer)\b")
MCP_TOOL_ERR_RE = re.compile(r"\b[Ii]sError\s*:\s*true\b")
SERVER_ERR_LOG_RE = re.compile(
    r"\b(?:Logger\(\)\.Error|slog\.Error|console\.error|logger\.error|logging\.error|logging\.exception)\s*\("
)

# db
GO_DB_IGNORED_RE = re.compile(
    r"^\s*_\s*=\s*[\w.()\[\]]+\.(?:Save|SaveNoValidate|Delete|Exec|RunInTransaction)\s*\("
)
GO_ROWS_NEXT_RE = re.compile(r"\bfor\b.*\brows\w*\.Next\s*\(\s*\)")
GO_DB_IF_ERR_RE = re.compile(r"\bif\s+err\s*:=.*\.(?:Save|SaveNoValidate|Delete|RunInTransaction|Exec)\s*\(")
JS_DB_CALL_RE = re.compile(r"\b(?:db\.(?:prepare|exec|run)|pb\.collection)\s*\(")
RETURN_EMPTY_RE = re.compile(r"\breturn\s+(?:null|undefined|false|\[\])\b")
RETURN_NIL_ONLY_RE = re.compile(r"\breturn\s+nil\s*(?:$|[}\n])")

# streams
GO_SCANNER_SCAN_RE = re.compile(r"\bfor\b.*\.Scan\s*\(\s*\)")
SERVER_STREAM_RE = re.compile(
    r"\bnew\s+ReadableStream\b|Content-Type[\"']?\s*[,:]\s*[\"'][^\"']*(?:text/event-stream|application/x-ndjson)"
    r"|\bhttp\.Flusher\b|\bNewResponseController\b"
)
WS_ERROR_RE = re.compile(r"\.onerror\b|\b(?:ReadMessage|WriteMessage)\s*\(|\bnew\s+EventSource\s*\(")

# background
GO_CRON_RE = re.compile(r"\.Cron\s*\(\s*\)\.(?:MustAdd|Add)\s*\(")
NODE_INTERVAL_RE = re.compile(r"\bsetInterval\s*\(")
GO_GOROUTINE_RE = re.compile(r"\bgo\s+func\s*\(")
HTTP_202_RE = re.compile(r"\bStatusAccepted\b|\bstatus\s*:\s*202\b")
JS_SPAWN_RE = re.compile(r"\b(?:spawn|fork)\s*\(")
JS_EXEC_FILE_RE = re.compile(r"\bexecFile\s*\(")
JS_CALLBACK_RE = re.compile(r"=>|\bfunction\b")
JS_ERROR_EVENT_RE = re.compile(r"""["']error["']""")
JS_EXIT_EVENT_RE = re.compile(r"""["'](?:exit|close)["']""")
AWAIT_OR_RETURN_RE = re.compile(r"\b(?:await|return)\b")
GO_EXEC_START_RE = re.compile(r"exec\.Command.*\.Start\s*\(")
GO_CMD_START_RE = re.compile(r"\bcmd\.Start\s*\(")

# auth
AUTH_401_RE = re.compile(r"\bstatus\s*:\s*40[13]\b")
AUTH_REDIRECT_RE = re.compile(r"\b(?:Redirect|NextResponse\.redirect|Response\.redirect)\s*\(")
AUTH_MAIL_RE = re.compile(r"\b(?:NewMailClient\(\)\.Send|sendMail|resend\.emails\.send)\s*\(")
ERR_BRANCH_RE = re.compile(r"\berr\s*!=\s*nil\b|\bcatch\b")

# warnings_security_deprecations
LOG_CALL_RE = re.compile(
    r"(?:console\.(?:log|info|warn|error)|Logger\(\)\.(?:Info|Warn|Error)|slog\.(?:Info|Warn|Error)"
    r"|log\.Printf|fmt\.Fprintf\(\s*os\.Stderr|logger\.(?:info|warning|error|exception)"
    r"|logging\.(?:info|warning|error|exception))\s*\((.*)$"
)
SENSITIVE_ID_RE = re.compile(
    r"\b(?:authorization|cookie|password|passwd|access_token|refresh_token|id_token"
    r"|private_key|api_key|apikey|client_secret|bearer)\b",
    re.I,
)
SCRUBBER_RE = re.compile(r"\b(?:scrub|redact|sanitize)\w*\b", re.I)
QUOTED_STR_RE = re.compile(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'')
TEMPLATE_STR_RE = re.compile(r"`[^`]*`")
TEMPLATE_EXPR_RE = re.compile(r"\$\{([^}]*)\}")
KV_SENSITIVE_RE = re.compile(
    r"""["'](?:authorization|cookie|password|passwd|access_token|refresh_token|id_token"""
    r"""|private_key|api_key|apikey|client_secret|bearer)["']\s*[,:]\s*(?!["'`])""",
    re.I,
)
TLS_BYPASS_RE = re.compile(
    r"\bInsecureSkipVerify\s*:\s*true\b|\brejectUnauthorized\s*:\s*false\b|\bverify\s*=\s*False\b"
)
DYNAMIC_EVAL_RE = re.compile(r"(?<![.\w])eval\s*\(|\bnew\s+Function\s*\(")
EXPECTED_STATUS_RE = re.compile(
    r"\b(?:StatusNotFound|StatusBadRequest|StatusUnauthorized|AbortError|ErrCanceled|canceled|cancelled)\b"
    r"|\bstatus\s*:\s*40[014]\b"
)
DEPRECATED_API_RE = re.compile(
    r'"io/ioutil"|\bioutil\.|\brand\.Seed\s*\(|\bnew\s+Buffer\s*\(|\burl\.parse\s*\(|\.substr\s*\('
    r"|\bdocument\.execCommand\s*\(|\bdatetime\.utcnow\s*\(|\bdatetime\.utcfromtimestamp\s*\("
    r"|\basyncio\.get_event_loop\s*\(|\bpkg_resources\b|\bUNSAFE_componentWill\w*|\bfindDOMNode\s*\("
)

# suppression
PY_EXCEPT_RE = re.compile(r"^\s*except\b[^:\n]*:\s*(?:#[^\n]*)?$")
PY_EXCEPT_PASS_INLINE_RE = re.compile(r"^\s*except\b[^:\n]*:\s*pass\b")
PY_SUPPRESS_EXC_RE = re.compile(r"\bcontextlib\.suppress\s*\(\s*(?:BaseException|Exception)\b")
GO_IGNORED_IO_RE = re.compile(
    r"^\s*_\s*=\s*(?!json\.NewEncoder\(\s*os\.Stderr\s*\))[\w.()\[\]]+\."
    r"(?:Send|Decode|Unmarshal|Marshal|WriteFile|MkdirAll|Remove|RemoveAll|WriteString|Flush|SetDeadline|Shutdown)\s*\("
)
SUPPRESS_COMMENT_RE = re.compile(
    r"log\.SetOutput\s*\(\s*io\.Discard\s*\)|console\.(?:error|warn)\s*=\s*(?:\(\s*\)|function)"
    r"|@ts-ignore|eslint-disable[^\n]*(?:no-empty|no-floating-promises)|#\s*noqa(?::[^\n]*(?:E722|B001|S110))"
)
SQL_SCAN_HINT_RE = re.compile(r"\b(?:rows|row|tx)\b", re.I)


class RuleSpec(NamedTuple):
    """Static metadata defaults for one audit rule.

    Attributes:
        category (str): Finding category name.
        confidence (str): Either "evidence" or "heuristic".
        severity (str): One of "high", "medium", or "low".
        summary (str): Fixed description without raw source text.
        verify (str): Fixed manual verification step.
    """

    category: str
    confidence: str
    severity: str
    summary: str
    verify: str


RULES: dict[str, RuleSpec] = {
    "suppressed_logging_or_lint": RuleSpec(
        "suppression",
        "heuristic",
        "low",
        "Logging output, type check, or empty-handler lint rule appears suppressed.",
        "Confirm this suppression does not hide an unexpected failure or dropped promise.",
    ),
    "ui_silent_fetch_catch": RuleSpec(
        "user_friction",
        "evidence",
        "medium",
        "Frontend request swallows failure with a fallback value in .catch.",
        "Check whether users see stale or empty state instead of an error message or retry action.",
    ),
    "ui_empty_catch": RuleSpec(
        "user_friction",
        "evidence",
        "medium",
        "UI component contains an empty catch block.",
        "Inspect the try body to confirm expected abort only, or surface user feedback.",
    ),
    "ui_unchecked_fetch_parse": RuleSpec(
        "user_friction",
        "heuristic",
        "low",
        "UI fetch parses JSON without checking response status.",
        "Check how non-2xx HTML or error JSON responses appear to the user.",
    ),
    "web_missing_error_boundary": RuleSpec(
        "user_friction",
        "heuristic",
        "low",
        "Frontend has multiple UI components with no ErrorBoundary or error.tsx/js detected.",
        "Confirm uncaught render errors show a recovery screen instead of a blank page.",
    ),
    "redalert_contract_violation": RuleSpec(
        "api_failures",
        "evidence",
        "high",
        "Failure event call or payload may violate the static four-field OpenShip schema.",
        "Emit only openship ('application.failure'), level ('warn'/'error'), static journey, and static code.",
    ),
    "next_handled_5xx_without_redalert": RuleSpec(
        "api_failures",
        "evidence",
        "high",
        "Server route returns a handled 5xx status without emitting a native failure event.",
        "Emit one native openship 'application.failure' event with the static route pattern after final failure handling.",
    ),
    "mcp_tool_error_without_alert": RuleSpec(
        "api_failures",
        "heuristic",
        "medium",
        "MCP tool returns an error result without a nearby native failure event.",
        "Separate expected user input errors from internal tool failures and emit on internal ones.",
    ),
    "server_error_log_without_redalert": RuleSpec(
        "api_failures",
        "heuristic",
        "medium",
        "Server error log has no nearby native failure event.",
        "Check if this failure breaks a user journey and emit once at the owning layer.",
    ),
    "missing_go_redalert_middleware": RuleSpec(
        "api_failures",
        "evidence",
        "high",
        "PocketBase Go server lacks native OpenShip application.failure middleware.",
        "Bind serve middleware emitting openship 'application.failure' before DefaultPanicRecoverMiddlewarePriority.",
    ),
    "missing_next_instrumentation": RuleSpec(
        "api_failures",
        "evidence",
        "high",
        "Next.js app lacks instrumentation.ts/js onRequestError native failure handler.",
        "Add instrumentation.ts or instrumentation.js emitting openship 'application.failure' events.",
    ),
    "db_ignored_write_error": RuleSpec(
        "db",
        "evidence",
        "high",
        "Database write, delete, or transaction error is explicitly discarded.",
        "Handle or log the database error when the caller expects persistence or rollback.",
    ),
    "db_rows_err_unchecked": RuleSpec(
        "db",
        "evidence",
        "medium",
        "Database rows loop does not check rows.Err() after iteration.",
        "Call rows.Err() after the loop so mid-stream DB errors cannot look like partial results.",
    ),
    "db_error_swallowed_or_fallback": RuleSpec(
        "db",
        "heuristic",
        "medium",
        "Database operation failure logs a warning or returns nil without a native failure event.",
        "Confirm whether a failed write is silently skipped or should page as an error.",
    ),
    "scanner_err_unchecked": RuleSpec(
        "streams",
        "evidence",
        "high",
        "Scanner loop finishes without checking scanner.Err().",
        "Check scanner.Err() after the loop so I/O or oversized-line failures are not truncated silently.",
    ),
    "server_stream_without_redalert": RuleSpec(
        "streams",
        "heuristic",
        "high",
        "Streaming response path lacks a nearby native failure event for mid-stream failures.",
        "Log failures inside the stream reader or writer after HTTP 200 headers are sent.",
    ),
    "websocket_error_unlogged": RuleSpec(
        "streams",
        "heuristic",
        "medium",
        "WebSocket or EventSource read/write/error path lacks nearby logging.",
        "Verify unexpected disconnects or decode errors are logged without paging on normal close.",
    ),
    "cron_job_without_redalert": RuleSpec(
        "background",
        "heuristic",
        "high",
        "Scheduled job or server interval lacks a nearby native failure event.",
        "Record terminal job failure once per cycle after retries finish.",
    ),
    "goroutine_unobserved": RuleSpec(
        "background",
        "heuristic",
        "medium",
        "Background goroutine has no recover() or error logging nearby.",
        "Ensure panics and terminal errors are reported through a context-aware handler.",
    ),
    "async_202_worker_observability": RuleSpec(
        "background",
        "heuristic",
        "medium",
        "HTTP 202 accepted handler has no nearby native failure event for worker outcome.",
        "Instrument the downstream worker that owns the final outcome after returning 202.",
    ),
    "child_process_unchecked_exit": RuleSpec(
        "background",
        "evidence",
        "high",
        "Child process spawn lacks both error and exit/close listeners nearby.",
        "Attach error and exit/close listeners and alert on non-zero exit outside shutdown.",
    ),
    "auth_catch_hides_outage_as_401": RuleSpec(
        "auth",
        "evidence",
        "high",
        "Catch block converts an auth error into 401/403 without logging.",
        "Separate invalid credentials from upstream auth outages or timeouts and alert on outages.",
    ),
    "oauth_redirect_error_unlogged": RuleSpec(
        "auth",
        "heuristic",
        "medium",
        "Auth error redirect has no nearby native failure event.",
        "Exclude user cancellation and emit a warning or error on unexpected redirect failures.",
    ),
    "auth_mail_delivery_unalerted": RuleSpec(
        "auth",
        "heuristic",
        "high",
        "Transactional or auth mail send error path lacks a nearby native failure event.",
        "Alert on mail provider delivery failures so OTP and verification outages page promptly.",
    ),
    "log_sensitive_field_risk": RuleSpec(
        "warnings_security_deprecations",
        "evidence",
        "high",
        "Log statement may pass a sensitive auth, token, or password field.",
        "Drop raw headers, credentials, and tokens from logs and keep static error codes only.",
    ),
    "tls_or_eval_security_risk": RuleSpec(
        "warnings_security_deprecations",
        "evidence",
        "high",
        "TLS verification bypass or dynamic code evaluation detected.",
        "Remove disabled certificate checks or eval/Function usage before production.",
    ),
    "noisy_warn_on_expected_or_loop": RuleSpec(
        "warnings_security_deprecations",
        "heuristic",
        "medium",
        "Warning failure event sits near an expected 4xx, cancellation, or abort path.",
        "Confirm expected denials and client aborts do not emit warnings that page after 3 hits.",
    ),
    "deprecated_api_usage": RuleSpec(
        "warnings_security_deprecations",
        "evidence",
        "low",
        "Deprecated runtime or standard-library API referenced.",
        "Replace with the current supported API during the next maintenance touch.",
    ),
    "empty_catch_block": RuleSpec(
        "suppression",
        "evidence",
        "high",
        "Empty catch block discards runtime errors silently.",
        "Handle expected errors explicitly or log unexpected failures at the owning layer.",
    ),
    "promise_catch_swallowed": RuleSpec(
        "suppression",
        "evidence",
        "medium",
        "Promise rejection is swallowed by a no-op .catch fallback.",
        "Confirm rejection is strictly optional cleanup or surface/log the failure.",
    ),
    "ignored_fallible_return": RuleSpec(
        "suppression",
        "evidence",
        "medium",
        "Go call discards an error return from I/O, encoding, or shutdown.",
        "Check whether a failed write, send, decode, or shutdown can break downstream state.",
    ),
}


def is_excluded_file(path: Path) -> str | None:
    """Return skip bucket name for an excluded file, or None to scan it.

    Args:
        path (Path): Candidate file path.

    Returns:
        (str | None): Skip counter key when excluded, otherwise None.
    """
    if path.is_symlink():
        return "symlink"
    name = path.name
    lower = name.lower()
    suffix = path.suffix.lower()
    stem = path.stem.lower()
    norm_stem = re.sub(r"[-.\s]+", "_", stem)
    if name.startswith(".") or ".env" in lower or lower == "next-env.d.ts":
        return "excluded_file"
    if suffix in SENSITIVE_EXTENSIONS or SENSITIVE_STEM_RE.search(norm_stem):
        return "excluded_file"
    if suffix not in SOURCE_EXTENSIONS:
        return "non_source"
    if any(lower.endswith(sfx) for sfx in EXCLUDED_FILE_SUFFIXES) or ".generated." in lower:
        return "excluded_file"
    if (
        stem.endswith(("_test", "-test", ".test", ".spec", ".stories", ".mock"))
        or stem.startswith(("test_", "test-"))
        or lower == "conftest.py"
        or (suffix == ".swift" and stem.endswith(("tests", "test")))
    ):
        return "excluded_file"
    return None


def iter_source_files(root: Path) -> tuple[list[Path], Counter[str], str]:
    """Walk source files under root while pruning hidden, excluded, and symlinked paths.

    Args:
        root (Path): Repository root directory.

    Returns:
        (list[Path]): Sorted source file paths to inspect.
        (Counter[str]): Skip counts by reason.
        (str): First detected Next.js config relative path, or empty string.
    """
    files: list[Path] = []
    skipped: Counter[str] = Counter()
    first_next_config = ""
    stack = [root]

    while stack:
        current = stack.pop()
        try:
            entries = sorted(current.iterdir(), key=lambda p: p.name)
        except OSError:
            skipped["unreadable"] += 1
            continue
        for entry in entries:
            if entry.is_symlink():
                skipped["symlink"] += 1
                continue
            if entry.is_dir():
                if entry.name.startswith(".") or entry.name.lower() in EXCLUDED_DIRS:
                    skipped["excluded_dir"] += 1
                else:
                    stack.append(entry)
                continue
            if not entry.is_file():
                continue
            if entry.name.lower() in NEXT_CONFIG_NAMES and not first_next_config:
                first_next_config = entry.relative_to(root).as_posix()
            reason = is_excluded_file(entry)
            if reason is not None:
                skipped[reason] += 1
                continue
            try:
                if entry.stat().st_size > MAX_FILE_BYTES:
                    skipped["oversized"] += 1
                    continue
            except OSError:
                skipped["unreadable"] += 1
                continue
            files.append(entry)

    files.sort()
    return files, skipped, first_next_config


def is_ui_file(rel: str, suffix: str) -> bool:
    """Return whether rel is a frontend UI source file.

    Args:
        rel (str): POSIX repo-relative path.
        suffix (str): Lowercase file extension.

    Returns:
        (bool): True for component and frontend helper files.
    """
    p = Path(rel.lower())
    if p.name in {"route.ts", "route.js", *INSTRUMENTATION_NAMES}:
        return False
    if suffix in UI_EXTENSIONS:
        return True
    if suffix not in {".ts", ".js"}:
        return False
    parts = set(p.parts[:-1])
    if parts & (SERVER_JS_PARTS | {"cmd"}):
        return False
    return bool(parts & UI_JS_PARTS)


def is_server_file(rel: str, suffix: str) -> bool:
    """Return whether rel is a server, API, worker, or CLI script file.

    Args:
        rel (str): POSIX repo-relative path.
        suffix (str): Lowercase file extension.

    Returns:
        (bool): True for server-executed code files.
    """
    if suffix in {".go", ".py"}:
        return True
    if suffix not in {".ts", ".js", ".mjs", ".cjs"}:
        return False
    p = Path(rel.lower())
    if p.name in {"route.ts", "route.js", *INSTRUMENTATION_NAMES}:
        return True
    return bool(set(p.parts[:-1]) & SERVER_JS_PARTS)


def is_auth_file(rel: str) -> bool:
    """Return whether rel belongs to an auth, OAuth, session, or redirect path.

    Args:
        rel (str): POSIX repo-relative path.

    Returns:
        (bool): True when path tokens indicate auth responsibility.
    """
    return bool(AUTH_PATH_RE.search(rel.lower()))


def window_text(lines: list[str], index: int, before: int, after: int) -> str:
    """Join lines around index using inclusive-start, exclusive-end bounds.

    Args:
        lines (list[str]): File lines.
        index (int): Zero-based line index.
        before (int): Number of preceding lines to include.
        after (int): Number of following lines to include (including index).

    Returns:
        (str): Joined slice of lines.
    """
    return "\n".join(lines[max(0, index - before) : min(len(lines), index + after)])


def _advance_quote(text: str, pos: int, quote: str) -> str:
    """Update active quote state for one character step inside text.

    Args:
        text (str): Source text being scanned.
        pos (int): Character index to inspect.
        quote (str): Active quote delimiter or empty string.

    Returns:
        (str): Updated active quote delimiter.
    """
    ch = text[pos]
    if quote:
        if ch == quote and (quote == "`" or not _is_escaped(text, pos)):
            return ""
        return quote
    if ch in ('"', "'", "`"):
        return ch
    return ""


def _is_escaped(text: str, pos: int) -> bool:
    """Return whether character at pos is preceded by an odd number of backslashes.

    Args:
        text (str): Source text.
        pos (int): Character index.

    Returns:
        (bool): True when escaped by a backslash.
    """
    backslashes = 0
    idx = pos - 1
    while idx >= 0 and text[idx] == "\\":
        backslashes += 1
        idx -= 1
    return bool(backslashes % 2)


def _find_matching_delimiter(text: str, start: int, opener: str, closer: str) -> int:
    """Find matching closer index starting at opener while skipping string literals.

    Args:
        text (str): Source text containing opener at start.
        start (int): Index of the opening delimiter.
        opener (str): Opening delimiter character.
        closer (str): Closing delimiter character.

    Returns:
        (int): Index of the matching closer, or -1 if unmatched.
    """
    depth = 0
    quote = ""
    for pos in range(start, len(text)):
        ch = text[pos]
        if quote:
            quote = _advance_quote(text, pos, quote)
            continue
        if ch in ('"', "'", "`"):
            quote = ch
            continue
        if ch == opener:
            depth += 1
        elif ch == closer:
            depth -= 1
            if depth == 0:
                return pos
    return -1


def _enclosing_string_literal(text: str, target_pos: int) -> tuple[str, int, int] | None:
    """Return enclosing string literal delimiter and bounds around target_pos, if any.

    Args:
        text (str): Source text slice.
        target_pos (int): Offset where a match starts inside text.

    Returns:
        (tuple[str, int, int] | None): Tuple of (delimiter, open_idx, close_idx) or None.
    """
    pos = 0
    while pos < len(text) and pos <= target_pos:
        ch = text[pos]
        if ch not in ('"', "'", "`"):
            pos += 1
            continue
        start = pos
        delim = ch
        pos += 1
        while pos < len(text):
            if text[pos] == delim and (delim == "`" or not _is_escaped(text, pos)):
                if start < target_pos < pos:
                    return delim, start, pos
                pos += 1
                break
            pos += 1
    return None


def _extract_embedded_json_object(raw: str, delim: str, marker_offset: int) -> str | None:
    """Extract JSON object around marker_offset from a string literal body.

    Args:
        raw (str): Content inside a string literal without outer delimiters.
        delim (str): Outer quote delimiter.
        marker_offset (int): Approximate marker start offset inside raw.

    Returns:
        (str | None): Unescaped JSON object text, or None if not found.
    """
    unescaped = raw.replace('\\"', '"') if delim == '"' else raw.replace("\\'", "'") if delim == "'" else raw
    m = NATIVE_MARKER_RE.search(unescaped)
    anchor = m.start() if m else max(0, min(marker_offset, len(unescaped)))
    brace_stack: list[int] = []
    quote = ""
    for pos in range(min(anchor, len(unescaped))):
        ch = unescaped[pos]
        if quote:
            quote = _advance_quote(unescaped, pos, quote)
            continue
        if ch in ('"', "'", "`"):
            quote = ch
        elif ch == "{":
            brace_stack.append(pos)
        elif ch == "}" and brace_stack:
            brace_stack.pop()
    if not brace_stack:
        return None
    open_idx = brace_stack[-1]
    close_idx = _find_matching_delimiter(unescaped, open_idx, "{", "}")
    return unescaped[open_idx : close_idx + 1] if close_idx != -1 else unescaped[open_idx:]


def extract_object_literal(lines: list[str], index: int, limit: int = 12) -> str | None:
    """Extract the object literal or string-embedded JSON object containing index's marker.

    Args:
        lines (list[str]): Source file lines.
        index (int): Zero-based line index where the native marker matched.
        limit (int, optional): Maximum lines forward to inspect.

    Returns:
        (str | None): Object text preserving template braces inside strings, or None.
    """
    line = lines[index]
    match = NATIVE_MARKER_RE.search(line)
    if not match:
        return None

    start_line = max(0, index - 4)
    end_line = min(len(lines), index + limit)
    snippet = "\n".join(lines[start_line:end_line])
    line_offset = sum(len(lines[i]) + 1 for i in range(start_line, index))
    target_pos = line_offset + match.start()

    # Check single-line or multiline string literals (such as Go fmt.Fprintf JSON strings).
    str_info = _enclosing_string_literal(snippet, target_pos)
    if str_info is not None:
        delim, open_q, close_q = str_info
        return _extract_embedded_json_object(snippet[open_q + 1 : close_q], delim, target_pos - open_q - 1)

    brace_stack: list[int] = []
    quote = ""
    for pos in range(target_pos):
        ch = snippet[pos]
        if quote:
            quote = _advance_quote(snippet, pos, quote)
            continue
        if ch in ('"', "'", "`"):
            quote = ch
        elif ch == "{":
            brace_stack.append(pos)
        elif ch == "}" and brace_stack:
            brace_stack.pop()
    if not brace_stack:
        return None
    open_idx = brace_stack[-1]
    close_idx = _find_matching_delimiter(snippet, open_idx, "{", "}")
    return snippet[open_idx : close_idx + 1] if close_idx != -1 else snippet[open_idx:]


def extract_object_keys(obj_text: str) -> set[str]:
    """Extract top-level keys from a JSON, JS, Python, or Go map object literal.

    Args:
        obj_text (str): Object literal starting with '{'.

    Returns:
        (set[str]): Top-level key names found at brace depth 1.
    """
    keys: set[str] = set()
    n = len(obj_text)
    pos = obj_text.find("{")
    if pos == -1:
        return keys
    pos += 1
    brace_depth = 1
    paren_depth = 0
    bracket_depth = 0
    expect_key = True

    while pos < n and brace_depth > 0:
        ch = obj_text[pos]
        if ch in " \t\r\n":
            pos += 1
            continue
        if ch == ",":
            if brace_depth == 1 and paren_depth == 0 and bracket_depth == 0:
                expect_key = True
            pos += 1
            continue
        if ch in ('"', "'"):
            delim = ch
            start = pos + 1
            pos += 1
            while pos < n and not (obj_text[pos] == delim and not _is_escaped(obj_text, pos)):
                pos += 1
            token = obj_text[start:pos]
            pos += 1
            if expect_key and brace_depth == 1 and paren_depth == 0 and bracket_depth == 0:
                look = pos
                while look < n and obj_text[look] in " \t\r\n":
                    look += 1
                if look < n and obj_text[look] == ":":
                    keys.add(token)
                    expect_key = False
                    pos = look + 1
            continue
        if ch == "`":
            pos += 1
            while pos < n and obj_text[pos] != "`":
                pos += 1
            pos += 1
            continue
        if ch == "{":
            brace_depth += 1
        elif ch == "}":
            brace_depth -= 1
        elif ch == "(":
            paren_depth += 1
        elif ch == ")":
            paren_depth = max(0, paren_depth - 1)
        elif ch == "[":
            bracket_depth += 1
        elif ch == "]":
            bracket_depth = max(0, bracket_depth - 1)
        elif expect_key and brace_depth == 1 and paren_depth == 0 and bracket_depth == 0 and (ch.isalpha() or ch == "_"):
            start = pos
            while pos < n and (obj_text[pos].isalnum() or obj_text[pos] in "_$"):
                pos += 1
            token = obj_text[start:pos]
            look = pos
            while look < n and obj_text[look] in " \t\r\n":
                look += 1
            if look < n and obj_text[look] == ":":
                keys.add(token)
                expect_key = False
                pos = look + 1
            continue
        pos += 1
    return keys


def extract_call_expr(lines: list[str], index: int, start_col: int = 0, limit: int = 8) -> str:
    """Extract balanced parenthesized call expression text starting on index at start_col.

    Args:
        lines (list[str]): File lines.
        index (int): Zero-based starting line index.
        start_col (int, optional): Column offset on lines[index].
        limit (int, optional): Maximum lines to inspect.

    Returns:
        (str): Substring covering from the opening '(' through its matching ')' (or end of window).
    """
    end = min(len(lines), index + limit)
    snippet = "\n".join([lines[index][start_col:], *lines[index + 1 : end]])
    open_idx = snippet.find("(")
    if open_idx == -1:
        return ""
    close_idx = _find_matching_delimiter(snippet, open_idx, "(", ")")
    return snippet[open_idx : close_idx + 1] if close_idx != -1 else snippet[open_idx:]


def brace_closes_within(lines: list[str], index: int, limit: int = 16) -> bool:
    """Return whether the first brace block starting at or after index closes within limit lines.

    Args:
        lines (list[str]): File lines.
        index (int): Zero-based starting line index.
        limit (int, optional): Maximum number of lines to inspect.

    Returns:
        (bool): True when the matching '}' appears inside the window.
    """
    snippet = "\n".join(lines[index : min(len(lines), index + limit)])
    open_idx = snippet.find("{")
    if open_idx == -1:
        return False
    return _find_matching_delimiter(snippet, open_idx, "{", "}") != -1


def extract_brace_body(lines: list[str], index: int, limit: int = 12) -> str:
    """Return text inside the first brace block starting at or after index.

    Args:
        lines (list[str]): File lines.
        index (int): Zero-based starting line index.
        limit (int, optional): Maximum number of lines to inspect.

    Returns:
        (str): Block text bounded by its matching closing brace.
    """
    snippet = "\n".join(lines[index : min(len(lines), index + limit)])
    open_idx = snippet.find("{")
    if open_idx == -1:
        return snippet
    close_idx = _find_matching_delimiter(snippet, open_idx, "{", "}")
    return snippet[: close_idx + 1] if close_idx != -1 else snippet


def python_block_closes_within(lines: list[str], index: int, limit: int = 16) -> bool:
    """Return whether a Python function body starting at index ends within limit lines.

    Args:
        lines (list[str]): File lines.
        index (int): Zero-based line index of the def header.
        limit (int, optional): Maximum body lines allowed.

    Returns:
        (bool): True when the function body returns to base indentation within limit lines.
    """
    base_indent = len(lines[index]) - len(lines[index].lstrip(" \t"))
    end = min(len(lines), index + limit)
    if end == len(lines):
        return True
    for nxt in lines[index + 1 : end + 1]:
        stripped = nxt.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if len(nxt) - len(nxt.lstrip(" \t")) <= base_indent:
            return True
    return False


def discover_alert_helpers(loaded: list[tuple[Path, str, str, str]]) -> tuple[set[str], set[str]]:
    """Discover repo-local compact helper functions that emit the native OpenShip marker.

    Args:
        loaded (list[tuple[Path, str, str, str]]): Loaded (path, rel, suffix, text) entries.

    Returns:
        (set[str]): All discovered helper function names.
        (set[str]): Subset of helper names whose first parameter is named 'level'.
    """
    helpers: set[str] = set()
    level_helpers: set[str] = set()
    for _, _, suffix, text in loaded:
        if not NATIVE_MARKER_RE.search(text):
            continue
        lines = text.splitlines()
        for idx, line in enumerate(lines):
            if not NATIVE_MARKER_RE.search(line):
                continue
            for back in range(idx, max(-1, idx - 9), -1):
                match = FUNC_HEADER_RE.match(lines[back])
                if not match:
                    continue
                if len(match.group("indent")) > 4:
                    break
                name = match.group("go_name") or match.group("fn_name") or match.group("var_name") or match.group("py_name")
                params = (
                    match.group("go_params")
                    or match.group("fn_params")
                    or match.group("var_params")
                    or match.group("py_params")
                    or ""
                )
                if not name or name in NON_HELPER_NAMES or not params.strip():
                    break
                compact = (
                    python_block_closes_within(lines, back, limit=16)
                    if suffix == ".py"
                    else brace_closes_within(lines, back, limit=16)
                )
                if compact:
                    helpers.add(name)
                    if re.match(r"^\s*(?:self\s*,\s*)?level\b", params):
                        level_helpers.add(name)
                break
    return helpers, level_helpers


def is_empty_js_catch(lines: list[str], index: int) -> bool:
    """Detect single-line or multi-line empty JS/TS catch blocks starting at index.

    Args:
        lines (list[str]): File lines.
        index (int): Zero-based index containing the catch token.

    Returns:
        (bool): True when the catch body holds only whitespace or line comments.
    """
    line = lines[index]
    if EMPTY_CATCH_ONE_LINE_RE.search(line):
        return True
    match = EMPTY_CATCH_HEAD_RE.search(line)
    if not match:
        return False
    rest = line[match.end() :].strip()
    if rest and not rest.startswith("//"):
        return False
    for nxt in lines[index + 1 : min(len(lines), index + 5)]:
        stripped = nxt.strip()
        if not stripped or stripped.startswith("//"):
            continue
        return stripped.startswith("}")
    return False


def has_sensitive_log_arg(call_args: str) -> bool:
    """Check whether logging call arguments expose a sensitive identifier or key-value.

    Args:
        call_args (str): Substring after the opening parenthesis of a log call.

    Returns:
        (bool): True when a non-literal argument or key-value references a secret token.
    """
    if SCRUBBER_RE.search(call_args):
        return False
    if KV_SENSITIVE_RE.search(call_args):
        return True
    template_exprs = " ".join(TEMPLATE_EXPR_RE.findall(call_args))
    if template_exprs and SENSITIVE_ID_RE.search(template_exprs):
        return True
    stripped = TEMPLATE_STR_RE.sub(" ", call_args)
    stripped = QUOTED_STR_RE.sub(" ", stripped)
    return bool(SENSITIVE_ID_RE.search(stripped))


def _has_invalid_object_level(obj_text: str) -> bool:
    """Return whether an object literal declares an invalid severity level.

    Args:
        obj_text (str): Object literal text.

    Returns:
        (bool): True when level is non-string or outside warn/error (ignoring format verbs).
    """
    match = EVENT_LEVEL_OBJ_RE.search(obj_text)
    if not match:
        return False
    if match.group(2) is not None:
        return True
    level = match.group(1)
    return not level.startswith("%") and level not in {"warn", "error"}


def _has_invalid_call_level(call_text: str) -> bool:
    """Return whether the first argument in call_text is an invalid literal severity level.

    Args:
        call_text (str): Parenthesized call expression text starting with '('.

    Returns:
        (bool): True when the first literal argument is not 'warn' or 'error'.
    """
    match = EVENT_LEVEL_CALL_ARG_RE.match(call_text[1:])
    if not match:
        return False
    if match.group(2) is not None:
        return True
    return match.group(1) not in {"warn", "error"}


def has_event_contract_violation(
    lines: list[str],
    index: int,
    *,
    helper_call_re: re.Pattern[str] | None,
    level_helper_call_re: re.Pattern[str] | None,
) -> bool:
    """Check whether a native failure event or helper call violates the four-field schema.

    Args:
        lines (list[str]): Source file lines.
        index (int): Zero-based line index to inspect.
        helper_call_re (re.Pattern[str] | None): Compiled regex matching discovered helper calls.
        level_helper_call_re (re.Pattern[str] | None): Compiled regex matching level-first helper calls.

    Returns:
        (bool): True when extra keys, invalid levels, or dynamic arguments appear.
    """
    line = lines[index]
    if FUNC_HEADER_RE.match(line):
        return False

    if NATIVE_MARKER_RE.search(line):
        obj_text = extract_object_literal(lines, index) or line
        keys = extract_object_keys(obj_text)
        if "openship" in keys and keys - ALLOWED_EVENT_KEYS:
            return True
        if _has_invalid_object_level(obj_text):
            return True
        if EVENT_BAD_ARG_RE.search(obj_text) or EVENT_BAD_TEMPLATE_RE.search(obj_text):
            return True
        for back in range(index, max(-1, index - 4), -1):
            fmt_match = FMT_FPRINT_RE.search(lines[back])
            if fmt_match:
                call_text = extract_call_expr(lines, back, fmt_match.start(), limit=8)
                if EVENT_BAD_ARG_RE.search(call_text) or EVENT_BAD_TEMPLATE_RE.search(call_text):
                    return True
                break

    if helper_call_re is not None:
        for match in helper_call_re.finditer(line):
            call_text = extract_call_expr(lines, index, match.start(), limit=6)
            if EVENT_BAD_ARG_RE.search(call_text) or EVENT_BAD_TEMPLATE_RE.search(call_text):
                return True
            if level_helper_call_re is not None and level_helper_call_re.match(line, match.start()):
                if _has_invalid_call_level(call_text):
                    return True
    return False


def add_finding(
    findings: list[dict[str, Any]],
    last_seen: dict[tuple[str, str], int],
    rel: str,
    line: int,
    rule: str,
    *,
    confidence: str | None = None,
    severity: str | None = None,
    summary: str | None = None,
    verify: str | None = None,
) -> None:
    """Append a finding using RULES defaults while deduplicating repeats within 10 lines.

    Args:
        findings (list[dict[str, Any]]): Destination finding list.
        last_seen (dict[tuple[str, str], int]): Last emitted line per (file, rule).
        rel (str): POSIX repo-relative path.
        line (int): One-based line number.
        rule (str): Rule key in RULES.
        confidence (str | None, optional): Optional override for confidence.
        severity (str | None, optional): Optional override for severity.
        summary (str | None, optional): Optional override for summary text.
        verify (str | None, optional): Optional override for verification guidance.
    """
    key = (rel, rule)
    if key in last_seen and line - last_seen[key] < 10:
        return
    last_seen[key] = line
    spec = RULES[rule]
    findings.append(
        {
            "category": spec.category,
            "rule": rule,
            "confidence": confidence or spec.confidence,
            "severity": severity or spec.severity,
            "file": rel,
            "line": line,
            "location": f"{rel}:{line}",
            "summary": summary or spec.summary,
            "verify": verify or spec.verify,
        }
    )


def _has_nearby_alert(window: str, alert_re: re.Pattern[str]) -> bool:
    """Return whether window contains a native failure marker or discovered helper."""
    return bool(alert_re.search(window))


def _has_nearby_server_log(window: str, alert_re: re.Pattern[str]) -> bool:
    """Return whether window contains a server log call or native failure event."""
    return bool(SERVER_LOG_RE.search(window) or alert_re.search(window))


def scan_file(
    rel: str,
    suffix: str,
    text: str,
    findings: list[dict[str, Any]],
    last_seen: dict[tuple[str, str], int],
    *,
    alert_re: re.Pattern[str],
    helper_call_re: re.Pattern[str] | None,
    level_helper_call_re: re.Pattern[str] | None,
    warn_helper_re: re.Pattern[str] | None,
) -> None:
    """Run all line-level and window-level audit rules on one source file.

    Args:
        rel (str): POSIX repo-relative path.
        suffix (str): Lowercase file extension.
        text (str): UTF-8 decoded file content.
        findings (list[dict[str, Any]]): Destination finding list.
        last_seen (dict[tuple[str, str], int]): Per-file rule deduplication tracker.
        alert_re (re.Pattern[str]): Compiled regex matching native marker or repo helpers.
        helper_call_re (re.Pattern[str] | None): Compiled regex matching discovered helper calls.
        level_helper_call_re (re.Pattern[str] | None): Compiled regex matching level-first helper calls.
        warn_helper_re (re.Pattern[str] | None): Compiled regex matching warn-level helper calls.
    """
    is_helper = Path(rel).name.lower() in HELPER_FILENAMES
    ui_file = is_ui_file(rel, suffix)
    server_file = is_server_file(rel, suffix)
    auth_file = is_auth_file(rel)
    is_go = suffix == ".go"
    is_js = suffix in JS_EXTENSIONS
    is_py = suffix == ".py"
    has_mcp = bool(MCP_FILE_RE.search(text))

    def emit(rule: str, line_no: int, **overrides: str) -> None:
        add_finding(findings, last_seen, rel, line_no, rule, **overrides)

    lines = text.splitlines()
    for idx, line in enumerate(lines):
        ln = idx + 1
        if not line.strip():
            continue

        # Suppression comments live on comment lines, so check them before skipping comments.
        if SUPPRESS_COMMENT_RE.search(line):
            emit("suppressed_logging_or_lint", ln)
        if COMMENT_LINE_RE.match(line):
            continue

        ui_fetch_matched = False

        # 1. user_friction
        if is_js and not (server_file and not ui_file) and DOT_CATCH_NOOP_RE.search(line):
            if FETCH_CTX_RE.search(window_text(lines, idx, 4, 1)):
                ui_fetch_matched = True
                emit("ui_silent_fetch_catch", ln)

        if suffix in UI_EXTENSIONS and is_empty_js_catch(lines, idx):
            emit("ui_empty_catch", ln)

        if suffix in UI_EXTENSIONS and AWAIT_FETCH_RE.search(line):
            fetch_win = window_text(lines, idx, 0, 4)
            if ".json(" in fetch_win and ".ok" not in fetch_win and ".status" not in fetch_win:
                emit("ui_unchecked_fetch_parse", ln)

        # 2. api_failures
        if (NATIVE_MARKER_RE.search(line) or (helper_call_re and helper_call_re.search(line))) and (
            has_event_contract_violation(
                lines,
                idx,
                helper_call_re=helper_call_re,
                level_helper_call_re=level_helper_call_re,
            )
        ):
            emit("redalert_contract_violation", ln)

        if is_js and server_file and NEXT_5XX_RE.search(line):
            if not _has_nearby_alert(window_text(lines, idx, 10, 4), alert_re):
                emit("next_handled_5xx_without_redalert", ln)

        if has_mcp and MCP_TOOL_ERR_RE.search(line):
            if not _has_nearby_alert(window_text(lines, idx, 6, 5), alert_re):
                emit("mcp_tool_error_without_alert", ln)

        if server_file and not is_helper and SERVER_ERR_LOG_RE.search(line):
            if not _has_nearby_alert(window_text(lines, idx, 6, 7), alert_re):
                emit("server_error_log_without_redalert", ln)

        # 3. db
        if is_go and GO_DB_IGNORED_RE.search(line):
            if _has_nearby_alert(window_text(lines, idx, 3, 1), alert_re):
                emit(
                    "db_ignored_write_error",
                    ln,
                    confidence="heuristic",
                    severity="low",
                    summary="Database write/delete error is discarded during error cleanup.",
                )
            else:
                emit("db_ignored_write_error", ln)

        if is_go and GO_ROWS_NEXT_RE.search(line) and ".Err()" not in window_text(lines, idx, 0, 31):
            emit("db_rows_err_unchecked", ln)

        if is_go and GO_DB_IF_ERR_RE.search(line):
            db_win = extract_brace_body(lines, idx, limit=8)
            if not _has_nearby_alert(db_win, alert_re) and (
                "Logger().Warn(" in db_win or RETURN_NIL_ONLY_RE.search(db_win)
            ):
                emit("db_error_swallowed_or_fallback", ln)

        if is_js and JS_DB_CALL_RE.search(line):
            js_db_win = window_text(lines, idx, 0, 12)
            if "catch" in js_db_win and RETURN_EMPTY_RE.search(js_db_win) and not _has_nearby_server_log(js_db_win, alert_re):
                emit(
                    "db_error_swallowed_or_fallback",
                    ln,
                    summary="Database call falls back to an empty value on error without logging.",
                    verify="Confirm missing-record lookups are distinguished from connection or query failures.",
                )

        # 4. streams
        if is_go and GO_SCANNER_SCAN_RE.search(line) and not SQL_SCAN_HINT_RE.search(line):
            if ".Err()" not in window_text(lines, idx, 0, 31):
                emit("scanner_err_unchecked", ln)

        if server_file and SERVER_STREAM_RE.search(line):
            if not _has_nearby_alert(window_text(lines, idx, 5, 36), alert_re):
                emit("server_stream_without_redalert", ln)

        if WS_ERROR_RE.search(line) and not _has_nearby_server_log(window_text(lines, idx, 0, 11), alert_re):
            emit("websocket_error_unlogged", ln)

        # 5. background
        if (is_go and GO_CRON_RE.search(line)) or (is_js and server_file and NODE_INTERVAL_RE.search(line)):
            if not _has_nearby_alert(window_text(lines, idx, 0, 31), alert_re):
                emit("cron_job_without_redalert", ln)

        if is_go and GO_GOROUTINE_RE.search(line):
            go_win = window_text(lines, idx, 0, 26)
            if "recover()" not in go_win and not _has_nearby_server_log(go_win, alert_re):
                emit("goroutine_unobserved", ln)

        if HTTP_202_RE.search(line) and not _has_nearby_alert(window_text(lines, idx, 15, 21), alert_re):
            emit("async_202_worker_observability", ln)

        if is_js and JS_SPAWN_RE.search(line):
            spawn_win = window_text(lines, idx, 0, 26)
            if not (JS_ERROR_EVENT_RE.search(spawn_win) and JS_EXIT_EVENT_RE.search(spawn_win)):
                emit("child_process_unchecked_exit", ln)

        if is_js:
            exec_match = JS_EXEC_FILE_RE.search(line)
            if exec_match and not AWAIT_OR_RETURN_RE.search(line[: exec_match.start()]):
                call_text = extract_call_expr(lines, idx, exec_match.start(), limit=12)
                spawn_win = window_text(lines, idx, 0, 26)
                if not JS_CALLBACK_RE.search(call_text) and not (
                    JS_ERROR_EVENT_RE.search(spawn_win) and JS_EXIT_EVENT_RE.search(spawn_win)
                ):
                    emit("child_process_unchecked_exit", ln)

        if is_go and (GO_EXEC_START_RE.search(line) or GO_CMD_START_RE.search(line)):
            if ".Wait()" not in window_text(lines, idx, 0, 26):
                emit(
                    "child_process_unchecked_exit",
                    ln,
                    confidence="heuristic",
                    severity="medium",
                    summary="Go command Start() has no Wait() error handling nearby.",
                    verify="Wait on the process in its owning goroutine and report non-zero exits.",
                )

        # 6. auth
        if is_js and "catch" in line:
            auth_win = window_text(lines, idx, 0, 13)
            if AUTH_401_RE.search(auth_win) and not _has_nearby_server_log(auth_win, alert_re):
                emit("auth_catch_hides_outage_as_401", ln)

        if auth_file and AUTH_REDIRECT_RE.search(line):
            if ERR_BRANCH_RE.search(window_text(lines, idx, 6, 2)) and not _has_nearby_alert(
                window_text(lines, idx, 6, 7), alert_re
            ):
                emit("oauth_redirect_error_unlogged", ln)

        if AUTH_MAIL_RE.search(line):
            if ERR_BRANCH_RE.search(window_text(lines, idx, 1, 6)) and not _has_nearby_alert(
                window_text(lines, idx, 4, 11), alert_re
            ):
                emit("auth_mail_delivery_unalerted", ln)

        # 7. warnings_security_deprecations
        log_match = LOG_CALL_RE.search(line)
        if log_match and not is_helper and has_sensitive_log_arg(log_match.group(1)):
            emit("log_sensitive_field_risk", ln)

        if TLS_BYPASS_RE.search(line) or DYNAMIC_EVAL_RE.search(QUOTED_STR_RE.sub(" ", line)):
            emit("tls_or_eval_security_risk", ln)

        is_warn_event = bool(warn_helper_re and warn_helper_re.search(line)) or (
            bool(LEVEL_WARN_OBJ_RE.search(line)) and _has_nearby_alert(window_text(lines, idx, 4, 2), alert_re)
        )
        if is_warn_event and EXPECTED_STATUS_RE.search(window_text(lines, idx, 4, 5)):
            emit("noisy_warn_on_expected_or_loop", ln)

        if DEPRECATED_API_RE.search(line):
            emit("deprecated_api_usage", ln)

        # 8. suppression
        if is_js and suffix not in UI_EXTENSIONS and is_empty_js_catch(lines, idx):
            emit("empty_catch_block", ln)

        if is_py and (
            PY_EXCEPT_PASS_INLINE_RE.match(line)
            or PY_SUPPRESS_EXC_RE.search(line)
            or (PY_EXCEPT_RE.match(line) and idx + 1 < len(lines) and lines[idx + 1].strip() == "pass")
        ):
            emit(
                "empty_catch_block",
                ln,
                summary="Python exception handler passes silently or suppresses broad exceptions.",
                verify="Narrow the exception type or record the failure if the operation matters.",
            )

        if is_js and not ui_fetch_matched and DOT_CATCH_NOOP_RE.search(line):
            emit("promise_catch_swallowed", ln)

        if is_go and not is_helper and GO_IGNORED_IO_RE.search(line):
            emit("ignored_fallible_return", ln)


def _compile_helper_regexes(helpers: set[str], level_helpers: set[str]) -> tuple[
    re.Pattern[str],
    re.Pattern[str] | None,
    re.Pattern[str] | None,
    re.Pattern[str] | None,
]:
    """Build per-repository compiled regexes for native marker and discovered helpers.

    Args:
        helpers (set[str]): Discovered helper function names.
        level_helpers (set[str]): Subset of helpers accepting level as their first parameter.

    Returns:
        (re.Pattern[str]): Regex matching native markers or helper names.
        (re.Pattern[str] | None): Regex matching helper call sites, if any.
        (re.Pattern[str] | None): Regex matching level-first helper calls, if any.
        (re.Pattern[str] | None): Regex matching warn-level helper calls, if any.
    """
    if not helpers:
        return NATIVE_MARKER_RE, None, None, None
    helper_alt = "|".join(re.escape(name) for name in sorted(helpers, key=lambda s: (-len(s), s)))
    alert_re = re.compile(rf"(?:{NATIVE_MARKER_RE.pattern}|\b(?:{helper_alt})\b)")
    helper_call_re = re.compile(rf"\b(?:{helper_alt})\s*\(")
    if not level_helpers:
        return alert_re, helper_call_re, None, None
    level_alt = "|".join(re.escape(name) for name in sorted(level_helpers, key=lambda s: (-len(s), s)))
    return (
        alert_re,
        helper_call_re,
        re.compile(rf"\b(?:{level_alt})\s*\("),
        re.compile(rf"""\b(?:{level_alt})\s*\(\s*["']warn["']"""),
    )


def scan_repo(label: str, root: Path) -> dict[str, Any]:
    """Scan one repository directory and return structured safe findings.

    Args:
        label (str): Display label for the repository.
        root (Path): Directory path to scan read-only.

    Returns:
        (dict[str, Any]): Per-repository report without absolute paths or raw code lines.
    """
    files, skipped, first_next_config = iter_source_files(root)
    has_next_config = bool(first_next_config)
    loaded: list[tuple[Path, str, str, str]] = []
    for path in files:
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            skipped["unreadable"] += 1
            continue
        loaded.append((path, path.relative_to(root).as_posix(), path.suffix.lower(), text))

    helpers, level_helpers = discover_alert_helpers(loaded)
    alert_re, helper_call_re, level_helper_call_re, warn_helper_re = _compile_helper_regexes(helpers, level_helpers)

    findings: list[dict[str, Any]] = []
    last_seen: dict[tuple[str, str], int] = {}
    has_pb_main = False
    has_go_redalert = False
    has_next_api = False
    has_next_instrumentation = False
    ui_file_count = 0
    has_error_boundary = False
    first_pb_main_file = ""
    first_next_api_file = ""
    first_ui_file = ""

    for path, rel, suffix, text in loaded:
        rel_lower = rel.lower()
        name_lower = path.name.lower()

        if suffix == ".go":
            if GO_PACKAGE_MAIN_RE.search(text) and GO_PB_SERVER_RE.search(text):
                has_pb_main = True
                if not first_pb_main_file:
                    first_pb_main_file = rel
            if NATIVE_MARKER_RE.search(text):
                has_go_redalert = True

        if (name_lower in {"route.ts", "route.js"} and ("/api/" in f"/{rel_lower}" or "/app/" in f"/{rel_lower}")) or (
            "/pages/api/" in f"/{rel_lower}" and suffix in {".ts", ".js"}
        ):
            has_next_api = True
            if not first_next_api_file:
                first_next_api_file = rel

        if name_lower in INSTRUMENTATION_NAMES and NEXT_ON_REQUEST_ERR_RE.search(text) and alert_re.search(text):
            has_next_instrumentation = True

        if name_lower in ERROR_BOUNDARY_FILENAMES or (suffix in JS_EXTENSIONS and ERROR_BOUNDARY_RE.search(text)):
            has_error_boundary = True

        if suffix in UI_EXTENSIONS:
            ui_file_count += 1
            if not first_ui_file:
                first_ui_file = rel

        scan_file(
            rel,
            suffix,
            text,
            findings,
            last_seen,
            alert_re=alert_re,
            helper_call_re=helper_call_re,
            level_helper_call_re=level_helper_call_re,
            warn_helper_re=warn_helper_re,
        )

    if has_pb_main and not has_go_redalert:
        add_finding(findings, last_seen, first_pb_main_file, 1, "missing_go_redalert_middleware")

    if (has_next_api or has_next_config) and not has_next_instrumentation:
        add_finding(findings, last_seen, first_next_api_file or first_next_config, 1, "missing_next_instrumentation")

    if ui_file_count >= 5 and not has_error_boundary:
        add_finding(findings, last_seen, first_ui_file, 1, "web_missing_error_boundary")

    findings.sort(
        key=lambda f: (
            SEVERITY_RANK[f["severity"]],
            CONFIDENCE_RANK[f["confidence"]],
            f["category"],
            f["file"],
            f["line"],
        )
    )

    return {
        "repo": label,
        "files_scanned": len(files),
        "files_skipped": dict(sorted(skipped.items())),
        "instrumentation": {
            "go_pb_server": has_pb_main,
            "go_redalert": has_go_redalert,
            "next_api_routes": has_next_api,
            "next_config": has_next_config,
            "next_instrumentation": has_next_instrumentation,
            "ui_error_boundary": has_error_boundary,
        },
        "counts": summarize_findings(findings),
        "findings": findings,
    }


def summarize_findings(findings: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute aggregate counts for a list of findings.

    Args:
        findings (list[dict[str, Any]]): Finding dictionaries.

    Returns:
        (dict[str, Any]): Total, confidence, severity, and category counts.
    """
    by_confidence = Counter(f["confidence"] for f in findings)
    by_severity = Counter(f["severity"] for f in findings)
    by_category = Counter(f["category"] for f in findings)
    return {
        "total": len(findings),
        "by_confidence": {k: by_confidence.get(k, 0) for k in ("evidence", "heuristic")},
        "by_severity": {k: by_severity.get(k, 0) for k in ("high", "medium", "low")},
        "by_category": {k: by_category.get(k, 0) for k in CATEGORIES},
    }


def parse_target(spec: str) -> tuple[str, Path]:
    """Parse a target specification of path or alias=path.

    Args:
        spec (str): Raw positional argument.

    Returns:
        (str): Display label for the repository.
        (Path): Existing directory path.
    """
    if "=" in spec:
        alias, raw = spec.split("=", 1)
        candidate = Path(raw)
        if alias and candidate.exists():
            if not candidate.is_dir():
                raise SystemExit(f"Target is not a directory: {raw}")
            return alias, candidate
    path = Path(spec)
    if not path.exists() or not path.is_dir():
        raise SystemExit(f"Target directory not found: {spec}")
    return path.resolve().name, path


def filter_and_build_report(
    repos: list[dict[str, Any]],
    categories: set[str] | None,
    confidence: str | None,
    max_findings: int | None,
) -> dict[str, Any]:
    """Filter repo findings and assemble the top-level JSON report.

    Args:
        repos (list[dict[str, Any]]): Raw scanned repository reports.
        categories (set[str] | None): Optional category allowlist.
        confidence (str | None): Optional confidence filter.
        max_findings (int | None): Optional per-repo finding cap.

    Returns:
        (dict[str, Any]): Aggregate safe JSON report.
    """
    filtered_repos: list[dict[str, Any]] = []
    all_findings: list[dict[str, Any]] = []
    total_skipped: Counter[str] = Counter()
    total_files = 0

    for repo in repos:
        items = repo["findings"]
        if categories:
            items = [f for f in items if f["category"] in categories]
        if confidence:
            items = [f for f in items if f["confidence"] == confidence]
        if max_findings is not None:
            items = items[: max(0, max_findings)]
        all_findings.extend(items)
        total_files += repo["files_scanned"]
        total_skipped.update(repo["files_skipped"])
        filtered_repos.append(
            {
                "repo": repo["repo"],
                "files_scanned": repo["files_scanned"],
                "files_skipped": repo["files_skipped"],
                "instrumentation": repo["instrumentation"],
                "counts": summarize_findings(items),
                "findings": items,
            }
        )

    counts = summarize_findings(all_findings)
    return {
        "schema_version": SCHEMA_VERSION,
        "summary": {
            "repos_scanned": len(filtered_repos),
            "files_scanned": total_files,
            "files_skipped": dict(sorted(total_skipped.items())),
            "findings_total": counts["total"],
            "by_confidence": counts["by_confidence"],
            "by_severity": counts["by_severity"],
            "by_category": counts["by_category"],
        },
        "repos": filtered_repos,
    }


def format_text_report(report: dict[str, Any], max_per_repo: int) -> str:
    """Render the audit report as compact actionable plain text.

    Args:
        report (dict[str, Any]): Aggregate report dictionary.
        max_per_repo (int): Maximum findings printed per repository.

    Returns:
        (str): Multi-line text summary without raw source lines.
    """
    s = report["summary"]
    lines = [
        f"OpenShip failure logging audit: repos={s['repos_scanned']} files={s['files_scanned']} "
        f"findings={s['findings_total']} evidence={s['by_confidence']['evidence']} "
        f"heuristic={s['by_confidence']['heuristic']} high={s['by_severity']['high']}"
    ]
    for repo in report["repos"]:
        c = repo["counts"]
        lines.append(
            f"\n{repo['repo']}: files={repo['files_scanned']} findings={c['total']} "
            f"(evidence={c['by_confidence']['evidence']} heuristic={c['by_confidence']['heuristic']} "
            f"high={c['by_severity']['high']})"
        )
        shown = repo["findings"][:max_per_repo]
        for item in shown:
            lines.append(
                f"  [{item['severity'].upper()}/{item['confidence']}] "
                f"{item['category']} {item['rule']} {item['location']} - {item['summary']}"
            )
            lines.append(f"    verify: {item['verify']}")
        remaining = len(repo["findings"]) - len(shown)
        if remaining > 0:
            lines.append(f"  ... {remaining} more findings omitted (use --json or --max-findings)")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    """Run the read-only native OpenShip failure logging audit CLI.

    Args:
        argv (list[str] | None, optional): Argument list override for tests.

    Returns:
        (int): Process exit code.
    """
    parser = argparse.ArgumentParser(description="Read-only static audit for OpenShip application.failure logging gaps.")
    parser.add_argument("targets", nargs="*", default=["."], help="Repo directories or alias=path pairs.")
    parser.add_argument("--json", action="store_true", help="Emit JSON report.")
    parser.add_argument("--output", "-o", type=Path, help="Write report to a file path.")
    parser.add_argument("--category", action="append", choices=CATEGORIES, help="Filter by category.")
    parser.add_argument("--confidence", choices=("evidence", "heuristic"), help="Filter by confidence.")
    parser.add_argument("--max-findings", type=int, help="Cap emitted findings per repository.")
    args = parser.parse_args(argv)

    targets = [parse_target(spec) for spec in args.targets]
    repos = [scan_repo(label, root) for label, root in targets]
    categories = set(args.category) if args.category else None
    report = filter_and_build_report(repos, categories, args.confidence, args.max_findings)

    if args.json:
        rendered = json.dumps(report, indent=2) + "\n"
    else:
        limit = args.max_findings if args.max_findings is not None else DEFAULT_TEXT_MAX_FINDINGS
        rendered = format_text_report(report, max(0, limit))

    if args.output is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
    else:
        sys.stdout.write(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
