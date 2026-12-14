#!/usr/bin/env node
// Static auditor for AI-slop UI patterns listed in RULES. Zero dependencies, Node 18.3+.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs as parseCliArgs } from "node:util";

export const RULES = [
  "rounded-accent-border",
  "left-accent-bar",
  "pulsing-kicker-badge",
  "gradient-text",
  "ambient-gradient-blob",
  "heavy-glass-panel",
  "neon-glow-shadow",
  "emoji-as-ui-icon",
  "hover-scale-card",
  "transition-all",
  "header-legal-link",
  "decorative-brand-pill",
  "text-only-feature-grid",
  "crowded-row-actions",
  "tight-label-box",
  "unaligned-inline-icon",
  "detached-account-logout",
];

const RULE_SET = new Set(RULES);

const SKIP_DIRS = new Set([
  ".astro",
  ".build",
  ".git",
  ".next",
  ".nuxt",
  ".pytest_cache",
  ".ruff_cache",
  ".svelte-kit",
  ".turbo",
  ".venv",
  ".vercel",
  ".wrangler",
  "build",
  "Carthage",
  "coverage",
  "DerivedData",
  "dist",
  "dist-demo",
  "node_modules",
  "out",
  "pb_data",
  "playwright-report",
  "Pods",
  "target",
  "test-results",
  "vendor",
  "venv",
]);

const TEST_DIRS = new Set(["test", "tests", "__tests__", "fixtures"]);
const TEST_FILE_RE = /(?:\.(?:test|spec)\.[A-Za-z0-9]+|Tests\.swift)$/;
const CSS_EXTS = new Set([".css", ".scss", ".less"]);
const JS_EXTS = new Set([".js", ".mjs", ".ts", ".tsx", ".jsx"]);
const HTML_TEMPLATE_EXTS = new Set([".html", ".htm", ".vue", ".svelte"]);
const STYLE_TAG_EXTS = new Set([...HTML_TEMPLATE_EXTS, ".astro", ".svg"]);
const MARKUP_EXTS = new Set([...JS_EXTS, ...HTML_TEMPLATE_EXTS, ".astro"]);
const CODE_EXTS = new Set([...CSS_EXTS, ...MARKUP_EXTS, ".swift", ".svg"]);
const HTML_COMMENT_EXTS = new Set([...STYLE_TAG_EXTS, ".tsx", ".jsx"]);
const SLASH_COMMENT_EXTS = new Set([".scss", ".less", ".swift", ".astro", ...JS_EXTS]);
const EMBED_OPEN_RE = /<(script|style|textarea|title)\b([^>]*)>/yi;

const MAX_FILE_BYTES = 500_000;
const MAX_LINE_LEN = 2000;

const NEUTRAL_COLOR_TOKENS = new Set([
  "white",
  "black",
  "gray",
  "grey",
  "zinc",
  "slate",
  "neutral",
  "stone",
  "border",
  "border-subtle",
  "border-strong",
  "border-secondary",
  "border-tertiary",
  "separator",
  "divider",
  "line",
  "hairline",
  "muted",
  "subtle",
  "foreground",
  "fg",
  "ink",
  "text",
  "surface",
  "background",
  "bg",
  "current",
  "currentcolor",
  "transparent",
  "inherit",
  "none",
]);

const ACCENT_TOKEN_RE =
  /(?:primary|accent|brand|note|info|warn|warning|danger|error|destructive|success|emerald|green|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|red|coral|orange|amber|yellow|lime|aqua)/i;

// "primary" after a neutral role names a tier (--text-primary), not the brand color
const ACCENT_SEGMENT_RE = new RegExp(`^(?!primary$)${ACCENT_TOKEN_RE.source}$`, "i");
const NEUTRAL_ROLES = new Set(
  "border bg background fg text surface line hairline ink separator divider foreground muted subtle gray grey zinc slate neutral stone".split(" "),
);

const MEDIA_TAGS = new Set(["img", "picture", "video", "canvas"]);
const MEDIA_SELECTOR_RE = new RegExp(`(?:^|[\\s>+~(])(?:${[...MEDIA_TAGS].join("|")})(?![\\w-])`);

const DECORATIVE_EMOJI = "🚀✨⚡🔥💡🎯🤖🎨💎🌟⭐🎉🔮🧠";
const EMOJI_RE = new RegExp(`[${DECORATIVE_EMOJI}🛡🔒📊📈✅❌⚠📌⚙🛠📦]`, "u");
const NAV_EMOJI_RE = new RegExp(`^[${DECORATIVE_EMOJI}]\\uFE0F?\\s+\\p{L}`, "u");
const MIDDOT_KICKER_RE = /[A-Z0-9]{2,}\s*[·•]\s*[A-Z0-9]{2,}/;
const TACTICAL_KICKER_RE = /^(?:(?:0\d\s*(?:[—–-]\s+|\/{1,2}\s*))|\/\/\s*)[A-Z][A-Z0-9 ,:|/—–-]*$/;
const TW_TOKEN_RE = /^[A-Za-z0-9_.:/\-\[\]#%,()!]+$/;
const BARE_UTILITY_RE =
  /^(?:flex|grid|block|inline|hidden|contents|relative|absolute|fixed|sticky|static|border|rounded|shadow|transition|uppercase|lowercase|capitalize|truncate|italic|underline|group|peer|container|isolate|invisible|visible|outline|ring|blur|grow|shrink|antialiased)$/;
const TW_BORDER_WIDTH_RE = /^(0|1|2|4|8|\[(\d+(?:\.\d+)?)px\])$/;
const TW_BORDER_STYLES = new Set(["solid", "dashed", "dotted", "double", "none"]);
const CSS_LENGTH_RE = "(\\d+(?:\\.\\d+)?(?:px|rem|em))";
const CSS_INSET_SHADOW_RE = new RegExp(`^inset\\s+${CSS_LENGTH_RE}\\s+0(?:px)?\\s+${CSS_LENGTH_RE}?`, "i");
const CSS_OUTER_GLOW_RE = new RegExp(`^0(?:px)?\\s+0(?:px)?\\s+${CSS_LENGTH_RE}(?:\\s+(?:0|[\\d.]+(?:px|rem|em)))?\\s+(.+)$`, "i");
const CSS_BLUR_RE = new RegExp(`blur\\(\\s*${CSS_LENGTH_RE}\\s*\\)`, "i");
const STICKY_TAG_RE = /<(\/?)([A-Za-z][A-Za-z0-9._:-]*)(?=[\s/>])/y;
const TAG_SCAN_LIMIT = 8192;
const REGEX_PREFIX_KEYWORDS = new Set([
  "return",
  "case",
  "throw",
  "else",
  "typeof",
  "void",
  "delete",
  "in",
  "of",
  "instanceof",
  "new",
  "yield",
  "await",
]);
const STRUCTURAL_RULES = new Set([
  "header-legal-link",
  "decorative-brand-pill",
  "text-only-feature-grid",
  "crowded-row-actions",
  "tight-label-box",
  "unaligned-inline-icon",
  "detached-account-logout",
]);
const HTML_VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);
const JSX_TAG_PREFIX_KEYWORDS = new Set(["return", "case", "throw", "else", "yield", "await", "default"]);
const ICON_PKG_RE =
  /(?:lucide|heroicons|tabler|radix-ui\/react-icons|phosphor|react-icons|@iconify|hugeicons|feather|fontawesome|solar-icons|iconoir|remixicon|mingcute)/i;
const LEGAL_ROUTE_RE =
  /(?:^|[/#?])(?:privacy(?:-?policy)?|terms(?:-of-(?:service|use))?|tos|legal(?:-?notice)?|cookie(?:-?policy|s)?|kvkk|gizlilik|kullanim-?(?:kosullari|sartlari))(?:$|[/#?])/i;
const LEGAL_SETTINGS_ROUTE_RE = /^\/?(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:settings|account|profile|preferences|dashboard)\//i;
const LEGAL_EXPR_PROP_RE =
  /(?:^|[.\s([,])(?:[A-Za-z_$][\w$]*\.)*(?:privacy(?:_?policy)?|terms(?:_?of_?(?:service|use))?|tos|legal(?:_?notice)?|cookie_?policy|kvkk|gizlilik|kullanim_?kosullari)\b/i;
const LEGAL_EXPR_CONST_RE =
  /\b(?:PRIVACY(?:_POLICY)?|TERMS(?:_OF_(?:SERVICE|USE))?|LEGAL(?:_NOTICE)?|COOKIE_POLICY|KVKK|GIZLILIK|KULLANIM_KOSULLARI)\b/;
const LEGAL_SETTINGS_PROP_RE = /\b(?:settings|account|profile|preferences)[.:/](?:privacy|terms)\b/i;
const LEGAL_TEXT_RE =
  /(?:\b(?:privacy\s*(?:policy|notice|statement|&|and)|terms\s+(?:of\s+(?:service|use)|(?:&|and)\s*conditions)|legal\s*(?:notice|info|information|policy|terms|&|and\s*privacy)|cookie\s*(?:policy|notice)|gizlilik(?!\s+ayarlari)\b|kvkk\b|kullanim\s+(?:kosullari|sartlari)\b)|^(?:privacy|terms|terms of service|terms of use|legal|cookie policy|cookies|gizlilik|kvkk|kullanim kosullari)$)/i;
const LEGAL_I18N_KEY_RE =
  /(?:^|[.:/])(?:[a-z0-9_-]+[.:/])*(?:privacy(?:_?policy)?|terms(?:_?of_?(?:service|use))?|tos|legal(?:_?notice)?|cookie_?policy|kvkk|gizlilik|kullanim_?kosullari)(?:$|label|link|title|text|[.:/])/i;
const PILL_TAGS = new Set(["span", "div", "p", "badge", "chip", "pill", "tag"]);
const INLINE_CONTROL_TAGS = new Set(["button", "a", "label"]);
const INLINE_CONTROL_COMPONENTS = new Set(["Button", "Link", "NavLink"]);
const CARD_BLOCK_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "ul", "ol", "li", "table", "blockquote", "pre", "article", "section"]);
const KPI_LITERAL_RE =
  /^[+\-~≈<>]?[$€£₺¥]?\s*\d[\d.,\s]*[%kKmMbB]?(?:\s*(?:ms|s|m|h|d|wk|mo|yr|px|%|TL|USD|EUR|\/\s*\d+))?$/i;
const KPI_EXPR_RE =
  /(?:\b(?:count|total|metric|kpi|stats?|percent(?:age)?|rate|amount|revenue|score|avg|average|median|sum|ratio|delta|uptime|latency|formatNumber|NumberFormat)\b|\.(?:value|count|total|metric|num|number|percent|rate|amount|score)\b)/i;
const CHROME_TAGS = new Set(["header", "aside", "nav"]);
const NON_CHROME_BLOCK_TAGS = new Set(["article", "dialog", "table", "thead", "tbody", "tr", "td", "th"]);
const NON_CHROME_COMPONENT_RE = /(?:Modal|Dialog|AlertDialog|Card|Table)$/i;
const MENU_OR_POPOVER_BODY_TAG_RE =
  /^(?:MenuItems|MenuContent|MenuList|DropdownContent|DropdownPanel|PopoverContent|PopoverDialog|PopoverPanel|PopoverHeader|DropdownPopover|DropdownMenuContent|DropdownMenuLabel|MenuItem|DropdownItem|DropdownMenuItem)$/;
const MENU_OR_POPOVER_WRAPPER_RE = /^(?:Menu|DropdownMenu|Dropdown|Popover|[A-Z]\w*(?:DropdownMenu|Popover))$/;
const MENU_OR_POPOVER_COMPOUND_RE =
  /^(?:Menu|DropdownMenu|Dropdown|Popover)\.(?:Items|Content|List|Popover|Dialog|Panel|Header|Menu|Item|Label)$/;
const AVATAR_TRIGGER_TAG_RE = /^(?:Pressable|DialogTrigger|ModalTrigger)$/;
const AVATAR_TRIGGER_SUFFIX_RE =
  /(?:^|\.)(?:Button|IconButton|Link|NavLink|RouterLink|NuxtLink)$|^(?:Menu|Dropdown|DropdownMenu|Popover|Account|Profile|User)(?:\.|)(?:Trigger|Button)$/;
const INTERACTIVE_PROP_RE =
  /\b(?:href|to|onClick|onPress|onMouseDown|onPointerDown|aria-haspopup|aria-expanded)\s*=|\brole\s*=\s*["']?(?:button|link|menuitem|tab)["']?/i;
const LOGOUT_LABEL_RE =
  /\b(?:sign[\s_-]?out|log[\s_-]?out|logout|signout|cikis(?:\s+yap)?|oturumu\s+kapat)\b|^exit(?:\s+(?:app|account|session))?$/i;
const LOGOUT_EXPR_RE =
  /\b(?:sign[\s_-]?out|log[\s_-]?out|logout|signout|handleSignOut|handleLogout|onSignOut|onLogout)\b/i;
const LOGOUT_ICON_TAG_RE =
  /(?:LogOut|Logout|SignOut|ArrowRight(?:Start)?OnRectangle|ArrowLeft(?:Start)?OnRectangle|ExitToApp|ExitIcon|BoxArrowRight|LogoutBox)/i;
const LOGOUT_ICON_NAME_RE =
  /^(?:[\w-]+:)?(?:log[-_]?out|sign[-_]?out|logout|signout|exit[-_]to[-_]app|arrow[-_](?:right|left)(?:[-_]start)?[-_]on[-_]rectangle|box[-_]arrow[-_]right)$/i;

const RULE_REMEDIES = {
  "rounded-accent-border": {
    css: {
      suggestion: "Replace the curved single-side stripe with a uniform 1px subtly tinted border and quiet tinted surface.",
      example: "border: 1px solid color-mix(in srgb, var(--note) 26%, var(--border)); background: color-mix(in srgb, var(--note) 7%, var(--subtle)); border-radius: 10px;",
    },
    tw: {
      suggestion: "Replace the single-side thick border on a rounded box with a uniform 1px tinted border, quiet surface fill, and a leading icon or concise title.",
      example: '<div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-4">',
    },
    inline: {
      suggestion: "Use a uniform 1px border and subtle surface tint instead of mixing borderRadius with a thick left border.",
      example: 'style={{ borderRadius: 10, border: "1px solid rgba(59, 130, 246, 0.28)", background: "rgba(59, 130, 246, 0.06)" }}',
    },
  },
  "left-accent-bar": {
    css: {
      suggestion: "Remove the decorative left accent bar; separate the section with a 1px hairline border/divider or a quiet surface card.",
      example: "border: 1px solid var(--border); border-radius: 10px; background: var(--subtle);",
    },
    cssNeutral: {
      suggestion: "Needs human context: verify whether this 2px neutral left rule is structural or an unnecessary accent line; switch to a 1px hairline or top separator if decorative.",
      example: "border-left: 1px solid var(--separator);",
    },
    cssModifier: {
      suggestion: "Replace the left-border color override with a uniform tinted border and subtle status surface.",
      example: "border-color: color-mix(in srgb, var(--warn) 28%, var(--border)); background: color-mix(in srgb, var(--warn) 7%, var(--subtle));",
    },
    tw: {
      suggestion: "Remove the vertical left stripe; separate standalone notes with a hairline top rule or wrap callouts in a quiet 1px-bordered surface.",
      example: '<aside className="border-t border-zinc-800 pt-7">',
    },
    twNeutral: {
      suggestion: "Needs human context: verify whether this 2px neutral left rule marks a nested disclosure or reads as a callout bar; soften to a 1px hairline (`border-l border-separator/70`) or indentation alone if redundant.",
      example: '<div className="ml-9 border-l border-separator/70 py-1 pl-3">',
    },
    swift: {
      suggestion: "Remove the leading vertical bar overlay and differentiate rows with a subtle background fill, 1pt stroke, or an SF Symbol icon.",
      example: ".background(RoundedRectangle(cornerRadius: 10).fill(Color.secondary.opacity(0.08)))",
    },
    svg: {
      suggestion: "Needs human context: verify whether this thin left rectangle is an intentional chart bar or a decorative accent stripe; replace decorative card stripes with a uniform outer stroke.",
      example: '<rect x="0" y="0" width="320" height="80" rx="10" fill="none" stroke="currentColor" stroke-opacity="0.16" />',
    },
    email: {
      suggestion: "Replace the narrow colored email table cell with a subtle inset panel bordered uniformly at 1px.",
      example: '<td style="padding: 12px 16px; border: 1px solid #e5e7eb; border-radius: 8px; background: #f8fafc;">',
    },
  },
  "pulsing-kicker-badge": {
    dot: {
      suggestion: "Needs human context: remove `animate-ping`/`animate-pulse` blinking animation; use a steady indicator dot or a real level meter/timestamp if recording is active.",
      example: '<span className="size-1.5 rounded-full bg-current" aria-hidden="true" />',
    },
    kicker: {
      suggestion: "Needs human context: drop a kicker that repeats its heading. Keep numbers and labels that orient the user.",
      example: '<h2 className="text-2xl font-semibold tracking-tight">Concrete product outcome</h2>',
    },
  },
  "gradient-text": {
    suggestion: "Needs human context: use solid high-contrast foreground text on headlines and reserve accent color for interactive actions.",
    example: '<h1 className="text-4xl font-semibold tracking-tight text-foreground">',
  },
  "ambient-gradient-blob": {
    suggestion: "Needs human context: remove large decorative blurred background orbs and let spacing and clean surface contrast frame the layout.",
    example: '<section className="relative bg-background py-16">',
  },
  "heavy-glass-panel": {
    suggestion: "Needs human context: replace heavy static glassmorphism on content cards with an opaque or subtly elevated solid surface token.",
    example: '<div className="rounded-xl border border-border bg-surface p-5">',
  },
  "neon-glow-shadow": {
    suggestion: "Needs human context: tone down intense colored outer glow to a crisp 1px border and gentle neutral elevation.",
    example: '<div className="rounded-xl border border-primary/40 bg-surface shadow-sm">',
  },
  "emoji-as-ui-icon": {
    suggestion: "Needs human context: remove the decorative emoji or use a consistent icon if it clarifies the label.",
    example: '<button type="button" className="inline-flex items-center gap-2"><RocketIcon className="size-4" aria-hidden="true" /> Deploy</button>',
  },
  "hover-scale-card": {
    suggestion: "Needs human context: avoid scaling entire cards on hover; signal interactivity with a subtle border or surface transition.",
    example: '<a className="rounded-xl border border-border bg-surface transition-colors hover:border-border-strong">',
  },
  "transition-all": {
    css: {
      suggestion: "List explicit transition properties instead of `transition: all` to prevent accidental layout or shadow animations.",
      example: "transition: background-color 150ms ease, border-color 150ms ease, transform 150ms ease;",
    },
    tw: {
      suggestion: "Replace `transition-all` with `transition-colors`, `transition-opacity`, `transition-transform`, or explicit `transition-[...]`.",
      example: 'className="transition-colors duration-150 hover:bg-surface-secondary"',
    },
  },
  "header-legal-link": {
    suggestion: "Move Privacy, Terms, and Legal links out of `<header>` and into `<footer>`.",
    example: '<footer><nav aria-label="Legal"><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav></footer>',
  },
  "decorative-brand-pill": {
    eyebrow: {
      suggestion: "Needs human context: remove decorative rounded dot pills above headings, or render a plain orientation heading directly.",
      example: '<h1 className="text-4xl font-semibold tracking-tight text-foreground">Ship team schedules safely</h1>',
    },
    lockup: {
      suggestion: "Needs human context: remove decorative rounded pill badges beside the brand logo in `<header>`. Keep only interactive controls or state that changes the user's next action.",
      example: '<a href="/" className="inline-flex items-center gap-2 font-semibold"><BrandMark className="size-6" /><span>Product</span></a>',
    },
  },
  "text-only-feature-grid": {
    suggestion: "Needs human context: replace the multi-box text card grid with one compact interactive product surface, structured table, or live UI component instead of marketing copy.",
    example: '<section className="rounded-xl border border-border bg-surface"><div className="flex items-center justify-between border-b border-border px-4 py-3"><span className="font-medium">Dec 2026</span><span className="text-xs tabular-nums text-muted">Core 4/5</span></div><ScheduleTable rows={rows} /></section>',
  },
  "tight-label-box": {
    rail: {
      suggestion: "Give the labeled rail room to grow or hide its visible labels at the width that makes it icon-only. Keep accessible names.",
      example: '<nav className="w-max min-w-24">',
    },
    control: {
      suggestion: "Let the control size to its label and keep horizontal padding. Check the longest supported translation.",
      example: '<button className="w-auto px-3">',
    },
    truncateCol: {
      suggestion: "Bound the label to the control width so ellipsis can take effect.",
      example: '<span className="max-w-full truncate">',
    },
    truncateFlex: {
      suggestion: "Let the growing flex child shrink so its nested label can truncate.",
      example: '<div className="min-w-0 flex-1"><span className="block truncate">',
    },
  },
  "crowded-row-actions": {
    suggestion: "Keep status visible, keep More visible on every row and show at most two icons. See row actions in control-examples.md.",
    example: '<li><span>{task.title}</span><span>Overdue</span><RowMenu aria-label={`More actions for ${task.title}`} /></li>',
  },
  "unaligned-inline-icon": {
    suggestion: "Needs human context: add `items-center` (or `align-items: center`) to horizontal flex controls pairing an icon or logo with text.",
    example: '<button type="button" className="inline-flex items-center gap-2"><SearchIcon className="size-4" /> Search</button>',
  },
  "detached-account-logout": {
    logout: {
      suggestion: "Needs human context: move the detached icon-only logout button inside a clickable avatar menu trigger (`aria-haspopup=\"menu\"`) with user identity and a labeled Sign out item.",
      example: '<button type="button" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={toggle}><UserAvatar user={user} /></button>{open ? <div role="menu"><p>{user.name}</p><button type="button" role="menuitem" onClick={signOut}>Sign out</button></div> : null}',
    },
    avatar: {
      suggestion: "Needs human context: turn this chrome avatar into an interactive menu trigger (`<button aria-haspopup=\"menu\">` or `<Dropdown.Trigger>`) opening an account popover with profile info and Sign out.",
      example: '<button type="button" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={toggle}><UserAvatar user={user} /></button>{open ? <div role="menu"><p>{user.name}</p><button type="button" role="menuitem" onClick={signOut}>Sign out</button></div> : null}',
    },
  },
};

function buildLineStarts(text) {
  const starts = [0];
  let idx = 0;
  while ((idx = text.indexOf("\n", idx)) !== -1) starts.push(++idx);
  return starts;
}

function lineFromStarts(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  return Math.max(1, hi + 1);
}

function getLineText(src, starts, lineNum) {
  if (lineNum < 1 || lineNum > starts.length) return "";
  const start = starts[lineNum - 1];
  const end = lineNum < starts.length ? starts[lineNum] - 1 : src.length;
  return src.slice(start, end).replace(/\r$/, "");
}

function isMinifiedSource(src) {
  if (src.length <= MAX_LINE_LEN) return false;
  let start = 0;
  let longLines = 0;
  let longBytes = 0;
  let lines = 0;
  while (start < src.length) {
    const nl = src.indexOf("\n", start);
    const len = (nl === -1 ? src.length : nl) - start;
    lines++;
    if (len > MAX_LINE_LEN) {
      longLines++;
      longBytes += len;
    }
    if (nl === -1) break;
    start = nl + 1;
  }
  return src.length / Math.max(1, lines) > 350 || (longLines >= 3 && longBytes > src.length * 0.5);
}

function normalizeSnippet(raw) {
  const oneLine = raw.replace(/\s+/g, " ").trim();
  return oneLine.length > 140 ? `${oneLine.slice(0, 137)}...` : oneLine;
}

/** Skip past a single- or double-quoted literal starting at `start`. */
function skipQuoted(text, start, { stopOnNewline = false, requireCloseOnLine = false } = {}) {
  const q = text[start];
  let i = start + 1;
  while (i < text.length) {
    const c = text[i];
    if (c === "\\") {
      i += 2;
      continue;
    }
    if (c === q) return i + 1;
    if (c === "\n") {
      if (requireCloseOnLine) return start + 1;
      if (stopOnNewline) return i;
    }
    i++;
  }
  return requireCloseOnLine ? start + 1 : text.length;
}

function isRegexStart(text, slashIdx) {
  const next = text[slashIdx + 1];
  if (!next || next === "/" || next === "*" || next === "\n" || next === "\r") return false;
  let j = slashIdx - 1;
  while (j >= 0 && (text[j] === " " || text[j] === "\t")) j--;
  if (j < 0) return true;
  const prev = text[j];
  if (prev === ">" && text[j - 1] === "=") return true;
  if ("=([,:;!?{&|^~+-*%".includes(prev)) return true;
  if (/\w|\$/.test(prev)) {
    const m = /[A-Za-z_$][\w$]*$/.exec(text.slice(Math.max(0, j - 15), j + 1));
    return Boolean(m && REGEX_PREFIX_KEYWORDS.has(m[0]));
  }
  return false;
}

function skipRegexLiteral(text, start) {
  let i = start + 1;
  let inClass = false;
  while (i < text.length) {
    const c = text[i];
    if (c === "\\") {
      i += 2;
      continue;
    }
    if (c === "\n" || c === "\r") return start + 1;
    if (c === "[") inClass = true;
    else if (c === "]" && inClass) inClass = false;
    else if (c === "/" && !inClass) {
      i++;
      while (i < text.length && /[a-z]/i.test(text[i])) i++;
      return i;
    }
    i++;
  }
  return start + 1;
}

function scanTemplateLiteral(text, start, { limit = text.length, onStatic, onInterp } = {}) {
  let i = start + 1;
  let segStart = i;
  while (i < limit) {
    const c = text[i];
    if (c === "\\") {
      i += 2;
      continue;
    }
    if (c === "`") {
      if (onStatic && segStart < i) onStatic(segStart, i);
      return Math.min(limit, i + 1);
    }
    if (c === "$" && text[i + 1] === "{") {
      if (onStatic && segStart < i) onStatic(segStart, i);
      const end = findBalancedEnd(text, i + 1, "{", "}", limit - (i + 1));
      const stop = end === -1 ? limit : end + 1;
      if (onInterp) onInterp(i, stop);
      if (end === -1) return limit;
      i = stop;
      segStart = i;
      continue;
    }
    i++;
  }
  if (onStatic && segStart < limit) onStatic(segStart, limit);
  return limit;
}

function skipTemplateLiteral(text, start, limit = text.length) {
  return scanTemplateLiteral(text, start, { limit });
}

/** Find matching closing delimiter starting at `openIdx` (respecting strings/templates/regexes), or -1 if unclosed. */
function findBalancedEnd(text, openIdx, openCh, closeCh, maxLen = Infinity) {
  let depth = 0;
  const limit = Math.min(text.length, openIdx + maxLen);
  let i = openIdx;
  while (i < limit) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(text, i, { stopOnNewline: true });
      continue;
    }
    if (c === "`") {
      i = skipTemplateLiteral(text, i, limit);
      continue;
    }
    if (c === "/" && isRegexStart(text, i)) {
      i = skipRegexLiteral(text, i);
      continue;
    }
    if (c === openCh) depth++;
    else if (c === closeCh) {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

function replaceSliceKeepingNewlines(text, from, to, fill = " ") {
  return text.slice(from, to).replace(/[^\n]/g, fill);
}

/**
 * Mask comment text (preserving quotes and newlines) so commented-out code never triggers findings.
 */
export function maskSource(src, ext = ".tsx", navLinks = null) {
  const allowHtmlComment = HTML_COMMENT_EXTS.has(ext);
  const allowSlashComment = SLASH_COMMENT_EXTS.has(ext);
  const allowJsLiterals = JS_EXTS.has(ext) || ext === ".astro";
  const allowNestedBlock = ext === ".swift";
  const isHtmlTemplate = HTML_TEMPLATE_EXTS.has(ext);
  const htmlLike = isHtmlTemplate || ext === ".svg";
  const jsxLike = ext === ".tsx" || ext === ".jsx" || ext === ".astro";
  const scanLiteralText = allowJsLiterals && src.includes("//");

  if (!navLinks && !src.includes("/*") && !src.includes("<!--") && !scanLiteralText && (!src.includes("//") || (!allowSlashComment && !isHtmlTemplate))) {
    return src;
  }

  const edits = [];
  let i = 0;
  let inHtmlTag = false;
  const navGroups = [];
  const jsxTags = [];
  let literalTextStart = -1;
  let literalTextEnd = -1;
  while (i < src.length) {
    const c = src[i];
    if (htmlLike) {
      if (isHtmlTemplate && !inHtmlTag && c === "<") {
        EMBED_OPEN_RE.lastIndex = i;
        const em = EMBED_OPEN_RE.exec(src);
        if (em) {
          const tag = em[1].toLowerCase();
          const bodyStart = i + em[0].length;
          const closeRe = new RegExp(`</${tag}\\s*>`, "gi");
          closeRe.lastIndex = bodyStart;
          const cm = closeRe.exec(src);
          const bodyEnd = cm ? cm.index : src.length;
          if (tag === "script" || tag === "style") {
            const subExt = tag === "script" ? ".ts" : /\blang\s*=\s*["']?(?:scss|sass|less)\b/i.test(em[2]) ? ".scss" : ".css";
            const inner = src.slice(bodyStart, bodyEnd);
            const maskedInner = maskSource(inner, subExt);
            if (maskedInner !== inner) edits.push([bodyStart, bodyEnd, maskedInner]);
          }
          i = cm ? cm.index + cm[0].length : src.length;
          continue;
        }
      }
      if (c === "<" && !src.startsWith("<!--", i) && /[A-Za-z/]/.test(src[i + 1] ?? "")) {
        inHtmlTag = true;
      } else if (c === ">" && inHtmlTag) {
        inHtmlTag = false;
      }
    }
    if (c === "<" && (navLinks || scanLiteralText)) {
      STICKY_TAG_RE.lastIndex = i;
      const tag = STICKY_TAG_RE.exec(src);
      const end = tag ? findTagEnd(src, i + tag[0].length) : -1;
      if (end !== -1) {
        const closing = tag[1] === "/";
        const name = tag[2].toLowerCase();
        const selfClosing = src[end - 1] === "/";
        if (navLinks) {
          if (name === "nav" && closing) {
            for (const link of navGroups.pop() ?? []) navLinks.add(link);
          }
          if (name === "nav" && !closing && !selfClosing) navGroups.push([]);
          if (name === "a" && !closing) navGroups.at(-1)?.push(i);
        }
        if (scanLiteralText) {
          if (closing && jsxTags.at(-1) === name) jsxTags.pop();
          if (!closing && !selfClosing) jsxTags.push(name);
          const text = /^([^<>{}]*\/\/[^<>{}]*)<(\/?)([\w.:-]+)(?=[\s/>])/.exec(src.slice(end + 1, end + 501));
          if (jsxTags.length && text && (!text[2] || jsxTags.at(-1) === text[3].toLowerCase())) {
            literalTextStart = end + 1;
            literalTextEnd = literalTextStart + text[1].length;
          }
        }
      }
    }
    if (c === '"' || c === "'") {
      if (htmlLike && !inHtmlTag) {
        i++;
        continue;
      }
      if (c === "'" && (jsxLike || htmlLike) && i > 0 && /[A-Za-z0-9]/.test(src[i - 1])) {
        i++;
        continue;
      }
      i = skipQuoted(src, i, { stopOnNewline: true, requireCloseOnLine: jsxLike });
      continue;
    }
    if (allowJsLiterals && c === "`") {
      i = skipTemplateLiteral(src, i);
      continue;
    }
    if (allowJsLiterals && c === "/" && isRegexStart(src, i)) {
      i = skipRegexLiteral(src, i);
      continue;
    }
    if (allowHtmlComment && src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i + 4);
      const stop = end === -1 ? src.length : end + 3;
      edits.push([i, stop, replaceSliceKeepingNewlines(src, i, stop)]);
      i = stop;
      continue;
    }
    if (src.startsWith("/*", i)) {
      let depth = 1;
      let j = i + 2;
      while (j < src.length && depth > 0) {
        if (allowNestedBlock && src.startsWith("/*", j)) {
          depth++;
          j += 2;
        } else if (src.startsWith("*/", j)) {
          depth--;
          j += 2;
        } else j++;
      }
      edits.push([i, j, replaceSliceKeepingNewlines(src, i, j)]);
      i = j;
      continue;
    }
    if (allowSlashComment && src.startsWith("//", i)) {
      if (i >= literalTextStart && i < literalTextEnd) {
        i += 2;
        continue;
      }
      if (src[i - 1] === ":" && /(?:^|[\s(=,])(?:https?|wss?|ftp|file):$/i.test(src.slice(Math.max(0, i - 10), i))) {
        i += 2;
        continue;
      }
      const end = src.indexOf("\n", i + 2);
      const stop = end === -1 ? src.length : end;
      edits.push([i, stop, replaceSliceKeepingNewlines(src, i, stop)]);
      i = stop;
      continue;
    }
    i++;
  }

  if (edits.length === 0) return src;
  const chunks = [];
  let cursor = 0;
  for (const [from, to, text] of edits) {
    if (from > cursor) chunks.push(src.slice(cursor, from));
    chunks.push(text);
    cursor = to;
  }
  if (cursor < src.length) chunks.push(src.slice(cursor));
  return chunks.join("");
}

function isIgnoredByComment(src, starts, lineNum, rule) {
  for (const line of [lineNum, lineNum - 1]) {
    if (line < 1 || line > starts.length) continue;
    const text = getLineText(src, starts, line);
    const m = /\bui-slop-ignore\b(?:\s*:)?(?:[ \t]+([a-z0-9-,\s]+))?/i.exec(text);
    if (!m) continue;
    if (!/(?:\/\/|\/\*|<!--)/.test(text.slice(0, m.index))) continue;
    const list = m[1]?.trim();
    if (!list) return true;
    if (list.toLowerCase().split(/[,\s]+/).includes(rule)) return true;
  }
  return false;
}

function parseLengthPx(raw) {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (s === "0" || s === "none") return 0;
  if (s === "thin") return 1;
  if (s === "medium") return 3;
  if (s === "thick") return 5;
  const m = /^(-?\d*\.?\d+)(px|rem|em|pt)$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  if (m[2] === "rem" || m[2] === "em") return n * 16;
  if (m[2] === "pt") return n * 1.333;
  return n;
}

function parseColorChannelSpread(hex) {
  let r, g, b;
  if (hex.length === 3 || hex.length === 4) {
    r = parseInt(hex[0] + hex[0], 16);
    g = parseInt(hex[1] + hex[1], 16);
    b = parseInt(hex[2] + hex[2], 16);
  } else if (hex.length === 6 || hex.length === 8) {
    r = parseInt(hex.slice(0, 2), 16);
    g = parseInt(hex.slice(2, 4), 16);
    b = parseInt(hex.slice(4, 6), 16);
  } else {
    return null;
  }
  return Math.max(r, g, b) - Math.min(r, g, b);
}

function isNeutralCssColor(raw) {
  if (!raw) return true;
  const s = raw.trim().toLowerCase();
  if (!s || NEUTRAL_COLOR_TOKENS.has(s)) return true;
  // A neutral role token stays neutral unless a later dash segment names an accent, so --border-accent and
  // --color-bg-brand are accents while --color-bg-hovered and the --text-primary tier are not
  const roleVar = /^var\(\s*--(?:color-)?([\w-]+)/.exec(s);
  const [role, ...segments] = roleVar ? roleVar[1].split("-") : [];
  if (NEUTRAL_ROLES.has(role)) return !segments.some((seg) => ACCENT_SEGMENT_RE.test(seg));
  const wrappedVar = /^(?:hsla?|rgba?|oklch|oklab)\(\s*(var\([^)]*\))/.exec(s);
  if (wrappedVar) return isNeutralCssColor(wrappedVar[1]);
  const hsl = /^hsla?\(\s*[\d.]+(?:deg)?[,\s]+([\d.]+)%[,\s]+([\d.]+)%/.exec(s);
  if (hsl) return (1 - Math.abs((2 * hsl[2]) / 100 - 1)) * (hsl[1] / 100) * 255 <= 18;
  const oklch = /^oklch\(\s*[\d.]+%?\s+([\d.]+)/.exec(s);
  if (oklch) return parseFloat(oklch[1]) <= 0.015;
  if (s.startsWith("#")) {
    const spread = parseColorChannelSpread(s.slice(1));
    return spread !== null && spread <= 18;
  }
  const rgb = /^rgba?\(\s*(\d{1,3})[,\s]+(\d{1,3})[,\s]+(\d{1,3})/.exec(s);
  if (rgb) {
    return Math.max(+rgb[1], +rgb[2], +rgb[3]) - Math.min(+rgb[1], +rgb[2], +rgb[3]) <= 18;
  }
  const cm = /color-mix\((.*)\)/.exec(s);
  return cm ? splitTopLevel(cm[1], /,/).slice(1).every((arg) => isNeutralCssColor(arg.replace(/^[\d.]+%\s+|\s+[\d.]+%$/g, ""))) : false;
}

function splitTopLevel(val, sepRe) {
  const parts = [];
  let cur = "";
  let depth = 0;
  for (let i = 0; i < val.length; i++) {
    const c = val[i];
    if (c === "(") depth++;
    else if (c === ")" && depth > 0) depth--;
    if (depth === 0 && sepRe.test(c)) {
      const token = cur.trim();
      if (token) parts.push(token);
      cur = "";
    } else cur += c;
  }
  const tail = cur.trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseBorderDecl(val) {
  const s = val.trim();
  if (/^(?:none|hidden|0(?:px|rem|em)?)$/i.test(s)) return { widthPx: 0, color: "" };
  let widthPx = null;
  let style = "";
  const colorParts = [];
  for (const part of splitTopLevel(s, /\s/)) {
    const low = part.toLowerCase();
    if (/^(?:solid|dashed|dotted|double|groove|ridge|inset|outset|none|hidden)$/.test(low)) {
      style = low;
      continue;
    }
    const px = parseLengthPx(part);
    if (px !== null && widthPx === null) {
      widthPx = px;
      continue;
    }
    colorParts.push(part);
  }
  if (style === "none" || style === "hidden") return { widthPx: 0, color: "" };
  const color = colorParts.join(" ").trim();
  if (color.toLowerCase() === "transparent") return { widthPx: 0, color: "transparent" };
  return { widthPx: widthPx ?? 1, color };
}

function extractEdgeBorder(last, phys, logical) {
  const pick = (prop) => {
    const a = last(prop);
    const b = last(prop.replace(phys, logical));
    if (!a) return b;
    if (!b) return a;
    return a.order >= b.order ? a : b;
  };
  const decl = pick(phys);
  const wDecl = pick(`${phys}-width`);
  const cDecl = pick(`${phys}-color`);
  const parsed = decl ? parseBorderDecl(decl.value) : null;
  let widthPx = parsed?.widthPx ?? 0;
  let color = parsed?.color || "";
  if (cDecl && (!decl || cDecl.order >= decl.order)) {
    color = cDecl.value;
    if (color.trim().toLowerCase() === "transparent") widthPx = 0;
  }
  if (wDecl && (!decl || wDecl.order >= decl.order)) {
    const px = parseLengthPx(wDecl.value);
    if (px !== null) widthPx = px;
  }
  let offset = decl?.offset ?? 0;
  let maxOrder = decl ? decl.order : -1;
  if (wDecl && wDecl.order > maxOrder) {
    maxOrder = wDecl.order;
    offset = wDecl.offset;
  }
  if (cDecl && cDecl.order > maxOrder) {
    offset = cDecl.offset;
  }
  return { decl, wDecl, cDecl, widthPx, color, offset };
}

function hasNonZeroRadius(decls, leftOnly) {
  const cornerRe = leftOnly
    ? /^border-(?:top-left|bottom-left|start-start|end-start)-radius$/
    : /^border-(?:top|bottom|start|end)-(?:left|right|start|end)-radius$/;
  let hasShorthand = false;
  const corners = new Map();
  for (const d of decls) {
    if (d.prop === "border-radius") {
      const horiz = d.value.split("/")[0].trim();
      if (!horiz || horiz === "0" || horiz === "0px" || horiz === "none") {
        hasShorthand = false;
        corners.clear();
        continue;
      }
      const vals = horiz.split(/\s+/).map(parseLengthPx);
      if (vals.some((v) => v === null)) hasShorthand = true;
      else {
        const check = !leftOnly ? vals : vals.length >= 4 ? [vals[0], vals[3]] : vals.slice(0, 2);
        hasShorthand = check.some((v) => v > 0);
      }
    } else if (cornerRe.test(d.prop)) {
      const px = parseLengthPx(d.value.split(/\s+/)[0]);
      corners.set(d.prop, px === null || px > 0);
    }
  }
  for (const active of corners.values()) {
    if (active) return true;
  }
  return hasShorthand;
}

/** Parse CSS declarations from a block's direct text (ignoring nested `{...}`). */
function parseDeclarations(text, baseOffset) {
  const decls = [];
  let i = 0;
  let start = 0;
  let depth = 0;
  const flush = (end) => {
    const chunk = text.slice(start, end);
    const colon = chunk.indexOf(":");
    if (colon <= 0) return;
    const prop = chunk.slice(0, colon).trim().toLowerCase();
    const value = chunk.slice(colon + 1).replace(/\s*!important\s*$/i, "").trim();
    if (/^[a-z-]+$/.test(prop) && value) {
      decls.push({ prop, value, offset: baseOffset + start + Math.max(0, chunk.search(/\S/)) });
    }
  };
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(text, i, { stopOnNewline: true });
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      if (depth > 0) depth--;
      start = i + 1;
    } else if (depth === 0 && c === ";") {
      flush(i);
      start = i + 1;
    }
    i++;
  }
  if (start < text.length) flush(text.length);
  return decls;
}

function resolveCssSelector(parentSel, childSel) {
  if (!parentSel) return childSel;
  if (childSel.includes("&")) return childSel.replace(/&/g, parentSel);
  return `${parentSel} ${childSel}`;
}

/** Extract leaf/direct CSS rule blocks `{ selector, decls }` using balanced braces. */
function parseCssBlocks(cssText, baseOffset, { includeTopLevel = false } = {}) {
  const blocks = [];
  const stack = [];
  const topDecls = [];
  const topMediaBlocks = [];
  let topLastPos = 0;
  let headerStart = 0;

  const flushSpan = (target, from, to) => {
    const span = cssText.slice(from, to);
    if (span.includes(":")) target.push(...parseDeclarations(span, baseOffset + from));
  };

  let i = 0;
  while (i < cssText.length) {
    const c = cssText[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(cssText, i, { stopOnNewline: true });
      continue;
    }
    if (c === ";") {
      headerStart = i + 1;
    } else if (c === "{") {
      const parent = stack[stack.length - 1];
      if (parent) flushSpan(parent.directDecls, parent.lastPos, i);
      else if (includeTopLevel) flushSpan(topDecls, topLastPos, i);
      const rawSelector = cssText.slice(headerStart, i).trim();
      const parentSel = parent?.effectiveSelector ?? (includeTopLevel ? ":scope" : "");
      const isAt = rawSelector.startsWith("@");
      const isTransparentAt = isAt && /^@(?:media|supports|layer|container|scope|starting-style)\b/i.test(rawSelector);
      const effectiveSelector = isAt ? (isTransparentAt ? parentSel : "") : resolveCssSelector(parent?.effectiveSelector ?? "", rawSelector);
      stack.push({
        isTransparentAt,
        effectiveSelector,
        lastPos: i + 1,
        directDecls: [],
        pendingMediaBlocks: [],
      });
      headerStart = i + 1;
    } else if (c === "}" && stack.length > 0) {
      const frame = stack.pop();
      flushSpan(frame.directDecls, frame.lastPos, i);
      if (frame.effectiveSelector) {
        if (frame.isTransparentAt) {
          const parent = stack[stack.length - 1];
          const targetQueue = parent ? parent.pendingMediaBlocks : includeTopLevel ? topMediaBlocks : null;
          if (targetQueue) {
            if (frame.directDecls.length > 0) targetQueue.push({ selector: frame.effectiveSelector, decls: frame.directDecls });
            for (const sub of frame.pendingMediaBlocks) {
              targetQueue.push({ selector: sub.selector, decls: [...frame.directDecls, ...sub.decls] });
            }
          }
        } else {
          if (frame.directDecls.length > 0) blocks.push({ selector: frame.effectiveSelector, decls: frame.directDecls });
          for (const child of frame.pendingMediaBlocks) {
            blocks.push({ selector: child.selector, decls: [...frame.directDecls, ...child.decls] });
          }
        }
      }
      headerStart = i + 1;
      if (stack.length > 0) stack[stack.length - 1].lastPos = i + 1;
      else topLastPos = i + 1;
    }
    i++;
  }

  if (includeTopLevel) {
    flushSpan(topDecls, topLastPos, cssText.length);
    if (topDecls.length > 0) blocks.unshift({ selector: ":scope", decls: topDecls });
    for (const child of topMediaBlocks) {
      blocks.push({ selector: child.selector, decls: [...topDecls, ...child.decls] });
    }
  }

  return blocks;
}

function getCssSegments(masked, ext) {
  if (CSS_EXTS.has(ext)) return [{ text: masked, offset: 0, includeTopLevel: false }];
  const segments = [];
  if (STYLE_TAG_EXTS.has(ext)) {
    for (const m of masked.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      segments.push({ text: m[1], offset: m.index + m[0].indexOf(">") + 1, includeTopLevel: false });
    }
  }
  if (JS_EXTS.has(ext) && masked.includes("`")) {
    let i = 0;
    while (i < masked.length) {
      const c = masked[i];
      if (c === '"' || c === "'") {
        i = skipQuoted(masked, i, { stopOnNewline: true });
        continue;
      }
      if (c === "/" && isRegexStart(masked, i)) {
        i = skipRegexLiteral(masked, i);
        continue;
      }
      if (c === "`") {
        const chunks = [];
        const end = scanTemplateLiteral(masked, i, {
          onStatic: (s, e) => chunks.push(masked.slice(s, e)),
          onInterp: (s, e) => chunks.push(replaceSliceKeepingNewlines(masked, s, e, "_")),
        });
        if (chunks.length > 0) {
          const body = chunks.join("");
          if (body.includes(":")) {
            const prefix = masked.slice(Math.max(0, i - 64), i);
            const isTaggedCss = /(?:styled(?:\.[A-Za-z0-9_$]+|\([^)]*\))|css|createGlobalStyle|injectGlobal)\s*$/.test(prefix);
            if (isTaggedCss || body.includes("{")) {
              const cleaned = body.includes("/*") ? maskSource(body, ".css") : body;
              if (cleaned.includes(":") && (isTaggedCss || cleaned.includes("{"))) {
                segments.push({ text: cleaned, offset: i + 1, includeTopLevel: isTaggedCss });
              }
            }
          }
        }
        i = end;
        continue;
      }
      i++;
    }
  }
  return segments;
}

function parseBoxAlpha(colorText) {
  const s = colorText.toLowerCase();
  const hexAlpha = /#(?:[0-9a-f]{3}([0-9a-f])|[0-9a-f]{6}([0-9a-f]{2}))\b/.exec(s);
  if (hexAlpha) return parseInt(hexAlpha[1]?.repeat(2) ?? hexAlpha[2], 16) / 255;
  if (s.includes("#")) return 1;
  const slashAlpha = /\/\s*(\d*\.?\d+)(%?)\s*\)/.exec(s);
  if (slashAlpha) {
    const num = parseFloat(slashAlpha[1]);
    return slashAlpha[2] ? num / 100 : num;
  }
  const rgba = /rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*(0(?:\.\d+)?|1(?:\.0+)?)\s*\)/.exec(s);
  if (rgba) return parseFloat(rgba[1]);
  const mix = /color-mix\([^,]+,\s*[^,)]+\s+(\d+(?:\.\d+)?)%/.exec(s);
  if (mix) return parseFloat(mix[1]) / 100;
  return 1;
}

function extractBlurPx(decl) {
  if (!decl) return null;
  const bm = CSS_BLUR_RE.exec(decl.value);
  return bm ? { raw: bm[1], px: parseLengthPx(bm[1]) ?? 0 } : null;
}

function evaluateLeftBorder({ offset, widthPx, isAccent, hasLeftRadius, isBlockquote, isNavRail, suppressThinColorBar, remedies }, emit) {
  if (isNavRail) return false;
  if (widthPx >= 2) {
    if (isBlockquote && !isAccent && widthPx <= 3) return false;
    if (hasLeftRadius) {
      emit(offset, "rounded-accent-border", "fix", `Combines ${widthPx}px left border with rounded corners, creating a curved stripe.`, remedies.rounded);
      return true;
    }
    const conf = isAccent || widthPx >= 3 ? "fix" : "review";
    emit(
      offset,
      "left-accent-bar",
      conf,
      `${widthPx}px left border marks a vertical side accent.`,
      conf === "fix" ? remedies.left : remedies.leftNeutral,
    );
    return true;
  }
  if (isAccent && !suppressThinColorBar && !isBlockquote) {
    if (hasLeftRadius) {
      emit(offset, "rounded-accent-border", "fix", "Combines rounded corners with a colored left border.", remedies.rounded);
      return true;
    }
    emit(offset, "left-accent-bar", "fix", "Colored left border creates a vertical status stripe.", remedies.leftModifier ?? remedies.left);
    return true;
  }
  return false;
}

function checkDeclarations(decls, { selector = "", tagName = "", syntax = "css", fallbackOffset = 0 }, emit) {
  const selLow = (selector || tagName).replace(/\s+/g, " ").trim().toLowerCase();
  const byProp = new Map();
  for (let idx = 0; idx < decls.length; idx++) {
    byProp.set(decls[idx].prop, { ...decls[idx], order: idx });
  }
  const last = (prop) => byProp.get(prop);

  const isCssRule = Boolean(selector);
  const isBlockquote = isCssRule
    ? /(?:^|[\s>+~])blockquote(?:\b|$)/i.test(selLow) && !/(?:alert|callout|card|banner|notice)/i.test(selLow)
    : selLow === "blockquote";
  const isNavRail = /(?:aria-current|aria-selected|\.toc\b|\bnav\b|\btab\b)/i.test(selLow);
  const isTriangle = parseLengthPx(last("width")?.value) === 0 && parseLengthPx(last("height")?.value) === 0;

  let cachedLeftRadius = null;
  const getLeftRadius = () => (cachedLeftRadius ??= hasNonZeroRadius(decls, true));
  const getAnyRadius = () => (getLeftRadius() ? true : hasNonZeroRadius(decls, false));

  // 1. Left border / inline-start border + 4-value border-width shorthand
  let left = extractEdgeBorder(last, "border-left", "border-inline-start");
  const bwDecl = last("border-width");
  if (!left.decl && !left.wDecl && bwDecl) {
    const parts = bwDecl.value.split(/\s+/).map(parseLengthPx);
    if (parts.length === 4 && parts.every((v) => v !== null) && parts[3] >= 2 && parts[3] > parts[0] && parts[3] > parts[1] && parts[3] > parts[2]) {
      left = { ...left, widthPx: parts[3], offset: bwDecl.offset || fallbackOffset };
    }
  }

  let emittedLeft = false;
  if (!isTriangle && (left.widthPx >= 2 || left.cDecl || (left.widthPx >= 1 && !isNeutralCssColor(left.color)))) {
    const hasLeftRadius = getLeftRadius();
    emittedLeft = evaluateLeftBorder(
      {
        offset: left.offset || fallbackOffset,
        widthPx: left.widthPx,
        isAccent: !isNeutralCssColor(left.color),
        hasLeftRadius,
        isBlockquote,
        isNavRail,
        suppressThinColorBar: false,
        remedies: {
          rounded: syntax === "jsx-inline" ? RULE_REMEDIES["rounded-accent-border"].inline : RULE_REMEDIES["rounded-accent-border"].css,
          left: RULE_REMEDIES["left-accent-bar"].css,
          leftNeutral: RULE_REMEDIES["left-accent-bar"].cssNeutral,
          leftModifier: RULE_REMEDIES["left-accent-bar"].cssModifier,
        },
      },
      emit,
    );
  }

  // 2. Top border >= 3px on rounded non-tab cards
  if (!emittedLeft && !isTriangle && !/(?:tab|nav|tooltip|caret|arrow)/i.test(selLow)) {
    const top = extractEdgeBorder(last, "border-top", "border-block-start");
    if (top.widthPx >= 3 && !isNeutralCssColor(top.color) && getAnyRadius()) {
      emit(
        top.offset || fallbackOffset,
        "rounded-accent-border",
        "fix",
        `Combines ${top.widthPx}px top accent border with border-radius.`,
        syntax === "jsx-inline" ? RULE_REMEDIES["rounded-accent-border"].inline : RULE_REMEDIES["rounded-accent-border"].css,
      );
      emittedLeft = true;
    }
  }

  // 3. CSS rule-only pseudo-element left vertical bar
  if (isCssRule && !emittedLeft && /::?(?:before|after)\b/i.test(selLow)) {
    const [insetTop, insetRight = insetTop, insetBot = insetTop, insetLeft = insetRight] = (last("inset")?.value ?? "").split(/\s+/);
    const leftPos = parseLengthPx(last("left")?.value ?? last("inset-inline-start")?.value ?? (insetLeft || undefined));
    const rightVal = (last("right")?.value ?? last("inset-inline-end")?.value ?? insetRight ?? "").toLowerCase();
    const hasRight = Boolean(rightVal && rightVal !== "auto");
    const wPx = parseLengthPx(last("width")?.value);
    const hVal = last("height")?.value;
    const hPx = parseLengthPx(hVal) ?? 0;
    const topVal = last("top")?.value ?? insetTop;
    const botVal = last("bottom")?.value ?? insetBot;
    const insetBlock = last("inset-block")?.value;
    const hasBg = Boolean(last("background") || last("background-color"));
    const stretchesY =
      (Boolean(topVal && topVal !== "auto") && Boolean(botVal && botVal !== "auto")) ||
      Boolean(insetBlock && insetBlock !== "auto") ||
      hVal === "100%" ||
      (hPx >= 24 && wPx !== null && hPx > wPx * 4);
    if (leftPos === 0 && !hasRight && wPx !== null && wPx >= 2 && wPx <= 8 && stretchesY && hasBg) {
      emit(
        (last("width") ?? decls[0]).offset || fallbackOffset,
        "left-accent-bar",
        "fix",
        `Pseudo-element draws a ${wPx}px vertical bar on the left edge.`,
        RULE_REMEDIES["left-accent-bar"].css,
      );
    }
  }

  // 4. box-shadow: inset left stripe AND neon-glow-shadow (use last box-shadow decl)
  const boxShadowDecl = last("box-shadow");
  if (boxShadowDecl && boxShadowDecl.value.toLowerCase() !== "none") {
    let glowLayers = 0;
    let strongGlow = false;
    for (const layer of splitTopLevel(boxShadowDecl.value, /,/)) {
      if (/^inset\b/i.test(layer)) {
        const insetMatch = CSS_INSET_SHADOW_RE.exec(layer);
        if (insetMatch) {
          const xPx = parseLengthPx(insetMatch[1]) ?? 0;
          const blurPx = insetMatch[2] ? parseLengthPx(insetMatch[2]) ?? 0 : 0;
          if (xPx >= 2 && xPx <= 8 && blurPx <= 2 && !/transparent\s*$/i.test(layer)) {
            emit(
              boxShadowDecl.offset || fallbackOffset,
              "left-accent-bar",
              "fix",
              `Inset horizontal box-shadow (${insetMatch[1]} 0) fakes a left accent stripe.`,
              RULE_REMEDIES["left-accent-bar"].css,
            );
          }
        }
        continue;
      }
      const gm = CSS_OUTER_GLOW_RE.exec(layer);
      if (!gm) continue;
      const color = gm[2].trim();
      if ((parseLengthPx(gm[1]) ?? 0) >= 20 && !isNeutralCssColor(color)) {
        glowLayers++;
        if (parseBoxAlpha(color) >= 0.25) strongGlow = true;
      }
    }
    if (glowLayers >= 2 || strongGlow) {
      emit(boxShadowDecl.offset || fallbackOffset, "neon-glow-shadow", "review", "Strong colored outer glow box-shadow.", RULE_REMEDIES["neon-glow-shadow"]);
    }
  }

  // 5. linear-gradient left stripe
  const bgDecl = last("background-image") ?? last("background");
  if (bgDecl && /linear-gradient\(\s*(?:90deg|to\s+right)\s*,[^,]+?\s+(?:[2-8])px\s*,\s*transparent/i.test(bgDecl.value)) {
    emit(bgDecl.offset || fallbackOffset, "left-accent-bar", "fix", "Gradient background paints a thin vertical stripe on the left edge.", RULE_REMEDIES["left-accent-bar"].css);
  }

  // 6. gradient-text
  const clip = last("background-clip") ?? last("-webkit-background-clip");
  if (clip && clip.value.toLowerCase() === "text") {
    const bg = `${last("background")?.value ?? ""} ${last("background-image")?.value ?? ""}`;
    if (/gradient\(/i.test(bg)) {
      emit(clip.offset || fallbackOffset, "gradient-text", "review", "Uses background-clip: text with a gradient fill.", RULE_REMEDIES["gradient-text"]);
    }
  }

  // 7. ambient-gradient-blob
  const pos = last("position")?.value?.toLowerCase();
  const filterDecl = last("filter");
  const filterBlur = extractBlurPx(filterDecl);
  if (
    filterBlur?.px >= 48 &&
    !selLow.split(",").every((sel) => MEDIA_SELECTOR_RE.test(sel)) &&
    (pos === "absolute" ||
      pos === "fixed" ||
      last("pointer-events")?.value === "none" ||
      ["background", "background-color", "background-image"].some((prop) => {
        const v = last(prop)?.value ?? "";
        return v && !/^(?:initial|unset)$|url\(/i.test(v) && !isNeutralCssColor(v);
      }))
  ) {
    emit(filterDecl.offset || fallbackOffset, "ambient-gradient-blob", "review", `Large ${filterBlur.raw} blur filter creates an ambient decorative orb.`, RULE_REMEDIES["ambient-gradient-blob"]);
  }

  // 8. heavy-glass-panel
  const bdFilter = last("backdrop-filter") ?? last("-webkit-backdrop-filter");
  if (bdFilter && pos !== "sticky" && pos !== "fixed" && !/(?:header|nav|navbar|modal|dialog|overlay|scrim|backdrop|drawer)/i.test(selLow)) {
    const bdBlur = extractBlurPx(bdFilter);
    if (bdBlur && bdBlur.px >= 24) {
      emit(bdFilter.offset || fallbackOffset, "heavy-glass-panel", "review", `Heavy ${bdBlur.raw} backdrop blur on a static surface.`, RULE_REMEDIES["heavy-glass-panel"]);
    }
  }

  // 9. hover-scale-card (CSS rule-only)
  if (isCssRule && /:hover\b/i.test(selLow) && !/(?:^|[\s>+~])(?:img|svg|button)\b|icon|avatar|logo|\.btn/i.test(selLow)) {
    const tr = last("transform")?.value ?? "";
    const sc = last("scale")?.value ?? "";
    const sm = /scale(?:3d|x|y)?\(\s*(1\.\d+)/i.exec(tr) ?? /^(1\.\d+)/.exec(sc);
    if (sm && parseFloat(sm[1]) >= 1.04) {
      emit((last("transform") ?? last("scale")).offset || fallbackOffset, "hover-scale-card", "review", `Scales element (${sm[1]}) on hover.`, RULE_REMEDIES["hover-scale-card"]);
    }
  }

  // 10. transition-all
  const trans = last("transition");
  const transProp = last("transition-property");
  const effectiveTrans = transProp && (!trans || transProp.order > trans.order) ? transProp : trans;
  if (effectiveTrans && /(?:^|,)\s*all\b/i.test(effectiveTrans.value) && !/^none$/i.test(effectiveTrans.value)) {
    const propName = effectiveTrans === transProp ? "transition-property: all" : "transition: all";
    emit(effectiveTrans.offset || fallbackOffset, "transition-all", "fix", `Uses \`${propName}\` instead of explicit properties.`, RULE_REMEDIES["transition-all"].css);
  }
}

function stripVariantPrefix(cls) {
  let depth = 0;
  let lastColon = -1;
  for (let i = 0; i < cls.length; i++) {
    const c = cls[i];
    if (c === "[") depth++;
    else if (c === "]" && depth > 0) depth--;
    else if (c === ":" && depth === 0) lastColon = i;
  }
  return lastColon === -1 ? cls : cls.slice(lastColon + 1);
}

function isNeutralTwColor(color) {
  const base = color.split("/")[0].toLowerCase();
  if (NEUTRAL_COLOR_TOKENS.has(base) || NEUTRAL_COLOR_TOKENS.has(base.replace(/-\d+$/, ""))) return true;
  if (base.startsWith("[") && base.endsWith("]")) return isNeutralCssColor(base.slice(1, -1).replace(/_/g, " "));
  return false;
}

function isAccentTwColor(color) {
  const base = color.split("/")[0].toLowerCase();
  if (isNeutralTwColor(base)) return false;
  return ACCENT_TOKEN_RE.test(base) || base.startsWith("[");
}

function parseTwOpacity(token) {
  const m = /\/(\d+(?:\.\d+)?)$/.exec(token);
  return m ? parseFloat(m[1]) / 100 : 1;
}

function isNarrowBarToken(b) {
  return /^(?:w-0\.5|w-1|w-1\.5|w-\[[2-8]px\]|min-w-\[[2-8]px\])$/.test(b);
}

function isStretchBarToken(b) {
  return /^(?:h-full|self-stretch|inset-y-[012])$/.test(b);
}

function isSolidBgToken(b) {
  return b.startsWith("bg-") && b !== "bg-transparent";
}

function parseBorderWidthSuffix(suffix) {
  const wm = TW_BORDER_WIDTH_RE.exec(suffix);
  return wm ? parseFloat(wm[2] ?? wm[1]) : null;
}

function analyzeClassTokens(tokens, offset, tagName, isEmptyTag, fullTagText, emit) {
  if (tokens.length === 0) return null;
  const tagLow = (tagName ?? "").toLowerCase();
  const baseSet = new Set();
  const borderColors = [];
  const pseudoSides = new Map();

  let hasLeftRadius = false;
  let hasAnyRadius = false;
  let hasCardRadius = false;
  let hasAllSideBorder = false;
  let leftWidth = 0;
  let leftBorderColor = "";
  let topWidth = 0;
  let topBorderColor = "";
  let hasTinyWidth = false;
  let hasTinyHeight = false;
  let hasSizeToken = false;
  let heavyBlurTw = false;
  let hasBackdropBlur = false;
  let hasFrostedWhiteBg = false;
  let hasBlackAlphaBg = false;
  let hasHugeBlur = false;
  let insetTw = "";
  let arbGlow = null;
  let largeShadow = false;
  let colorShadowToken = "";
  let hoverScaleToken = "";
  let barNarrow = false;
  let barStretch = false;
  let barBg = false;
  let hasAnimateOrCursor = false;

  for (const tok of tokens) {
    if (tok.startsWith("before:") || tok.startsWith("after:")) {
      const pseudo = tok.startsWith("before:") ? "before" : "after";
      const sub = tok.slice(pseudo.length + 1);
      if (!pseudoSides.has(pseudo)) pseudoSides.set(pseudo, { edge: false, narrow: false, stretch: false, bg: false });
      const st = pseudoSides.get(pseudo);
      if (sub === "left-0" || sub === "start-0") st.edge = true;
      else if (isNarrowBarToken(sub)) st.narrow = true;
      else if (sub === "top-0" || isStretchBarToken(sub)) st.stretch = true;
      else if (isSolidBgToken(sub)) st.bg = true;
      continue;
    }

    const b = stripVariantPrefix(tok);
    baseSet.add(b);

    const scaleMatch = /^scale-\[(1\.\d+)\]$/.exec(b);
    if (/(?:^|:)hover:/.test(tok) && (b === "scale-105" || b === "scale-110" || (scaleMatch && parseFloat(scaleMatch[1]) >= 1.04))) {
      hoverScaleToken = tok;
    }

    if (b === "rounded-none") {
      hasLeftRadius = false;
      hasAnyRadius = false;
      hasCardRadius = false;
    } else if (/^rounded-(?:l|s|tl|bl|ss|es)-none$/.test(b)) {
      hasLeftRadius = false;
    } else if (!b.endsWith("-none") && /^rounded(?:-(?:xs|sm|md|lg|xl|2xl|3xl|full|l|s|tl|bl|ss|es)(?:-[a-z0-9[\].]+)?|-\[[^\]]+\])?$/.test(b)) {
      hasLeftRadius = true;
      hasAnyRadius = true;
    } else if (!b.endsWith("-none") && /^rounded(?:-[a-z0-9[\].-]+)?$/.test(b)) {
      hasAnyRadius = true;
    }
    if (/^rounded-(?:md|lg|xl|2xl|3xl)$/.test(b)) hasCardRadius = true;

    if (b === "border-l" || b === "border-s") {
      leftWidth = Math.max(leftWidth, 1);
    } else {
      const edge = /^border-([lst])-(.+)$/.exec(b);
      if (edge) {
        const [, side, rest] = edge;
        const px = parseBorderWidthSuffix(rest);
        if (px !== null) {
          if (side === "t") topWidth = Math.max(topWidth, px);
          else leftWidth = Math.max(leftWidth, px);
        } else if (!TW_BORDER_STYLES.has(rest)) {
          if (side === "t") topBorderColor = rest;
          else leftBorderColor = rest;
        }
      } else if (b.startsWith("border")) {
        const bwSuffix = b.startsWith("border-") ? b.slice("border-".length) : "";
        if (b === "border" || TW_BORDER_WIDTH_RE.test(bwSuffix) || /^\[[\d.]+(?:rem|em|pt)\]$|^\[length:/i.test(bwSuffix)) {
          hasAllSideBorder = true;
        } else if (
          bwSuffix &&
          !TW_BORDER_STYLES.has(bwSuffix) &&
          !/^(?:x|y|t|r|b|l|s|e|spacing|collapse|separate)(?:-|$)/.test(bwSuffix)
        ) {
          borderColors.push(bwSuffix);
        }
      }
    }

    if (!insetTw && /^shadow-\[inset_([2-8])px_0(?:px)?_/i.test(b)) insetTw = b;
    if (!arbGlow) {
      const gm = /^shadow-\[0_0_(\d+)px_([^\]]+)\]/i.exec(b);
      if (gm && parseInt(gm[1], 10) >= 20) arbGlow = { raw: b, color: gm[2].replace(/_/g, " ") };
    }
    if (/^shadow-(?:lg|xl|2xl)$/.test(b)) largeShadow = true;
    else if (!colorShadowToken && /^shadow-[a-z]+(?:-\d+)?(?:\/\d+)?$/.test(b) && !/^shadow-(?:none|2xs|xs|sm|md|lg|xl|2xl|inner)$/.test(b)) {
      colorShadowToken = b;
    }

    if (/^size-(?:1|1\.5|2|2\.5)$/.test(b)) {
      hasTinyWidth = true;
      hasTinyHeight = true;
    }
    if (/^w-(?:1|1\.5|2|2\.5)$/.test(b)) hasTinyWidth = true;
    if (/^h-(?:1|1\.5|2|2\.5)$/.test(b)) hasTinyHeight = true;
    if (b.startsWith("size-")) hasSizeToken = true;

    const blurArb = /^blur-\[(\d+)px\]$/.exec(b);
    if (b === "blur-3xl" || (blurArb && parseInt(blurArb[1], 10) >= 48)) hasHugeBlur = true;
    if (b.startsWith("backdrop-blur") && b !== "backdrop-blur-none") {
      hasBackdropBlur = true;
      const bdArb = /^backdrop-blur-\[(\d+)px\]$/.exec(b);
      if (/^backdrop-blur-(?:xl|2xl|3xl)$/.test(b) || (bdArb && parseInt(bdArb[1], 10) >= 24)) {
        heavyBlurTw = true;
      }
    }
    if (/^bg-white\/(?:5|10|15|\[0\.0\d+\])$/.test(b)) hasFrostedWhiteBg = true;
    if (b.startsWith("bg-black/")) hasBlackAlphaBg = true;

    if (isNarrowBarToken(b)) barNarrow = true;
    if (isStretchBarToken(b)) barStretch = true;
    if (isSolidBgToken(b)) barBg = true;
    if (b.startsWith("animate-") || b.startsWith("cursor-")) hasAnimateOrCursor = true;
  }

  const fallbackColor = borderColors.find(isAccentTwColor) ?? borderColors[0] ?? "";
  const effectiveLeftColor = leftBorderColor || fallbackColor;
  const effectiveTopColor = topBorderColor || fallbackColor;
  const isNavOrTab = /role=["']?(?:tab|tablist)|aria-current|aria-selected/i.test(fullTagText);

  let emittedBorderStripe = false;
  if (leftWidth > 0 || leftBorderColor) {
    emittedBorderStripe = evaluateLeftBorder(
      {
        offset,
        widthPx: leftWidth,
        isAccent: isAccentTwColor(effectiveLeftColor),
        hasLeftRadius,
        isBlockquote: tagLow === "blockquote",
        isNavRail: isNavOrTab,
        suppressThinColorBar: hasAllSideBorder && !leftBorderColor,
        remedies: {
          rounded: RULE_REMEDIES["rounded-accent-border"].tw,
          left: RULE_REMEDIES["left-accent-bar"].tw,
          leftNeutral: RULE_REMEDIES["left-accent-bar"].twNeutral,
        },
      },
      emit,
    );
  }

  if (!emittedBorderStripe && hasAnyRadius && topWidth >= 3 && isAccentTwColor(effectiveTopColor) && !isNavOrTab) {
    emit(offset, "rounded-accent-border", "fix", `Combines rounded corners with ${topWidth}px top accent border.`, RULE_REMEDIES["rounded-accent-border"].tw);
    emittedBorderStripe = true;
  }

  for (const [pseudo, st] of pseudoSides) {
    if (st.edge && st.narrow && st.stretch && st.bg) {
      emit(offset, "left-accent-bar", "fix", `Pseudo-element \`${pseudo}:\` draws a vertical left stripe.`, RULE_REMEDIES["left-accent-bar"].tw);
    }
  }

  if (insetTw) {
    emit(offset, "left-accent-bar", "fix", `Inset shadow \`${insetTw}\` draws a left edge stripe.`, RULE_REMEDIES["left-accent-bar"].tw);
  }

  if (!emittedBorderStripe && isEmptyTag && (tagLow === "div" || tagLow === "span") && !hasAnimateOrCursor && barNarrow && barStretch && barBg && !/splitter|resize|divider|separator|cursor|caret/i.test(fullTagText)) {
    emit(offset, "left-accent-bar", "fix", "Empty thin stretched element renders a decorative vertical bar.", RULE_REMEDIES["left-accent-bar"].tw);
  }

  if ((baseSet.has("animate-ping") || baseSet.has("animate-pulse")) && baseSet.has("rounded-full") && hasTinyWidth && hasTinyHeight) {
    emit(offset, "pulsing-kicker-badge", "review", "Blinking or pulsing dot inside a badge or indicator.", RULE_REMEDIES["pulsing-kicker-badge"].dot);
  }

  if (baseSet.has("bg-clip-text") && baseSet.has("text-transparent")) {
    emit(offset, "gradient-text", "review", "Gradient text fill (`bg-clip-text text-transparent`).", RULE_REMEDIES["gradient-text"]);
  }

  if (hasHugeBlur && !MEDIA_TAGS.has(tagLow) && (baseSet.has("rounded-full") || baseSet.has("pointer-events-none") || baseSet.has("absolute") || baseSet.has("fixed"))) {
    emit(offset, "ambient-gradient-blob", "review", "Large blurred decorative background blob.", RULE_REMEDIES["ambient-gradient-blob"]);
  }

  const isChromeOrScrim = tagLow === "header" || tagLow === "nav" || baseSet.has("sticky") || baseSet.has("fixed") || baseSet.has("inset-0") || hasBlackAlphaBg;
  if (!isChromeOrScrim && (heavyBlurTw || (hasCardRadius && hasBackdropBlur && hasFrostedWhiteBg))) {
    emit(offset, "heavy-glass-panel", "review", "Heavy glassmorphic blur on a non-navigation card or panel.", RULE_REMEDIES["heavy-glass-panel"]);
  }

  if (arbGlow && !isNeutralCssColor(arbGlow.color) && parseBoxAlpha(arbGlow.color) >= 0.25) {
    emit(offset, "neon-glow-shadow", "review", `Strong colored glow \`${arbGlow.raw}\`.`, RULE_REMEDIES["neon-glow-shadow"]);
  } else if (largeShadow && colorShadowToken) {
    const col = colorShadowToken.slice("shadow-".length);
    if (isAccentTwColor(col) && parseTwOpacity(col) >= 0.25) {
      emit(offset, "neon-glow-shadow", "review", `Large colored elevation glow \`${colorShadowToken}\`.`, RULE_REMEDIES["neon-glow-shadow"]);
    }
  }

  if (hoverScaleToken && hasCardRadius && tagLow !== "img" && tagLow !== "svg" && tagLow !== "button" && !hasSizeToken && !/avatar|icon|logo/i.test(fullTagText)) {
    emit(offset, "hover-scale-card", "review", `Card scales on hover (\`${hoverScaleToken}\`).`, RULE_REMEDIES["hover-scale-card"]);
  }

  if (baseSet.has("transition-all")) {
    emit(offset, "transition-all", "fix", "Uses `transition-all` instead of explicit transition properties.", RULE_REMEDIES["transition-all"].tw);
  }

  return baseSet;
}

function parseInlineStyleObject(text, baseOffset) {
  const decls = [];
  for (const m of text.matchAll(/\b([A-Za-z-]+)\s*:\s*(?:"([^"]*)"|'([^']*)'|(\d+(?:\.\d+)?))/g)) {
    const rawProp = m[1];
    const prop = rawProp.includes("-") ? rawProp.toLowerCase() : rawProp.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    const value = (m[2] ?? m[3] ?? `${m[4]}px`).trim();
    decls.push({ prop, value, offset: baseOffset + m.index });
  }
  return decls;
}

/** Find matching `>` for an HTML/JSX opening tag, bounded by `TAG_SCAN_LIMIT`. */
function findTagEnd(src, start) {
  const limit = Math.min(src.length, start + TAG_SCAN_LIMIT);
  let i = start;
  while (i < limit) {
    const c = src[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(src, i, { stopOnNewline: true });
      continue;
    }
    if (c === "`") {
      i = skipTemplateLiteral(src, i, limit);
      continue;
    }
    if (c === "{") {
      const end = findBalancedEnd(src, i, "{", "}", limit - i);
      if (end === -1) return -1;
      i = end + 1;
      continue;
    }
    if (c === ">") return i;
    if (c === ";" || c === "<" || (c === "&" && src[i + 1] === "&") || (c === "|" && src[i + 1] === "|")) return -1;
    i++;
  }
  return -1;
}

function readAttrValue(tagText, start) {
  const ch = tagText[start];
  if (ch === '"' || ch === "'") {
    const end = skipQuoted(tagText, start);
    const closed = tagText[end - 1] === ch;
    return { kind: "quoted", body: tagText.slice(start + 1, closed ? end - 1 : end), contentStart: start + 1 };
  }
  if (ch === "{") {
    const end = findBalancedEnd(tagText, start, "{", "}");
    if (end !== -1) return { kind: "expr", body: tagText.slice(start + 1, end), contentStart: start + 1 };
  }
  return null;
}

function hasSameTagOpen(snippet, tagLow) {
  const low = snippet.toLowerCase();
  const needle = `<${tagLow}`;
  let idx = 0;
  while ((idx = low.indexOf(needle, idx)) !== -1) {
    const ch = low[idx + needle.length] ?? "";
    if (!ch || /[\s/>]/.test(ch)) return true;
    idx += needle.length;
  }
  return false;
}

/** Extract string literal and static template-literal chunks from a JS/TS expression. */
function extractJsStringChunks(expr) {
  const chunks = [];
  let i = 0;
  while (i < expr.length) {
    const c = expr[i];
    if (c === '"' || c === "'") {
      const end = skipQuoted(expr, i, { stopOnNewline: true });
      chunks.push(expr.slice(i + 1, end - 1));
      i = end;
      continue;
    }
    if (c === "/" && isRegexStart(expr, i)) {
      i = skipRegexLiteral(expr, i);
      continue;
    }
    if (c === "`") {
      i = scanTemplateLiteral(expr, i, {
        onStatic: (s, e) => chunks.push(expr.slice(s, e)),
        onInterp: (s, e) => chunks.push(...extractJsStringChunks(expr.slice(s + 2, e - (expr[e - 1] === "}" ? 1 : 0)))),
      });
      continue;
    }
    i++;
  }
  return chunks;
}

function tokenizeClassLiterals(chunks, tokenPattern = TW_TOKEN_RE) {
  const tokens = [];
  for (const chunk of chunks) {
    for (const tok of chunk.split(/\s+/)) {
      if (tok && tokenPattern.test(tok)) tokens.push(tok);
    }
  }
  return tokens;
}

function extractTagClasses(tagText, tokenPattern = TW_TOKEN_RE, skipConditional = false) {
  const chunks = [];
  for (const m of tagText.matchAll(/(?<![\w-])(?:class|className)\s*=\s*/g)) {
    const val = readAttrValue(tagText, m.index + m[0].length);
    if (!val || (skipConditional && val.kind !== "quoted" && /\?|&&|\|\|/.test(val.body))) continue;
    if (val.kind === "quoted") chunks.push(val.body);
    else chunks.push(...extractJsStringChunks(val.body));
  }
  return tokenizeClassLiterals(chunks, tokenPattern);
}

function scanMarkupTags(masked, ext, navLinks, emit) {
  const tagRanges = [];
  let i = 0;
  while (i < masked.length) {
    const lt = masked.indexOf("<", i);
    if (lt === -1) break;
    if (lt > 0 && /[A-Za-z0-9_$]/.test(masked[lt - 1]) && !navLinks?.has(lt)) {
      i = lt + 1;
      continue;
    }
    STICKY_TAG_RE.lastIndex = lt;
    const m = STICKY_TAG_RE.exec(masked);
    if (!m || m[1]) {
      i = lt + 1;
      continue;
    }
    const tagName = m[2];
    const gt = findTagEnd(masked, lt + m[0].length);
    if (gt === -1) {
      i = lt + 1;
      continue;
    }
    const tagText = masked.slice(lt, gt + 1);
    const selfClosing = tagText.endsWith("/>");
    tagRanges.push([lt, gt + 1]);

    let isEmptyTag = selfClosing;
    let innerText = "";
    const tagLow = tagName.toLowerCase();
    const isLeafUiTag = /^(?:h[1-6]|p|span|a|button|summary|dt|th|strong|label)$/.test(tagLow);
    if (!selfClosing) {
      const closeTag = `</${tagName}>`;
      const windowEnd = Math.min(masked.length, gt + 1 + 500 + closeTag.length);
      const window = masked.slice(gt + 1, windowEnd);
      const localClose = navLinks?.has(lt) ? window.search(/<\/a\s*>/i) : window.indexOf(closeTag);
      if (localClose !== -1 && localClose < 500) {
        const snippetBetween = masked.slice(gt + 1, gt + 1 + localClose);
        if (!snippetBetween.trim()) isEmptyTag = true;
        if (!/<[A-Za-z]/.test(snippetBetween) || (isLeafUiTag && !hasSameTagOpen(snippetBetween, tagLow))) {
          innerText = snippetBetween.replace(/<[^>]+>/g, " ").trim();
        }
      }
    }

    const tokens = extractTagClasses(tagText);
    const baseSet = analyzeClassTokens(tokens, lt, tagName, isEmptyTag, tagText, emit);

    const styleAttr = /(?<![\w-])style\s*=\s*/.exec(tagText);
    const styleVal = styleAttr ? readAttrValue(tagText, styleAttr.index + styleAttr[0].length) : null;
    if (styleVal) {
      const isCssInline = styleVal.kind === "quoted";
      const styleOffset = lt + styleAttr.index;
      const bodyOffset = lt + styleVal.contentStart;
      const decls = isCssInline ? parseDeclarations(styleVal.body, bodyOffset) : parseInlineStyleObject(styleVal.body, bodyOffset);
      if (decls.length > 0) {
        checkDeclarations(decls, { tagName, syntax: isCssInline ? "css-inline" : "jsx-inline", fallbackOffset: styleOffset }, emit);
      }
    }

    if (tagLow === "td" && isEmptyTag) {
      const wAttr = /\bwidth\s*=\s*["']?([2-8])(?:px)?["']?/i.exec(tagText);
      if (wAttr && /\b(?:bgcolor|background)\s*[:=]/i.test(tagText)) {
        emit(lt, "left-accent-bar", "fix", `Email table cell (width=${wAttr[1]}) draws a colored left bar.`, RULE_REMEDIES["left-accent-bar"].email);
      }
    }

    if (
      innerText &&
      baseSet?.has("uppercase") &&
      (MIDDOT_KICKER_RE.test(innerText) || (baseSet.has("font-mono") && TACTICAL_KICKER_RE.test(innerText))) &&
      ([...baseSet].some((b) => /^tracking-(?:widest|wider|\[)/.test(b)) || /kicker|eyebrow|badge|pill/i.test(tagText))
    ) {
      emit(lt, "pulsing-kicker-badge", "review", "Uppercase eyebrow with decorative separators.", RULE_REMEDIES["pulsing-kicker-badge"].kicker);
    }

    if (
      (navLinks?.has(lt) && NAV_EMOJI_RE.test(innerText)) ||
      (EMOJI_RE.test(innerText) &&
        (/^(?:h[1-4]|button|summary)$/.test(tagLow) || /(?:heading|title|badge|kicker|alert|callout)/i.test(tokens.join(" "))))
    ) {
      emit(lt, "emoji-as-ui-icon", "review", `Decorative UI emoji inside <${tagName}>.`, RULE_REMEDIES["emoji-as-ui-icon"]);
    }

    i = gt + 1;
  }

  // Also inspect Tailwind utility strings assigned to JS/TS variables outside JSX tags.
  if (JS_EXTS.has(ext)) {
    let rangeCursor = 0;
    for (const m of masked.matchAll(/(?:"([^"\n]{8,300})"|'([^'\n]{8,300})'|`([^`]{8,300})`)/g)) {
      while (rangeCursor < tagRanges.length && tagRanges[rangeCursor][1] <= m.index) rangeCursor++;
      if (rangeCursor < tagRanges.length && m.index >= tagRanges[rangeCursor][0] && m.index < tagRanges[rangeCursor][1]) continue;
      const raw = m[1] ?? m[2] ?? m[3] ?? "";
      const chunks = m[3] !== undefined ? extractJsStringChunks(`\`${raw}\``) : [raw];
      const tokens = tokenizeClassLiterals(chunks);
      if (tokens.length < 2) continue;
      const isUtility = (tok) => /[-[]|:./.test(tok) || BARE_UTILITY_RE.test(tok);
      const utilities = tokens.filter(isUtility).length;
      const words = chunks.join(" ").split(/\s+/).filter(Boolean).length;
      if (utilities * 2 > words) analyzeClassTokens(tokens, m.index, "", false, raw, emit);
    }
  }
}

function checkSwiftFile(masked, emit) {
  for (const m of masked.matchAll(/\.(overlay|background)\s*\(/g)) {
    const openParen = m.index + m[0].length - 1;
    const closeParen = findBalancedEnd(masked, openParen, "(", ")", 800);
    if (closeParen === -1) continue;
    const args = masked.slice(openParen + 1, closeParen);
    if (!/\balignment\s*:\s*\.leading\b/.test(args)) continue;
    let body = args;
    const braceStart = masked.slice(closeParen + 1, closeParen + 16).search(/\{/);
    if (braceStart !== -1 && !masked.slice(closeParen + 1, closeParen + 1 + braceStart).trim()) {
      const openBrace = closeParen + 1 + braceStart;
      const closeBrace = findBalancedEnd(masked, openBrace, "{", "}", 600);
      body = masked.slice(openBrace, closeBrace === -1 ? openBrace + 600 : closeBrace + 1);
    }
    if (/GeometryReader|Text\s*\(/.test(body)) continue;
    if (!/(?:Rectangle|RoundedRectangle|Capsule)\s*\(/.test(body)) continue;
    const wm = /\.frame\([^)]*\bwidth\s*:\s*(\d+(?:\.\d+)?)\b/.exec(body);
    if (!wm) continue;
    const width = parseFloat(wm[1]);
    if (width >= 2 && width <= 6) {
      emit(m.index, "left-accent-bar", "fix", `SwiftUI leading ${m[1]} draws a ${width}pt vertical bar.`, RULE_REMEDIES["left-accent-bar"].swift);
    }
  }
}

function checkSvgFile(masked, emit) {
  const vb = /viewBox=["'][\d.-]+\s+[\d.-]+\s+(\d+(?:\.\d+)?)\s+\d+(?:\.\d+)?["']/i.exec(masked);
  if (vb && parseFloat(vb[1]) <= 32) return;
  const thinBars = [];
  for (const m of masked.matchAll(/<rect\b([^>]*?)\/?>/gi)) {
    const attrs = m[1];
    const xm = /\bx=["'](\d+(?:\.\d+)?)["']/i.exec(attrs);
    const wm = /\bwidth=["'](\d+(?:\.\d+)?)["']/i.exec(attrs);
    const hm = /\bheight=["'](\d+(?:\.\d+)?)["']/i.exec(attrs);
    const fm = /\bfill=["']([^"']+)["']/i.exec(attrs);
    if (!wm || !hm || !fm) continue;
    const x = xm ? parseFloat(xm[1]) : 0;
    const w = parseFloat(wm[1]);
    const h = parseFloat(hm[1]);
    if (x <= 4 && w >= 2 && w <= 8 && h >= 40 && h / w >= 6 && !isNeutralCssColor(fm[1].trim())) {
      thinBars.push({ offset: m.index, w });
    }
  }
  if (thinBars.length === 1) {
    emit(thinBars[0].offset, "left-accent-bar", "review", `SVG vertical <rect> (width=${thinBars[0].w}) on the left edge acts as a decorative stripe.`, RULE_REMEDIES["left-accent-bar"].svg);
  }
}

function extractIconSymbols(masked) {
  const symbols = new Set();
  for (const m of masked.matchAll(/\bimport\s*(?:\{([^}]+)\}|([A-Za-z_$][\w$]*))\s*from\s*["']([^"']+)["']/g)) {
    if (!ICON_PKG_RE.test(m[3])) continue;
    if (m[2]) {
      symbols.add(m[2]);
      continue;
    }
    for (const part of m[1].split(",")) {
      const cleaned = part.replace(/\btype\s+/, "").trim();
      if (!cleaned) continue;
      const asMatch = /\bas\s+([A-Za-z_$][\w$]*)$/.exec(cleaned);
      const name = asMatch ? asMatch[1] : /^[A-Za-z_$][\w$]*/.exec(cleaned)?.[0];
      if (name) symbols.add(name);
    }
  }
  return symbols;
}

function isJsxTypeGeneric(tagText) {
  let bare = "";
  let i = 0;
  while (i < tagText.length) {
    const c = tagText[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(tagText, i, { stopOnNewline: true });
      bare += '""';
      continue;
    }
    if (c === "`") {
      i = skipTemplateLiteral(tagText, i);
      bare += '""';
      continue;
    }
    if (c === "{") {
      const end = findBalancedEnd(tagText, i, "{", "}");
      if (end === -1) return true;
      i = end + 1;
      bare += "{}";
      continue;
    }
    bare += c;
    i++;
  }
  return /\bextends\b/.test(bare) || /[|&]/.test(bare) || /=\s*[^"'{`>\s]/.test(bare);
}

function hasUnclosedMapCall(exprSlice) {
  let i = 0;
  const openMapDepths = [];
  let parenDepth = 0;
  while (i < exprSlice.length) {
    const c = exprSlice[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(exprSlice, i, { stopOnNewline: true });
      continue;
    }
    if (c === "`") {
      i = skipTemplateLiteral(exprSlice, i);
      continue;
    }
    if (c === "/" && isRegexStart(exprSlice, i)) {
      i = skipRegexLiteral(exprSlice, i);
      continue;
    }
    if (c === "(") {
      parenDepth++;
      if (/\.(?:map|flatMap)\s*$/.test(exprSlice.slice(Math.max(0, i - 16), i))) {
        openMapDepths.push(parenDepth);
      }
    } else if (c === ")") {
      if (openMapDepths.length > 0 && openMapDepths.at(-1) === parenDepth) {
        openMapDepths.pop();
      }
      if (parenDepth > 0) parenDepth--;
    }
    i++;
  }
  return openMapDepths.length > 0;
}

function pushMarkupText(node, rawText, offset, isHtmlTemplate) {
  if (!node || !rawText) return;
  if (isHtmlTemplate && rawText.includes("{{")) {
    let stripped = "";
    let cursor = 0;
    for (const m of rawText.matchAll(/\{\{([\s\S]*?)\}\}/g)) {
      stripped += rawText.slice(cursor, m.index);
      const expr = m[1].trim();
      if (expr) node.ownExprs.push({ expr, offset: offset + m.index });
      cursor = m.index + m[0].length;
    }
    stripped += rawText.slice(cursor);
    const cleaned = stripped.trim();
    if (cleaned) node.ownTexts.push({ text: cleaned, offset });
    return;
  }
  const cleaned = rawText.trim();
  if (cleaned) node.ownTexts.push({ text: cleaned, offset });
}

function createElementNode(tagName, openOffset, openEnd, selfClosing, tagText, parent, inMap) {
  return {
    tagName,
    tagLow: tagName.toLowerCase(),
    openOffset,
    openEnd,
    closeOffset: selfClosing ? openOffset : -1,
    endOffset: selfClosing ? openEnd : -1,
    selfClosing,
    tagText,
    parent,
    children: [],
    ownTexts: [],
    ownExprs: [],
    inMap,
    tokens: null,
    baseSet: null,
    inlineDecls: null,
  };
}

function closeMatchingTag(stack, tagLow, closeOffset, endOffset) {
  let matchIdx = -1;
  for (let k = stack.length - 1; k >= 0; k--) {
    if (stack[k].kind === "expr") break;
    if (stack[k].node.tagLow === tagLow) {
      matchIdx = k;
      break;
    }
  }
  if (matchIdx === -1) return false;
  while (stack.length - 1 > matchIdx) {
    const unclosed = stack.pop();
    if (unclosed.kind === "tag") {
      unclosed.node.closeOffset = closeOffset;
      unclosed.node.endOffset = closeOffset;
    }
  }
  const matched = stack.pop();
  matched.node.closeOffset = closeOffset;
  matched.node.endOffset = endOffset;
  return true;
}

function parseMarkupElements(masked, ext) {
  const isHtmlTemplate = HTML_TEMPLATE_EXTS.has(ext);
  const isJsxLike = JS_EXTS.has(ext) || ext === ".astro";
  const allowHtmlVoid = isHtmlTemplate || ext === ".astro";
  if (!isHtmlTemplate && !isJsxLike) return { roots: [], allNodes: [] };

  const roots = [];
  const allNodes = [];
  const stack = [];
  let i = 0;
  let eachDepth = 0;

  if (ext === ".astro") {
    const firstNonWs = masked.search(/\S/);
    if (firstNonWs !== -1 && masked.startsWith("---", firstNonWs)) {
      const fmEnd = masked.indexOf("\n---", firstNonWs + 3);
      if (fmEnd !== -1) i = fmEnd + 4;
    }
  }
  let textStart = i;

  const attachNode = (node) => {
    if (node.parent) node.parent.children.push(node);
    else roots.push(node);
    allNodes.push(node);
  };

  while (i < masked.length) {
    const top = stack.at(-1);
    const inMarkupMode = isHtmlTemplate || top?.kind === "tag";
    const c = masked[i];

    if (inMarkupMode) {
      if ((isHtmlTemplate || ext === ".astro") && c === "<") {
        EMBED_OPEN_RE.lastIndex = i;
        const em = EMBED_OPEN_RE.exec(masked);
        if (em) {
          if (top?.kind === "tag") pushMarkupText(top.node, masked.slice(textStart, i), textStart, isHtmlTemplate);
          const embedTag = em[1].toLowerCase();
          const closeRe = new RegExp(`</${embedTag}\\s*>`, "gi");
          closeRe.lastIndex = i + em[0].length;
          const cm = closeRe.exec(masked);
          i = cm ? cm.index + cm[0].length : masked.length;
          textStart = i;
          continue;
        }
      }

      if (c === "{" && (isJsxLike || ext === ".svelte")) {
        if (top?.kind === "tag") pushMarkupText(top.node, masked.slice(textStart, i), textStart, isHtmlTemplate);
        if (isJsxLike) {
          stack.push({ kind: "expr", parentNode: top?.kind === "tag" ? top.node : null, exprStart: i, braceDepth: 1, hadChildTag: false });
          i++;
          textStart = i;
          continue;
        }
        const end = findBalancedEnd(masked, i, "{", "}");
        const stop = end === -1 ? masked.length : end + 1;
        const body = masked.slice(i + 1, end === -1 ? masked.length : end).trim();
        if (/^#each\b/.test(body)) eachDepth++;
        else if (/^\/each\b/.test(body)) eachDepth = Math.max(0, eachDepth - 1);
        else if (top?.kind === "tag" && body && !/^[#:/@]/.test(body)) {
          top.node.ownExprs.push({ expr: body, offset: i });
        }
        i = stop;
        textStart = i;
        continue;
      }

      if (c === "<") {
        if (isJsxLike && masked.startsWith("</>", i)) {
          if (top?.kind === "tag") pushMarkupText(top.node, masked.slice(textStart, i), textStart, isHtmlTemplate);
          closeMatchingTag(stack, "", i, i + 3);
          i += 3;
          textStart = i;
          continue;
        }
        if (isJsxLike && masked[i + 1] === ">") {
          if (top?.kind === "tag") pushMarkupText(top.node, masked.slice(textStart, i), textStart, isHtmlTemplate);
          const node = createElementNode("", i, i + 2, false, "<>", top?.kind === "tag" ? top.node : null, false);
          attachNode(node);
          stack.push({ kind: "tag", node });
          i += 2;
          textStart = i;
          continue;
        }
        STICKY_TAG_RE.lastIndex = i;
        const m = STICKY_TAG_RE.exec(masked);
        if (m) {
          const gt = findTagEnd(masked, i + m[0].length);
          if (gt !== -1) {
            if (m[1]) {
              if (top?.kind === "tag") pushMarkupText(top.node, masked.slice(textStart, i), textStart, isHtmlTemplate);
              closeMatchingTag(stack, m[2].toLowerCase(), i, gt + 1);
              i = gt + 1;
              textStart = i;
              continue;
            }
            const tagName = m[2];
            const tagText = masked.slice(i, gt + 1);
            if (!isJsxLike || !isJsxTypeGeneric(tagText)) {
              if (top?.kind === "tag") pushMarkupText(top.node, masked.slice(textStart, i), textStart, isHtmlTemplate);
              const tagLow = tagName.toLowerCase();
              const isVoid = allowHtmlVoid && tagName === tagLow && HTML_VOID_TAGS.has(tagLow);
              const selfClosing = tagText.endsWith("/>") || isVoid;
              const inMap = (isHtmlTemplate && (/\bv-for\s*=/i.test(tagText) || eachDepth > 0)) || false;
              const node = createElementNode(tagName, i, gt + 1, selfClosing, tagText, top?.kind === "tag" ? top.node : null, inMap);
              attachNode(node);
              if (!selfClosing) stack.push({ kind: "tag", node });
              i = gt + 1;
              textStart = i;
              continue;
            }
          }
        }
      }
      i++;
      continue;
    }

    if (c === '"' || c === "'") {
      i = skipQuoted(masked, i, { stopOnNewline: true });
      continue;
    }
    if (c === "`") {
      i = skipTemplateLiteral(masked, i);
      continue;
    }
    if (c === "/" && isRegexStart(masked, i)) {
      i = skipRegexLiteral(masked, i);
      continue;
    }
    if (c === "{") {
      if (top?.kind === "expr") top.braceDepth++;
      i++;
      continue;
    }
    if (c === "}") {
      if (top?.kind === "expr") {
        top.braceDepth--;
        if (top.braceDepth === 0) {
          const popped = stack.pop();
          if (!popped.hadChildTag && popped.parentNode) {
            const expr = masked.slice(popped.exprStart + 1, i).trim();
            if (expr) popped.parentNode.ownExprs.push({ expr, offset: popped.exprStart });
          }
          textStart = i + 1;
        }
      }
      i++;
      continue;
    }
    if (c === "<") {
      if (i > 0 && /[A-Za-z0-9_$\])]/.test(masked[i - 1])) {
        const kw = /[A-Za-z_$][\w$]*$/.exec(masked.slice(Math.max(0, i - 16), i));
        if (!kw || !JSX_TAG_PREFIX_KEYWORDS.has(kw[0])) {
          i++;
          continue;
        }
      }
      if (masked[i + 1] === ">") {
        const parentNode = top?.kind === "expr" ? top.parentNode : null;
        const inMap = top?.kind === "expr" && hasUnclosedMapCall(masked.slice(top.exprStart + 1, i));
        if (top?.kind === "expr") top.hadChildTag = true;
        const node = createElementNode("", i, i + 2, false, "<>", parentNode, inMap);
        attachNode(node);
        stack.push({ kind: "tag", node });
        i += 2;
        textStart = i;
        continue;
      }
      STICKY_TAG_RE.lastIndex = i;
      const m = STICKY_TAG_RE.exec(masked);
      if (m && !m[1]) {
        const gt = findTagEnd(masked, i + m[0].length);
        if (gt !== -1) {
          const tagName = m[2];
          const tagText = masked.slice(i, gt + 1);
          if (!isJsxTypeGeneric(tagText)) {
            const parentNode = top?.kind === "expr" ? top.parentNode : null;
            const inMap = top?.kind === "expr" && hasUnclosedMapCall(masked.slice(top.exprStart + 1, i));
            if (top?.kind === "expr") top.hadChildTag = true;
            const tagLow = tagName.toLowerCase();
            const isVoid = allowHtmlVoid && tagName === tagLow && HTML_VOID_TAGS.has(tagLow);
            const selfClosing = tagText.endsWith("/>") || isVoid;
            const node = createElementNode(tagName, i, gt + 1, selfClosing, tagText, parentNode, inMap);
            attachNode(node);
            if (!selfClosing) stack.push({ kind: "tag", node });
            i = gt + 1;
            textStart = i;
            continue;
          }
        }
      }
    }
    i++;
  }

  while (stack.length > 0) {
    const leftover = stack.pop();
    if (leftover.kind === "tag") {
      leftover.node.closeOffset = masked.length;
      leftover.node.endOffset = masked.length;
    }
  }

  return { roots, allNodes };
}

function getNodeTokens(node) {
  if (!node.tokens) node.tokens = extractTagClasses(node.tagText);
  return node.tokens;
}

function getNodeBaseSet(node) {
  if (!node.baseSet) node.baseSet = new Set(getNodeTokens(node).map(stripVariantPrefix));
  return node.baseSet;
}

function getNodeInlineDecls(node) {
  if (node.inlineDecls) return node.inlineDecls;
  const styleAttr = /(?<![\w-])style\s*=\s*/.exec(node.tagText);
  const styleVal = styleAttr ? readAttrValue(node.tagText, styleAttr.index + styleAttr[0].length) : null;
  if (!styleVal) {
    node.inlineDecls = [];
  } else {
    node.inlineDecls =
      styleVal.kind === "quoted"
        ? parseDeclarations(styleVal.body, node.openOffset + styleVal.contentStart)
        : parseInlineStyleObject(styleVal.body, node.openOffset + styleVal.contentStart);
  }
  return node.inlineDecls;
}

function extractAttrValues(tagText, attrNames) {
  const values = [];
  const re = new RegExp(`(?<![\\w-])(?:${attrNames.join("|")})\\s*=\\s*`, "gi");
  for (const m of tagText.matchAll(re)) {
    const val = readAttrValue(tagText, m.index + m[0].length);
    if (val) values.push(val);
  }
  return values;
}

function foldTurkish(text) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0131/g, "i")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function getSubtreeText(node) {
  const parts = [];
  const walk = (n) => {
    for (const t of n.ownTexts) parts.push(t.text);
    for (const e of n.ownExprs) {
      for (const s of extractJsStringChunks(e.expr)) {
        if (s.trim()) parts.push(s.trim());
      }
    }
    for (const ch of n.children) walk(ch);
  };
  walk(node);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function getSubtreeExprs(node) {
  const exprs = [];
  const walk = (n) => {
    for (const e of n.ownExprs) exprs.push(e.expr);
    for (const ch of n.children) walk(ch);
  };
  walk(node);
  return exprs;
}

function unwrapFragments(children) {
  const out = [];
  for (const ch of children) {
    if (ch.tagName === "") out.push(...unwrapFragments(ch.children));
    else out.push(ch);
  }
  return out;
}

function hasSubtreeTag(node, predicate) {
  for (const ch of node.children) {
    if (predicate(ch) || hasSubtreeTag(ch, predicate)) return true;
  }
  return false;
}

function isInteractiveElement(node) {
  if (
    node.tagLow === "a" ||
    node.tagLow === "button" ||
    node.tagLow === "input" ||
    node.tagLow === "select" ||
    node.tagLow === "textarea" ||
    node.tagLow === "label" ||
    node.tagLow === "summary" ||
    /(?:Button|Link|Trigger|Select|Toggle|Switch|Control|Tab|MenuItem|Checkbox|Radio|Slider)$/.test(node.tagName)
  ) {
    return true;
  }
  return /\b(?:href|to|onClick|onPress|onChange|aria-haspopup|aria-expanded|tabIndex)\s*=|\btype\s*=\s*["']?(?:button|submit|reset)["']?|\brole\s*=\s*["']?(?:button|link|menuitem|tab|switch|checkbox)["']?/i.test(
    node.tagText,
  );
}

function isHeaderContainer(ancestors) {
  for (const anc of ancestors) {
    if (anc.tagLow === "footer" || anc.tagLow === "article" || anc.tagLow === "aside" || anc.tagLow === "dialog" || anc.tagLow === "table") {
      return null;
    }
  }
  for (let i = ancestors.length - 1; i >= 0; i--) {
    if (ancestors[i].tagLow === "header") return "header";
  }
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const nav = ancestors[i];
    if (nav.tagLow !== "nav") continue;
    if (ancestors.some((a) => a.tagLow === "main" || a.tagLow === "section")) return null;
    if (
      ancestors.some((a) => /\b(?:footer|legal|settings|sidebar|aside|drawer|breadcrumb|toc|tabs?|copyright)\b/i.test(a.tagText)) ||
      getNodeBaseSet(nav).has("border-t") ||
      (nav.parent && getNodeBaseSet(nav.parent).has("border-t"))
    ) {
      return null;
    }
    const baseSet = getNodeBaseSet(nav);
    const hasFixedTop = (baseSet.has("sticky") || baseSet.has("fixed")) && [...baseSet].some((b) => /^(?:top-0|inset-x-0)$/.test(b));
    const hasBottomBorder = baseSet.has("border-b");
    const hasTopBarHint = /(?:topbar|top-bar|navbar|nav-bar|header|primary[-_\s]+nav|main[-_\s]+nav)/i.test(nav.tagText);
    const hasHomeLink = hasSubtreeTag(
      nav,
      (d) =>
        (d.tagLow === "a" || d.tagName === "Link" || d.tagName === "NavLink") &&
        extractAttrValues(d.tagText, ["href", "to"]).some((v) => v.kind === "quoted" && v.body === "/"),
    );
    return hasFixedTop || hasBottomBorder || hasTopBarHint || hasHomeLink ? "nav" : null;
  }
  return null;
}

function referencesLegal(node) {
  const textCandidates = [getSubtreeText(node)];
  const exprCandidates = [...getSubtreeExprs(node)];
  for (const val of extractAttrValues(node.tagText, ["aria-label", "title"])) {
    if (val.kind === "quoted") textCandidates.push(val.body);
    else exprCandidates.push(val.body);
  }
  const foldedText = foldTurkish(textCandidates.join(" "));
  if (foldedText && LEGAL_TEXT_RE.test(foldedText)) return true;

  for (const val of extractAttrValues(node.tagText, ["href", "to"])) {
    if (val.kind === "quoted") {
      if (LEGAL_ROUTE_RE.test(val.body) && !LEGAL_SETTINGS_ROUTE_RE.test(val.body)) return true;
    } else {
      for (const chunk of extractJsStringChunks(val.body)) {
        if (LEGAL_ROUTE_RE.test(chunk) && !LEGAL_SETTINGS_ROUTE_RE.test(chunk)) return true;
      }
      if ((LEGAL_EXPR_PROP_RE.test(val.body) || LEGAL_EXPR_CONST_RE.test(val.body)) && !LEGAL_SETTINGS_PROP_RE.test(val.body)) {
        return true;
      }
    }
  }

  for (const expr of exprCandidates) {
    for (const chunk of extractJsStringChunks(expr)) {
      if (LEGAL_I18N_KEY_RE.test(chunk) && !LEGAL_SETTINGS_PROP_RE.test(chunk)) return true;
    }
  }
  return false;
}

function checkHeaderLegalLink(node, ancestors, emit) {
  const isAction =
    node.tagLow === "a" ||
    node.tagLow === "button" ||
    node.tagName === "Link" ||
    node.tagName === "NavLink" ||
    node.tagName === "Button" ||
    node.tagName === "RouterLink" ||
    node.tagName === "NuxtLink";
  if (!isAction) return;
  const container = isHeaderContainer(ancestors);
  if (!container) return;
  if (referencesLegal(node)) {
    emit(node.openOffset, "header-legal-link", "fix", `Privacy, terms, or legal link/control inside <${container}>.`, RULE_REMEDIES["header-legal-link"]);
  }
}

function isTinyDotElement(node) {
  if (node.children.length > 0 || node.ownTexts.length > 0 || node.ownExprs.length > 0) return false;
  if (node.tagLow !== "span" && node.tagLow !== "div" && node.tagLow !== "i" && node.tagLow !== "b") return false;
  const baseSet = getNodeBaseSet(node);
  const inline = getNodeInlineDecls(node);
  const hasCircleRadius =
    baseSet.has("rounded-full") ||
    inline.some((d) => d.prop === "border-radius" && (d.value.trim() === "50%" || (parseLengthPx(d.value) ?? 0) >= 999));
  if (!hasCircleRadius) return false;
  const tinyRe = /^(?:1|1\.5|2|2\.5|3|\[(?:[2-9]|1[0-2])px\])$/;
  let tinyW = false;
  let tinyH = false;
  for (const b of baseSet) {
    if (b.startsWith("size-") && tinyRe.test(b.slice(5))) {
      tinyW = true;
      tinyH = true;
    } else if (b.startsWith("w-") && tinyRe.test(b.slice(2))) tinyW = true;
    else if (b.startsWith("h-") && tinyRe.test(b.slice(2))) tinyH = true;
  }
  if (tinyW && tinyH) return true;
  const wPx = parseLengthPx(inline.find((d) => d.prop === "width")?.value);
  const hPx = parseLengthPx(inline.find((d) => d.prop === "height")?.value);
  return wPx !== null && hPx !== null && wPx > 0 && wPx <= 12 && hPx > 0 && hPx <= 12;
}

function isAboveMainHeading(pillNode, allNodes) {
  const startIdx = allNodes.indexOf(pillNode);
  if (startIdx === -1) return false;
  if (pillNode.parent) {
    for (const t of pillNode.parent.ownTexts) {
      if (t.offset >= pillNode.endOffset && t.offset - pillNode.endOffset <= 700) return false;
    }
  }
  for (let idx = startIdx + 1; idx < allNodes.length; idx++) {
    const next = allNodes[idx];
    if (next.openOffset < pillNode.endOffset) continue;
    if (next.openOffset - pillNode.endOffset > 700) return false;
    if (next.tagLow === "h1" || next.tagLow === "h2") return true;
    if (next.tagLow === "div" || next.tagLow === "") {
      if (next.ownTexts.length > 0 || next.ownExprs.length > 0 || isSurfaceCard(next)) return false;
      continue;
    }
    return false;
  }
  return false;
}

function isMonogramBox(node) {
  const baseSet = getNodeBaseSet(node);
  const isSquare =
    [...baseSet].some((b) => /^size-(?:[6-9]|10|11|12)$/.test(b)) ||
    ([...baseSet].some((b) => /^w-(?:[6-9]|10|11|12)$/.test(b)) && [...baseSet].some((b) => /^h-(?:[6-9]|10|11|12)$/.test(b)));
  if (!isSquare) return false;
  const text = getSubtreeText(node);
  return text.length > 0 && text.length <= 3;
}

function hasIconOrMarkNode(node, iconSymbols) {
  const isMark = (n) =>
    n.tagLow === "svg" ||
    n.tagLow === "img" ||
    n.tagName === "Image" ||
    iconSymbols.has(n.tagName) ||
    /(?:Logo|Brand|Mark)$/i.test(n.tagName) ||
    isMonogramBox(n);
  return isMark(node) || hasSubtreeTag(node, isMark);
}

function hasLogoMarkDescendant(node, iconSymbols) {
  return hasSubtreeTag(
    node,
    (d) =>
      d.tagLow === "img" ||
      d.tagName === "Image" ||
      /(?:Logo|Brand|Mark)$/i.test(d.tagName) ||
      ((d.tagLow === "svg" || iconSymbols.has(d.tagName)) &&
        hasSubtreeTag(node, (t) => t !== d && (getNodeBaseSet(t).has("font-semibold") || getNodeBaseSet(t).has("font-bold") || /^h[1-3]$/.test(t.tagLow)))),
  );
}

function isBrandLockupChunk(node, iconSymbols) {
  if (node.tagLow === "img" || node.tagName === "Image" || /(?:Logo|Brand|Mark)$/i.test(node.tagName)) return true;
  if (/\b(?:brand|logo)\b/i.test(node.tagText)) return true;
  if (node.tagLow === "a" || node.tagName === "Link" || node.tagName === "NavLink") {
    const isHome = extractAttrValues(node.tagText, ["href", "to"]).some((v) => v.kind === "quoted" && v.body === "/");
    if (isHome) return true;
    return hasLogoMarkDescendant(node, iconSymbols);
  }
  return hasLogoMarkDescendant(node, iconSymbols);
}

function isBesideBrandLockup(pillNode, ancestors, iconSymbols) {
  const linkAnc = [...ancestors].reverse().find((a) => a.tagLow === "a" || a.tagName === "Link" || a.tagName === "NavLink");
  if (linkAnc) {
    const isHome = extractAttrValues(linkAnc.tagText, ["href", "to"]).some((v) => v.kind === "quoted" && v.body === "/");
    if (!isHome && !/\b(?:brand|logo)\b/i.test(linkAnc.tagText) && !hasLogoMarkDescendant(linkAnc, iconSymbols)) return false;
    return hasSubtreeTag(
      linkAnc,
      (d) => d !== pillNode && !pillNode.children.includes(d) && (isBrandLockupChunk(d, iconSymbols) || d.tagLow === "svg" || iconSymbols.has(d.tagName) || d.ownTexts.length > 0),
    );
  }
  const parent = pillNode.parent;
  if (!parent || parent.tagLow === "nav") return false;
  const parentBase = getNodeBaseSet(parent);
  if (parentBase.has("justify-between") || parentBase.has("justify-end") || parentBase.has("ml-auto")) return false;
  const siblings = unwrapFragments(parent.children);
  const idx = siblings.indexOf(pillNode);
  if (idx === -1) return false;
  const neighbors = [];
  if (idx > 0) neighbors.push(siblings[idx - 1]);
  if (idx + 1 < siblings.length) neighbors.push(siblings[idx + 1]);
  for (let k = 0; k < idx; k++) {
    const sib = siblings[k];
    if (sib.tagLow === "nav" || getNodeBaseSet(sib).has("ml-auto")) return false;
    if (sib.tagLow === "button" || sib.tagName === "Button") return false;
  }
  if (neighbors.some((sib) => isBrandLockupChunk(sib, iconSymbols))) return true;
  const hasPrevMark = siblings.slice(0, idx).some((sib) => hasIconOrMarkNode(sib, iconSymbols));
  const prevSib = idx > 0 ? siblings[idx - 1] : null;
  const prevIsWordmark =
    prevSib &&
    (getNodeBaseSet(prevSib).has("font-semibold") ||
      getNodeBaseSet(prevSib).has("font-bold") ||
      getNodeBaseSet(prevSib).has("tracking-tight") ||
      /^h[1-3]$/.test(prevSib.tagLow) ||
      hasSubtreeTag(prevSib, (d) => getNodeBaseSet(d).has("font-semibold") || getNodeBaseSet(d).has("font-bold")));
  return Boolean(hasPrevMark && prevIsWordmark);
}

function checkDecorativeBrandPill(node, ancestors, allNodes, iconSymbols, emit) {
  if (!PILL_TAGS.has(node.tagLow)) return;
  if (isInteractiveElement(node)) return;
  if (hasSubtreeTag(node, (d) => isInteractiveElement(d) || /^(?:ChevronDown|ChevronsUpDown|CaretDown|ChevronUpDown|ExpandMore|KeyboardArrowDown)(?:Icon)?$/.test(d.tagName))) {
    return;
  }

  const tokens = getNodeTokens(node);
  const baseSet = getNodeBaseSet(node);
  const inline = getNodeInlineDecls(node);
  const hasExplicitNonPillRadius = [...baseSet].some((b) => /^rounded-(?:none|xs|sm|md|lg|xl|2xl|3xl)$/.test(b));
  const hasRoundedFull =
    baseSet.has("rounded-full") ||
    inline.some((d) => d.prop === "border-radius" && (parseLengthPx(d.value) ?? 0) >= 999);
  const isPillComponent = node.tagName === "Badge" || node.tagName === "Chip" || node.tagName === "Pill";
  if (!hasRoundedFull && !(isPillComponent && !hasExplicitNonPillRadius)) return;

  const text = getSubtreeText(node);
  const exprs = getSubtreeExprs(node);
  const labelOnly = text.replace(/[•\u2022]|&bull;|&#8226;/g, "").trim();
  if (!labelOnly && exprs.length === 0) return;

  const hasBullet = /[•\u2022]|&bull;|&#8226;/.test(text);
  const hasDotChild = hasSubtreeTag(node, isTinyDotElement);
  const inDisallowedEyebrowContainer = ancestors.some((a) =>
    /^(?:footer|nav|table|ul|ol|aside|dialog|a|button)$/.test(a.tagLow) ||
    /(?:Button|Link|Trigger)$/.test(a.tagName),
  );

  if (!inDisallowedEyebrowContainer && (hasDotChild || hasBullet) && isAboveMainHeading(node, allNodes)) {
    emit(node.openOffset, "decorative-brand-pill", "review", "Static decorative dot eyebrow pill above heading.", RULE_REMEDIES["decorative-brand-pill"].eyebrow);
    return;
  }

  const inHeader = ancestors.some((a) => a.tagLow === "header");
  const blockedHeaderAncestor = ancestors.some((a) =>
    /^(?:footer|article|aside|dialog|table|button)$/.test(a.tagLow) ||
    /(?:Button|Trigger|Select|Dropdown|Menu|Popover|Combobox)$/.test(a.tagName) ||
    /\b(?:onClick|onPress|aria-haspopup)\s*=|\brole\s*=\s*["']?button["']?/i.test(a.tagText),
  );
  if (!inHeader || blockedHeaderAncestor) return;

  const hasTintedBg =
    [...baseSet].some((b) => b.startsWith("bg-") && !/^bg-(?:transparent|none|white|black|background|surface|inherit|current)$/.test(b)) ||
    inline.some((d) => (d.prop === "background" || d.prop === "background-color") && !/^(?:transparent|none)$/i.test(d.value.trim())) ||
    (isPillComponent && /\b(?:color|variant)\s*=/.test(node.tagText));
  if (!hasTintedBg) return;

  if (/^(?:\d+\+?|(?:⌘|Ctrl|Alt|Shift|Meta|\^|\+|K|\/)+)$/i.test(labelOnly) && exprs.length === 0) return;
  if (isBesideBrandLockup(node, ancestors, iconSymbols)) {
    emit(node.openOffset, "decorative-brand-pill", "review", "Decorative rounded pill badge next to brand lockup in `<header>`.", RULE_REMEDIES["decorative-brand-pill"].lockup);
  }
}

function isSurfaceCard(node) {
  if (isInteractiveElement(node) || node.tagLow === "dl" || node.tagLow === "table") return false;
  if (node.tagName === "Card" || node.tagName === "CardRoot") return true;
  const baseSet = getNodeBaseSet(node);
  const inline = getNodeInlineDecls(node);
  const hasCardRadius =
    [...baseSet].some((b) => /^rounded(?:-(?:xs|sm|md|lg|xl|2xl|3xl|\[[^\]]+\]))?$/.test(b)) ||
    inline.some((d) => {
      if (d.prop !== "border-radius") return false;
      const px = parseLengthPx(d.value);
      return px !== null && px > 0 && px < 999;
    });
  if (!hasCardRadius) return false;
  const hasBorder = [...baseSet].some(
    (b) => b === "border" || (/^border-/.test(b) && !/^border-(?:0|none|collapse|separate|spacing|x|y|t|r|b|l|s|e)(?:-|$)/.test(b)),
  );
  const hasBg = [...baseSet].some(
    (b) => b.startsWith("bg-") && !/^bg-(?:transparent|none|clip-|no-repeat|cover|contain|center|fixed|local|scroll|origin-)/.test(b),
  );
  const hasShadow = [...baseSet].some((b) => /^shadow(?:-(?:2xs|xs|sm|md|lg|xl|2xl|inner|\[[^\]]+\]))?$/.test(b));
  const hasRing = [...baseSet].some((b) => /^ring(?:-(?:1|2|inset|[a-z]+(?:-\d+)?(?:\/\d+)?))?$/.test(b));
  const hasInlineSurface = inline.some((d) =>
    /^(?:border|border-color|background|background-color|box-shadow)$/.test(d.prop) && !/^(?:none|0|transparent)$/i.test(d.value.trim()),
  );
  return hasBorder || hasBg || hasShadow || hasRing || hasInlineSurface;
}

function hasCardMediaAttr(tagText) {
  if (/\b(?:icon|logo|image|media|avatar|startContent|leading|action|href|to|onClick|onPress)\s*=/i.test(tagText)) return true;
  return /<(?:svg|img|Image|[A-Z]\w*Icon)\b/.test(tagText);
}

function isVisualOrIconNode(node, iconSymbols) {
  if (
    node.tagLow === "svg" ||
    MEDIA_TAGS.has(node.tagLow) ||
    node.tagLow === "iframe" ||
    node.tagName === "Image" ||
    node.tagName === "Picture" ||
    node.tagName === "Video" ||
    /(?:Icon|Logo|Mark|Avatar|Illustration|Graphic|Chart|Sparkline|Preview|Mockup|Screenshot|Thumbnail)$/.test(node.tagName) ||
    /\.(?:icon|Icon|logo|Logo)$/.test(node.tagName) ||
    iconSymbols.has(node.tagName)
  ) {
    return true;
  }
  if (node.selfClosing && (/^[A-Z]/.test(node.tagName) || node.tagName.includes("."))) {
    const baseSet = getNodeBaseSet(node);
    const hasIconSize =
      [...baseSet].some((b) => /^size-(?:3|3\.5|4|5|6|7|8)$/.test(b)) ||
      ([...baseSet].some((b) => /^w-(?:3|3\.5|4|5|6|7|8)$/.test(b)) && [...baseSet].some((b) => /^h-(?:3|3\.5|4|5|6|7|8)$/.test(b)));
    if (hasIconSize || /\b(?:size|strokeWidth)\s*=/.test(node.tagText)) return true;
  }
  return node.ownExprs.some((e) => /(?:^|\.)(?:icon|Icon|logo|Logo|avatar|image|img)\b|\b(?:renderIcon|getIcon)\b/.test(e.expr));
}

function hasKpiReadout(node) {
  if (/^h[1-6]$/.test(node.tagLow)) return false;
  const ownText = node.ownTexts.map((t) => t.text).join(" ").trim();
  if (ownText && KPI_LITERAL_RE.test(ownText)) return true;
  const baseSet = getNodeBaseSet(node);
  const hasNumericTypography =
    baseSet.has("tabular-nums") ||
    (baseSet.has("font-mono") && [...baseSet].some((b) => /^text-(?:xl|2xl|3xl|4xl|5xl)$/.test(b)));
  if (hasNumericTypography && (/\d/.test(ownText) || node.ownExprs.length > 0)) return true;
  return node.ownExprs.some((e) => KPI_EXPR_RE.test(e.expr));
}

function hasSubtreeTextOrExpr(node) {
  if (node.ownTexts.some((t) => /[A-Za-z0-9\p{L}]/u.test(t.text)) || node.ownExprs.length > 0) return true;
  return node.children.some(hasSubtreeTextOrExpr);
}

function countCardTextBlocks(node, state) {
  if (/^(?:h[1-6]|p)$/.test(node.tagLow) || /(?:Title|Heading|Description|Subtitle)$/.test(node.tagName)) {
    if (hasSubtreeTextOrExpr(node)) {
      state.blocks++;
      if (/^h[1-6]$/.test(node.tagLow) || /(?:Title|Heading)$/.test(node.tagName)) state.hasHeadingOrBodyRole = true;
      if (node.tagLow === "p" || /(?:Description|Subtitle)$/.test(node.tagName)) state.hasHeadingOrBodyRole = true;
    }
    return;
  }
  if (node.ownTexts.some((t) => /[A-Za-z0-9\p{L}]/u.test(t.text)) || node.ownExprs.length > 0) {
    state.blocks++;
    const baseSet = getNodeBaseSet(node);
    if (baseSet.has("font-semibold") || baseSet.has("font-bold") || baseSet.has("font-medium") || baseSet.has("text-lg") || baseSet.has("text-base")) {
      state.hasHeadingOrBodyRole = true;
    }
  }
  for (const ch of node.children) countCardTextBlocks(ch, state);
}

function isTextOnlyFeatureCard(card, iconSymbols) {
  if (hasCardMediaAttr(card.tagText)) return false;
  let disqualified = false;
  const inspect = (n) => {
    if (disqualified) return;
    if (isInteractiveElement(n) || isVisualOrIconNode(n, iconSymbols) || hasKpiReadout(n)) {
      disqualified = true;
      return;
    }
    if (/^(?:table|thead|tbody|tr|td|th|dl|dt|dd|pre)$/.test(n.tagLow)) {
      disqualified = true;
      return;
    }
    for (const ch of n.children) inspect(ch);
  };
  inspect(card);
  if (disqualified) return false;
  const state = { blocks: 0, hasHeadingOrBodyRole: false };
  countCardTextBlocks(card, state);
  return state.blocks >= 2 && state.hasHeadingOrBodyRole;
}

function checkTextOnlyFeatureGrid(gridNode, iconSymbols, emit) {
  if (gridNode.tagLow === "dl" || gridNode.tagLow === "table" || gridNode.tagLow === "thead" || gridNode.tagLow === "tbody") return;
  const baseSet = getNodeBaseSet(gridNode);
  const inline = getNodeInlineDecls(gridNode);
  const isMultiColTw = [...baseSet].some((b) => /^grid-cols-(?:[2-6]|\[repeat\([2-6],)/.test(b));
  const gridColsDecl = inline.find((d) => d.prop === "grid-template-columns")?.value ?? "";
  const isMultiColInline =
    /repeat\(\s*[2-6]\s*,/i.test(gridColsDecl) || splitTopLevel(gridColsDecl, /\s/).length >= 2;
  if (!isMultiColTw && !isMultiColInline) return;

  let textOnlyCount = 0;
  let hasMapTemplate = false;
  for (const child of unwrapFragments(gridNode.children)) {
    if (!isSurfaceCard(child)) continue;
    if (isTextOnlyFeatureCard(child, iconSymbols)) {
      textOnlyCount++;
      if (child.inMap) hasMapTemplate = true;
    }
  }
  if (hasMapTemplate || textOnlyCount >= 2) {
    emit(
      gridNode.openOffset,
      "text-only-feature-grid",
      "review",
      "Multi-column grid of text-only bordered/surface cards without icons, logos, KPIs, or interactive controls.",
      RULE_REMEDIES["text-only-feature-grid"],
    );
  }
}

function isVisibleTextExpr(exprObj) {
  const expr = exprObj.expr.trim();
  if (!expr || /^(?:true|false|null|undefined)$/.test(expr)) return false;
  if (/^(?:[A-Za-z_$][\w$]*\.)?(?:icon|Icon|logo|Logo|svg|img)$/i.test(expr)) return false;
  return !/\b(?:renderIcon|getIcon)\b/.test(expr);
}

function hasSubtreeVisibleText(node) {
  if (node.tagLow === "svg" || node.tagLow === "style" || node.tagLow === "script") return false;
  if (getNodeBaseSet(node).has("sr-only")) return false;
  if (node.ownTexts.some((t) => /[A-Za-z0-9\p{L}]/u.test(t.text))) return true;
  if (node.ownExprs.some(isVisibleTextExpr)) return true;
  return node.children.some(hasSubtreeVisibleText);
}

function isInlineIconName(tagName, iconSymbols) {
  const low = tagName.toLowerCase();
  return (
    low === "svg" ||
    low === "img" ||
    tagName === "Image" ||
    tagName === "Icon" ||
    /(?:Icon|Logo|Mark)$/.test(tagName) ||
    iconSymbols.has(tagName)
  );
}

function hasInlineIconAttr(tagText, iconSymbols) {
  for (const val of extractAttrValues(tagText, ["startContent", "endContent", "leadingIcon", "trailingIcon", "icon"])) {
    if (val.kind !== "expr") continue;
    for (const m of val.body.matchAll(/<([A-Za-z][A-Za-z0-9._:-]*)(?=[\s/>])/g)) {
      if (isInlineIconName(m[1], iconSymbols)) return true;
    }
  }
  return false;
}

function hasDirectInlineIcon(controlNode, iconSymbols) {
  if (hasInlineIconAttr(controlNode.tagText, iconSymbols)) return true;
  const walk = (n) => {
    for (const ch of n.children) {
      if (isInlineIconName(ch.tagName, iconSymbols)) return true;
      if (ch.tagLow === "svg" || ch.tagLow === "style" || ch.tagLow === "script") continue;
      if (getNodeBaseSet(ch).has("sr-only")) continue;
      // Stop descending when an intermediate container owns its own visible text row.
      if (hasSubtreeVisibleText(ch)) continue;
      if (walk(ch)) return true;
    }
    return false;
  };
  return walk(controlNode);
}

function hasMultiLineCardStructure(controlNode) {
  let textBlockDivs = 0;
  let multiLine = false;
  const walk = (n) => {
    if (multiLine) return;
    if (n !== controlNode && CARD_BLOCK_TAGS.has(n.tagLow)) {
      multiLine = true;
      return;
    }
    if (n !== controlNode && n.tagLow === "div") {
      const nBase = getNodeBaseSet(n);
      if ((nBase.has("flex-col") || nBase.has("flex-col-reverse")) && hasSubtreeVisibleText(n)) {
        multiLine = true;
        return;
      }
      const hasDirectDivText =
        n.ownTexts.some((t) => /[A-Za-z0-9\p{L}]/u.test(t.text)) ||
        n.ownExprs.some(isVisibleTextExpr) ||
        n.children.some((ch) => ch.tagLow !== "div" && hasSubtreeVisibleText(ch));
      if (hasDirectDivText) {
        textBlockDivs++;
        if (textBlockDivs >= 2) {
          multiLine = true;
          return;
        }
      }
    }
    for (const ch of n.children) walk(ch);
  };
  walk(controlNode);
  return multiLine;
}

function isListRow(node) {
  return node.tagLow === "li" || node.tagLow === "tr" || /\srole\s*=\s*["'](?:row|listitem)["']/i.test(node.tagText);
}

function hidesRowActions(node) {
  if (isMenuOrPopoverBody(node) || /^(?:nav|menu|details|dialog)$/.test(node.tagLow)) return true;
  if (/\shidden(?:\s*=\s*(?:["'][^"']*["']|\{\s*true\s*\}|hidden\b)|(?=\s*(?:[/>]|[\w-]+\b)))/i.test(node.tagText)) return true;
  const tokens = extractTagClasses(node.tagText, TW_TOKEN_RE, true);
  return tokens.some((t) => ["hidden", "invisible", "opacity-0", "sr-only"].includes(t)) &&
    !tokens.some((t) => /^(?:sm|md|lg|xl|2xl):(?:flex|inline-flex|block|inline|grid|visible|opacity-100)$/.test(t));
}

function checkRowActions(row, iconSymbols, emit) {
  let buttons = 0;
  let labeled = 0;
  let namedIcons = 0;
  let links = 0;
  const visit = (node) => {
    if (isListRow(node) || hidesRowActions(node)) return;
    if (/\srole\s*=\s*["'](?:navigation|checkbox|switch|radio|tab)["']/i.test(node.tagText)) return;
    if (isButtonControl(node) || node.tagName.endsWith("Button") || getNodeBaseSet(node).has("button")) {
      buttons++;
      if (hasVisibleButtonText(node)) labeled++;
      else if (
        (extractAttrValues(node.tagText, ["aria-label", "aria-labelledby"]).some((v) => v.kind === "expr" ? hasMeaningfulButtonExpr(v.body) : v.body.trim()) ||
          hasSubtreeTag(node, (child) => (getNodeBaseSet(child).has("sr-only") || getNodeBaseSet(child).has("visually-hidden")) && hasVisibleButtonText(child))) &&
        (node.tagName.endsWith("IconButton") || hasDirectInlineIcon(node, iconSymbols))
      ) namedIcons++;
    } else if (node.tagLow === "a" || node.tagName.endsWith("Link")) {
      links++;
    } else {
      node.children.forEach(visit);
    }
  };
  row.children.forEach(visit);
  if (buttons <= 2 && buttons === namedIcons) return;
  if (labeled >= 2 || buttons >= 3 || (buttons >= 2 && links >= 1)) {
    emit(row.openOffset, "crowded-row-actions", "review",
      "Several controls share a list row. Check whether each needs to be visible on every item.",
      RULE_REMEDIES["crowded-row-actions"]);
  }
}

function checkUnalignedFlexControl(node, iconSymbols, emit) {
  if (!INLINE_CONTROL_TAGS.has(node.tagLow) && !INLINE_CONTROL_COMPONENTS.has(node.tagName)) return;
  const baseSet = getNodeBaseSet(node);
  if (!baseSet.has("flex") && !baseSet.has("inline-flex")) return;
  if (
    baseSet.has("flex-col") ||
    baseSet.has("flex-col-reverse") ||
    baseSet.has("items-center") ||
    baseSet.has("place-items-center")
  ) {
    return;
  }
  const inline = getNodeInlineDecls(node);
  if (inline.some((d) => d.prop === "flex-direction" && /^column(?:-reverse)?$/i.test(d.value))) return;
  if (inline.some((d) => (d.prop === "align-items" || d.prop === "place-items") && /\bcenter\b/i.test(d.value))) {
    return;
  }
  if (hasMultiLineCardStructure(node)) return;
  if (!hasDirectInlineIcon(node, iconSymbols)) return;
  if (!hasSubtreeVisibleText(node)) return;

  emit(
    node.openOffset,
    "unaligned-inline-icon",
    "review",
    `Horizontal flex <${node.tagName}> pairs an icon with text without \`items-center\`.`,
    RULE_REMEDIES["unaligned-inline-icon"],
  );
}

function isChromeDisqualifiedNode(node, { allowFooter = false } = {}) {
  if (!allowFooter && node.tagLow === "footer") return true;
  return NON_CHROME_BLOCK_TAGS.has(node.tagLow) || NON_CHROME_COMPONENT_RE.test(node.tagName);
}

function isTriggerContainer(node) {
  return AVATAR_TRIGGER_TAG_RE.test(node.tagName) || AVATAR_TRIGGER_SUFFIX_RE.test(node.tagName);
}

function isAvatarTriggerWrapper(node) {
  if (!node.tagName) return false;
  if (node.tagLow === "button" || node.tagLow === "a" || node.tagLow === "summary") return true;
  if (isTriggerContainer(node)) return true;
  return INTERACTIVE_PROP_RE.test(node.tagText);
}

function isMenuOrPopoverBody(node) {
  if (/\brole\s*=\s*["']?(?:menu|listbox|dialog|menuitem)["']?/i.test(node.tagText)) return true;
  return MENU_OR_POPOVER_BODY_TAG_RE.test(node.tagName) || MENU_OR_POPOVER_COMPOUND_RE.test(node.tagName);
}

function isMenuOrPopoverWrapper(node) {
  return MENU_OR_POPOVER_WRAPPER_RE.test(node.tagName);
}

function isAvatarComponent(node) {
  if (!node.tagName) return false;
  if (node.tagLow === "avatar") return true;
  if (/^\w*Avatar$/.test(node.tagName) || /^\w*Avatar\.Root$/.test(node.tagName)) return true;
  return /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-avatar$/.test(node.tagName);
}

function hasAvatarIndicatorNode(node) {
  if (isAvatarComponent(node)) return true;
  if (getNodeTokens(node).some((tok) => /(?:^|[-_])avatar(?:$|[-_])/i.test(stripVariantPrefix(tok)))) return true;
  for (const val of extractAttrValues(node.tagText, ["class", "className"])) {
    if (val.kind === "expr" && /\b(?:[a-z]+[-_]?)*avatar\b|\.\w*avatar\b/i.test(val.body)) return true;
  }
  return node.tagLow === "img" && /\bavatar/i.test(node.tagText);
}

function isButtonControl(node) {
  if (node.tagLow === "button") return true;
  if (/(?:^|\.)(?:Button|IconButton)$/.test(node.tagName) && !/^(?:Menu|Dropdown|DropdownMenu|Popover)\./.test(node.tagName)) {
    return true;
  }
  if (/\brole\s*=\s*["']?button["']?/i.test(node.tagText)) return true;
  if (node.tagLow === "a" || /^(?:Link|NavLink|RouterLink|NuxtLink)$/.test(node.tagName)) {
    return extractAttrValues(node.tagText, ["href", "to"]).some((v) =>
      v.kind === "quoted" ? /\/(?:log[-_]?out|sign[-_]?out)\b/i.test(v.body) : /\b(?:logout|signOut|logOut)\b/.test(v.body),
    );
  }
  return false;
}

function isHiddenTextNode(node, classes = getNodeBaseSet(node)) {
  if (node.tagLow === "svg" || node.tagLow === "title") return true;
  if (/\baria-hidden\s*=\s*(?:["']true["']|\{\s*true\s*\}|(?![\w=-]))/i.test(node.tagText)) return true;
  return classes.has("sr-only") || classes.has("visually-hidden");
}

function hasMeaningfulButtonExpr(expr) {
  const trimmed = expr.trim();
  if (!trimmed || /^(?:null|undefined|false|true|""|''|``)$/.test(trimmed)) return false;
  const chunks = extractJsStringChunks(trimmed);
  if (chunks.length > 0 && chunks.every((c) => !/[\p{L}\d]/u.test(c)) && /^(?:["'][^"']*["']|`[^`]*`)$/.test(trimmed)) {
    return false;
  }
  return !/^(?:icon|Icon|logoutIcon)$/i.test(trimmed);
}

function hasVisibleButtonText(node, isHidden = isHiddenTextNode) {
  if (node.selfClosing) {
    return extractAttrValues(node.tagText, ["label", "text", "children"]).some((v) =>
      v.kind === "quoted" ? /[\p{L}\d]/u.test(v.body) : hasMeaningfulButtonExpr(v.body),
    );
  }
  const walk = (n) => {
    if (n !== node && isHidden(n)) return false;
    if (n.ownTexts.some((t) => /[\p{L}\d]/u.test(t.text))) return true;
    if (n.ownExprs.some((e) => hasMeaningfulButtonExpr(e.expr))) return true;
    return n.children.some(walk);
  };
  return walk(node);
}

const BREAKPOINT_PREFIXES = ["", "sm:", "md:", "lg:", "xl:", "2xl:"];
const CONTAINER_STEP_INDEX = new Map(["3xs", "2xs", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl"].map((s, i) => [s, i]));
const CONTAINER_VARIANT_RE = /^@(3xs|2xs|xs|sm|md|lg|xl|[2-7]xl)(\/[\w-]+)?:$/;

function cascadeSingleVariant(variant) {
  if (!variant) return [""];
  const bpIndex = BREAKPOINT_PREFIXES.indexOf(variant);
  if (bpIndex > 0) return BREAKPOINT_PREFIXES.slice(0, bpIndex + 1);
  const cq = CONTAINER_VARIANT_RE.exec(variant);
  if (cq) {
    const step = CONTAINER_STEP_INDEX.get(cq[1]);
    const suffix = cq[2] || "";
    const out = [""];
    for (const [name, idx] of CONTAINER_STEP_INDEX) {
      if (idx <= step) out.push(`@${name}${suffix}:`);
    }
    return out;
  }
  return ["", variant];
}

function cascadeLabelBoxVariants(state) {
  if (!state) return [""];
  const out = [""];
  const seen = new Set(out);
  for (const part of state.split("|")) {
    for (const layer of cascadeSingleVariant(part)) {
      if (!seen.has(layer)) {
        seen.add(layer);
        out.push(layer);
      }
    }
  }
  return out;
}

function expandLabelBoxStates(variants) {
  const viewports = [""];
  const containers = new Map();
  const others = [];
  for (const variant of variants) {
    if (!variant) continue;
    if (BREAKPOINT_PREFIXES.includes(variant)) {
      if (!viewports.includes(variant)) viewports.push(variant);
      continue;
    }
    const cq = CONTAINER_VARIANT_RE.exec(variant);
    if (cq) {
      const name = cq[2] || "";
      let group = containers.get(name);
      if (!group) containers.set(name, group = [""]);
      if (!group.includes(variant)) group.push(variant);
      continue;
    }
    others.push(variant);
  }
  let states = viewports;
  for (const group of containers.values()) {
    const next = [];
    for (const prefix of states) {
      for (const part of group) {
        next.push([prefix, part].filter(Boolean).join("|"));
        if (next.length >= 64) break;
      }
      if (next.length >= 64) break;
    }
    states = next;
  }
  const result = [...new Set(states)];
  for (const other of others) {
    if (!result.includes(other)) result.push(other);
  }
  return result;
}

function labelBoxUtilityRank(base) {
  if (base.startsWith("w-") || base.startsWith("px-")) return 1;
  if (/^p[se]-/.test(base)) return 2;
  if (/^p[lr]-/.test(base)) return 3;
  return 0;
}

const LABEL_BOX_TOKEN_RE = /^[@A-Za-z0-9_.:/\-\[\]#%,()!]+$/;
const LABEL_BOX_DISPLAY_RE = /^(?:hidden|block|inline|inline-block|contents|flex|inline-flex|grid|inline-grid|flow-root|list-item|table(?:-[\w-]+)?)$/;
const LABEL_BOX_SR_RE = /^(?:not-)?sr-only$/;
const LABEL_BOX_WIDTH_RE = /^(?:w|size)-/;
const LABEL_BOX_CLASS_GROUPS = [
  LABEL_BOX_DISPLAY_RE,
  LABEL_BOX_SR_RE,
  LABEL_BOX_WIDTH_RE,
  /^max-w-/,
  /^flex-(?:row|col)(?:-reverse)?$/,
  /^items-(?:center|start|end|baseline|stretch)$/,
  /^overflow-(?![xy]-)/,
  /^overflow-x-/,
];

function labelBoxTokens(node) {
  return node.labelBoxTokens ??= extractTagClasses(node.tagText, LABEL_BOX_TOKEN_RE).map((token) => {
    const base = stripVariantPrefix(token);
    return {base, variant: token.slice(0, token.length - base.length)};
  });
}

function labelBoxVariants(nodes) {
  return new Set(["", ...nodes.flatMap((node) => labelBoxTokens(node).map(({variant}) => variant))]);
}

function labelBoxVisibilityVariants(node) {
  if (node.labelBoxVisibilityVariants) return node.labelBoxVisibilityVariants;
  const variants = new Set();
  for (const child of node.children) {
    for (const {base, variant} of labelBoxTokens(child)) {
      if (variant && (LABEL_BOX_DISPLAY_RE.test(base) || LABEL_BOX_SR_RE.test(base))) variants.add(variant);
    }
    for (const variant of labelBoxVisibilityVariants(child)) variants.add(variant);
  }
  return node.labelBoxVisibilityVariants = variants;
}

function labelBoxClasses(node, variant) {
  const cache = node.labelBoxClasses ??= new Map();
  if (cache.has(variant)) return cache.get(variant);
  const tokens = labelBoxTokens(node);
  const active = new Map();
  for (const layer of cascadeLabelBoxVariants(variant)) {
    const layerTokens = tokens.filter(({variant: prefix}) => prefix === layer)
      .sort((a, b) => labelBoxUtilityRank(a.base) - labelBoxUtilityRank(b.base));
    for (const {base} of layerTokens) {
      const key = LABEL_BOX_CLASS_GROUPS.find((group) => group.test(base)) ?? base;
      active.delete(key);
      active.set(key, base);
    }
  }
  const classes = new Set(active.values());
  cache.set(variant, classes);
  return classes;
}

function labelBoxLength(value) {
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value) * 4;
  return value.startsWith("[") && value.endsWith("]") ? parseLengthPx(value.slice(1, -1)) : null;
}

function labelBoxControl(node, rail = false) {
  const roles = rail ? ["tab"] : ["tab", "menuitem", "option"];
  return /^(?:button|a)$/.test(node.tagLow) || node.tagName === "Link" ||
    extractAttrValues(node.tagText, ["role"]).some((value) => roles.includes(value.body.trim().replace(/^['"]|['"]$/g, "")));
}

function labelBoxHidden(node, variant) {
  const classes = labelBoxClasses(node, variant);
  return isHiddenTextNode(node, classes) || classes.has("hidden");
}

function staticControlLabel(node, variant) {
  if (labelBoxHidden(node, variant)) return "";
  const literal = (expr) => /^(?:"([^"]*)"|'([^']*)'|`([^`$]*)`)$/.exec(expr.trim())?.slice(1).find((part) => part !== undefined);
  const parts = node.selfClosing
    ? extractAttrValues(node.tagText, ["label", "text", "children"]).map((value) => value.kind === "quoted" ? value.body : literal(value.body))
    : [...node.ownTexts.map((part) => part.text), ...node.ownExprs.map((part) => literal(part.expr)),
      ...node.children.map((child) => staticControlLabel(child, variant))];
  return parts.some((part) => part === undefined) ? undefined : parts.join("").replace(/\s+/g, " ").trim();
}

function labelBoxPadding(classes, inline) {
  const sides = [0, 0];
  for (const token of classes) {
    const match = /^(p|px|ps|pe|pl|pr)-(.+)$/.exec(token);
    if (!match) continue;
    const [, prefix, value] = match;
    const px = labelBoxLength(value);
    if (px === null) continue;
    if (prefix !== "pe" && prefix !== "pr") sides[0] = px;
    if (prefix !== "ps" && prefix !== "pl") sides[1] = px;
  }
  for (const { prop, value } of inline) {
    const values = value.trim().split(/\s+/).map(parseLengthPx);
    if (prop === "padding") {
      sides[0] = values[3] ?? values[1] ?? values[0] ?? sides[0];
      sides[1] = values[1] ?? values[0] ?? sides[1];
    } else if (prop === "padding-inline") {
      sides[0] = values[0] ?? sides[0];
      sides[1] = values[1] ?? values[0] ?? sides[1];
    } else if (prop === "padding-left" || prop === "padding-inline-start") {
      sides[0] = values[0] ?? sides[0];
    } else if (prop === "padding-right" || prop === "padding-inline-end") {
      sides[1] = values[0] ?? sides[1];
    }
  }
  return sides[0] + sides[1];
}

function hasLabelBoxWidth(classes, inline) {
  return [...classes].some((token) => /^(?:(?:max-)?w|size)-(?!auto$|none$).+/.test(token)) ||
    inline.some(({ prop, value }) => /^(?:max-)?width$/.test(prop) && !/^(?:auto|none)$/.test(value));
}

function hasLabelBoxTruncate(classes) {
  return classes.has("truncate") || ["text-ellipsis", "overflow-hidden", "whitespace-nowrap"].every((token) => classes.has(token));
}

function truncateDescendants(node) {
  if (node._truncDescendants) return node._truncDescendants;
  const list = [];
  for (const ch of node.children) {
    if (labelBoxTokens(ch).some(({base}) => base === "truncate" || base === "text-ellipsis")) list.push(ch);
    list.push(...truncateDescendants(ch));
  }
  node._truncDescendants = list;
  return list;
}

function checkTightLabelBox(node, ancestors, emit) {
  const report = (variant, problem) =>
    emit(node.openOffset, "tight-label-box", "review", problem, RULE_REMEDIES["tight-label-box"][variant]);
  const rail = CHROME_TAGS.has(node.tagLow);
  const control = labelBoxControl(node);
  const inline = getNodeInlineDecls(node);
  if ((rail || control) && hasLabelBoxWidth(new Set(labelBoxTokens(node).map(({base}) => base)), inline)) {
    const variants = labelBoxVariants([node]);
    for (const variant of labelBoxVisibilityVariants(node)) variants.add(variant);
    for (const variant of expandLabelBoxStates(variants)) {
      const classes = labelBoxClasses(node, variant);
      const widths = [["width", LABEL_BOX_WIDTH_RE], ["max-width", /^max-w-/]].map(([prop, pattern]) => {
        const decl = inline.findLast((item) => item.prop === prop);
        if (decl) return parseLengthPx(decl.value);
        const token = [...classes].find((value) => pattern.test(value));
        return token ? labelBoxLength(token.replace(pattern, "")) : null;
      });
      const width = Math.min(...widths.filter((px) => px > 0));
      if (!Number.isFinite(width) || labelBoxHidden(node, variant)) continue;
      const narrow = width >= 32 && width <= 84;
      const hidden = (child) => labelBoxHidden(child, variant);
      if (rail && narrow) {
        const hasLabel = (parent) => parent.children.some((child) => !hidden(child) &&
          ((labelBoxControl(child, true) && !hasExplicitIsIconOnly(child.tagText) && hasVisibleButtonText(child, hidden)) || hasLabel(child)));
        if (hasLabel(node)) return report("rail", `A ${width}px navigation rail contains visible control labels.`);
      }
      if (!control || hasExplicitIsIconOnly(node.tagText) || !hasVisibleButtonText(node, hidden)) continue;
      const square = [...classes].some((token) => /^size-(?!auto$)/.test(token) || (/^w-(?!auto$)/.test(token) && classes.has("h-" + token.slice(2))));
      const label = staticControlLabel(node, variant);
      if (label && /^[\p{Lu}\d/+\-×✕?<>]{1,4}$/u.test(label) && /[\p{Lu}\d?×✕]/u.test(label)) continue;
      if (square && hasSubtreeTag(node, hasAvatarIndicatorNode)) continue;
      const available = width - labelBoxPadding(classes, inline);
      if (narrow || (label && [...label].reduce((px, ch) => px + (/\s/u.test(ch) ? 4 : /\p{Script=Han}|\p{Script=Hangul}|\p{Script=Hiragana}|\p{Script=Katakana}/u.test(ch) ? 14 : /[ilI1.,'’]/u.test(ch) ? 4 : 7), 0) > available)) {
        return report("control", `A visible control label may not fit the ${width}px width.`);
      }
    }
  }

  const parent = ancestors.at(-1);
  if (!parent) return;
  const variants = labelBoxVariants([node, parent]);
  const growing = labelBoxTokens(node).some(({base}) => ["flex-1", "grow", "flex-auto"].includes(base));
  const truncNodes = growing ? truncateDescendants(node) : [];
  if (truncNodes.length) {
    for (const child of truncNodes) {
      for (const variant of labelBoxVariants([child])) variants.add(variant);
    }
  }
  for (const variant of expandLabelBoxStates(variants)) {
    const classes = labelBoxClasses(node, variant);
    const parentClasses = labelBoxClasses(parent, variant);
    const column = parentClasses.has("flex-col") || parentClasses.has("flex-col-reverse");
    if (hasLabelBoxWidth(classes, inline)) continue;
    if (hasLabelBoxTruncate(classes) && column &&
      ["items-center", "items-start", "items-end", "items-baseline"].some((token) => parentClasses.has(token)) &&
      !classes.has("self-stretch")) {
      return report("truncateCol", "A truncating label in a non-stretch flex column has no width bound.");
    }
    if ((parentClasses.has("flex") || parentClasses.has("inline-flex")) && !column &&
      ["flex-1", "grow", "flex-auto"].some((token) => classes.has(token)) &&
      !["min-w-0", "overflow-hidden", "overflow-x-hidden"].some((token) => classes.has(token)) &&
      truncNodes.some((child) => hasLabelBoxTruncate(labelBoxClasses(child, variant)))) {
      return report("truncateFlex", "A growing flex child can keep a nested truncating label from shrinking.");
    }
  }
}

function hasLogoutIconSignal(node) {
  if (LOGOUT_ICON_TAG_RE.test(node.tagName)) return true;
  for (const val of extractAttrValues(node.tagText, ["name", "icon", "id", "type"])) {
    if (val.kind === "quoted" && LOGOUT_ICON_NAME_RE.test(val.body.trim())) return true;
    if (val.kind === "expr" && extractJsStringChunks(val.body).some((c) => LOGOUT_ICON_NAME_RE.test(c.trim()))) return true;
  }
  return getNodeTokens(node).some((tok) =>
    /(?:^|[-_])(?:log[-_]?out|sign[-_]?out|logout|signout)(?:$|[-_])/i.test(stripVariantPrefix(tok)),
  );
}

function hasExplicitIsIconOnly(tagText) {
  const m = /\bisIconOnly(?:\s*=\s*(?:\{([^}]*)\}|["']([^"']*)["']))?(?=[\s/>])/i.exec(tagText);
  if (!m) return false;
  const raw = (m[1] ?? m[2] ?? "").trim().toLowerCase();
  return raw !== "false";
}

function isIconOnlyLogoutButton(btn) {
  if (!isButtonControl(btn)) return false;
  const iconOnlyProp = hasExplicitIsIconOnly(btn.tagText);
  if (!iconOnlyProp && hasVisibleButtonText(btn)) return false;

  const hasLabelMatch = extractAttrValues(btn.tagText, ["aria-label", "title", "tooltip", "data-tooltip"]).some((v) => {
    if (v.kind === "quoted") return LOGOUT_LABEL_RE.test(foldTurkish(v.body));
    return LOGOUT_EXPR_RE.test(v.body) || extractJsStringChunks(v.body).some((c) => LOGOUT_LABEL_RE.test(foldTurkish(c)));
  });

  const hasHiddenLogoutLabel = hasSubtreeTag(btn, (d) => {
    if (d.tagLow !== "title" && !isHiddenTextNode(d)) return false;
    const text = d.ownTexts.map((t) => t.text).join(" ").trim();
    return Boolean(text && LOGOUT_LABEL_RE.test(foldTurkish(text)));
  });

  const hasLogoutIconInTag =
    /<(?:LogOut|Logout|SignOut)\w*\b/i.test(btn.tagText) ||
    extractAttrValues(btn.tagText, ["icon", "name"]).some((v) =>
      v.kind === "quoted" ? LOGOUT_ICON_NAME_RE.test(v.body.trim()) : LOGOUT_ICON_TAG_RE.test(v.body),
    );

  const hasLogoutIconDescendant = hasSubtreeTag(btn, hasLogoutIconSignal);
  if (hasLabelMatch || hasHiddenLogoutLabel || hasLogoutIconInTag || hasLogoutIconDescendant) return true;

  const hasAnyIconChild =
    iconOnlyProp ||
    /\b(?:icon|startContent|endContent)\s*=/.test(btn.tagText) ||
    hasSubtreeTag(btn, (d) => d.tagLow === "svg" || /(?:Icon|^i$)$/i.test(d.tagName));
  if (!hasAnyIconChild) return false;

  return extractAttrValues(btn.tagText, ["onClick", "onPress", "href", "to"]).some((v) =>
    v.kind === "quoted" ? /\/(?:log[-_]?out|sign[-_]?out)\b/i.test(v.body) : LOGOUT_EXPR_RE.test(v.body),
  );
}

function isInsideMenuBodyPath(node, ancestors) {
  for (let i = 0; i < ancestors.length; i++) {
    const anc = ancestors[i];
    if (isMenuOrPopoverBody(anc)) return true;
    if (isMenuOrPopoverWrapper(anc)) {
      const next = ancestors[i + 1] ?? node;
      if (!isTriggerContainer(next) && !isButtonControl(next) && next.tagLow !== "a") return true;
    }
  }
  return false;
}

function collectTriggerChildren(menuWrapperNode, out = []) {
  for (const ch of menuWrapperNode.children) {
    if (ch.tagName === "") collectTriggerChildren(ch, out);
    else if (isTriggerContainer(ch) || isButtonControl(ch) || ch.tagLow === "a") out.push(ch);
  }
  return out;
}

function walkChromeForAccountPatterns(chromeNode, emit) {
  let hasAvatar = false;
  const logoutButtons = [];

  const visit = (node, ancestorsInChrome, inForm, inMenuOrPopover) => {
    if (node !== chromeNode && isChromeDisqualifiedNode(node, { allowFooter: true })) return;
    if (isMenuOrPopoverBody(node)) return;

    const menuWrapper = isMenuOrPopoverWrapper(node);
    const nextInForm = inForm || node.tagLow === "form";
    const nextInMenu = inMenuOrPopover || menuWrapper;

    if (node !== chromeNode && !nextInForm) {
      if (hasAvatarIndicatorNode(node)) hasAvatar = true;
      if (isAvatarComponent(node)) {
        const hasInteractiveSelf =
          INTERACTIVE_PROP_RE.test(node.tagText) ||
          /\bas\s*=\s*(?:["'](?:button|a)["']|\{\s*(?:Link|NavLink|Button)\s*\})/i.test(node.tagText);
        if (!hasInteractiveSelf && !ancestorsInChrome.some(isAvatarTriggerWrapper)) {
          emit(
            node.openOffset,
            "detached-account-logout",
            "review",
            `Non-interactive <${node.tagName}> in <${chromeNode.tagLow}> does not open an account menu.`,
            RULE_REMEDIES["detached-account-logout"].avatar,
          );
        }
      }
    }

    if (node !== chromeNode && !nextInMenu && isIconOnlyLogoutButton(node)) {
      logoutButtons.push(node);
    }

    ancestorsInChrome.push(node);
    const nextChildren = menuWrapper ? collectTriggerChildren(node) : node.children;
    for (const ch of nextChildren) {
      visit(ch, ancestorsInChrome, nextInForm, nextInMenu);
    }
    ancestorsInChrome.pop();
  };

  visit(chromeNode, [], false, false);

  if (hasAvatar && logoutButtons.length > 0) {
    for (const btn of logoutButtons) {
      emit(
        btn.openOffset,
        "detached-account-logout",
        "review",
        `Detached icon-only logout button paired with an avatar inside <${chromeNode.tagLow}>.`,
        RULE_REMEDIES["detached-account-logout"].logout,
      );
    }
  }
}

function countNewlinesInSpan(text, from, to) {
  let count = 0;
  for (let i = from; i < to; i++) {
    if (text[i] === "\n") count++;
  }
  return count;
}

function subtreeHasAvatarOutsideMenu(container) {
  const walk = (n) => {
    if (isChromeDisqualifiedNode(n, { allowFooter: false }) || n.tagLow === "form" || isMenuOrPopoverBody(n)) return false;
    if (n !== container && hasAvatarIndicatorNode(n)) return true;
    const menuWrapper = isMenuOrPopoverWrapper(n);
    const nextChildren = menuWrapper ? collectTriggerChildren(n) : n.children;
    for (const ch of nextChildren) {
      if (walk(ch)) return true;
    }
    return false;
  };
  return walk(container);
}

function subtreeHasLayoutRegion(container) {
  return hasSubtreeTag(
    container,
    (d) => d.tagLow === "main" || d.tagLow === "body" || d.tagLow === "html" || isChromeDisqualifiedNode(d, { allowFooter: false }),
  );
}

function checkDetachedAccountLogout(roots, masked, emit) {
  const chromeRoots = [];
  const collectChrome = (node, ancestors) => {
    if (isChromeDisqualifiedNode(node, { allowFooter: false }) || node.tagLow === "form") return;
    if (CHROME_TAGS.has(node.tagLow)) {
      if (!isMenuOrPopoverBody(node) && !isInsideMenuBodyPath(node, ancestors)) {
        chromeRoots.push(node);
      }
      return;
    }
    ancestors.push(node);
    for (const ch of node.children) collectChrome(ch, ancestors);
    ancestors.pop();
  };
  for (const root of roots) collectChrome(root, []);
  for (const chromeNode of chromeRoots) walkChromeForAccountPatterns(chromeNode, emit);

  // Tight parent container fallback outside <header>, <aside>, or <nav>.
  const scanTightLogout = (node, ancestors) => {
    if (CHROME_TAGS.has(node.tagLow) || isChromeDisqualifiedNode(node, { allowFooter: false })) return;
    if (isMenuOrPopoverBody(node) || isMenuOrPopoverWrapper(node)) return;
    if (isIconOnlyLogoutButton(node)) {
      let hops = 0;
      for (let i = ancestors.length - 1; i >= 0 && hops < 3; i--) {
        const anc = ancestors[i];
        if (!anc.tagName) continue;
        if (anc.tagLow === "main" || anc.tagLow === "body" || anc.tagLow === "html") break;
        if (isChromeDisqualifiedNode(anc, { allowFooter: false }) || isMenuOrPopoverBody(anc) || isMenuOrPopoverWrapper(anc)) break;
        hops++;
        if (anc.endOffset > anc.openOffset && countNewlinesInSpan(masked, anc.openOffset, anc.endOffset) > 25) break;
        if (subtreeHasLayoutRegion(anc)) break;
        if (subtreeHasAvatarOutsideMenu(anc)) {
          emit(
            node.openOffset,
            "detached-account-logout",
            "review",
            "Detached icon-only logout button paired with an avatar.",
            RULE_REMEDIES["detached-account-logout"].logout,
          );
          break;
        }
      }
    }
    ancestors.push(node);
    for (const ch of node.children) scanTightLogout(ch, ancestors);
    ancestors.pop();
  };
  for (const root of roots) scanTightLogout(root, []);
}

function scanMarkupStructure(masked, ext, ruleFilter, emit) {
  if (!masked.includes("<")) return;
  const on = (rule) => !ruleFilter || ruleFilter.has(rule);
  const { roots, allNodes } = parseMarkupElements(masked, ext);
  if (allNodes.length === 0) return;
  const iconSymbols = extractIconSymbols(masked);
  const ancestors = [];
  const walk = (node, hiddenAbove = false) => {
    const hidden = hiddenAbove || (on("crowded-row-actions") && hidesRowActions(node));
    if (on("header-legal-link")) checkHeaderLegalLink(node, ancestors, emit);
    if (on("decorative-brand-pill")) checkDecorativeBrandPill(node, ancestors, allNodes, iconSymbols, emit);
    if (on("text-only-feature-grid")) checkTextOnlyFeatureGrid(node, iconSymbols, emit);
    if (on("crowded-row-actions") && isListRow(node) && !hidden && !isInsideMenuBodyPath(node, ancestors)) {
      checkRowActions(node, iconSymbols, emit);
    }
    if (on("unaligned-inline-icon")) checkUnalignedFlexControl(node, iconSymbols, emit);
    if (on("tight-label-box")) checkTightLabelBox(node, ancestors, emit);
    ancestors.push(node);
    for (const ch of node.children) walk(ch, hidden);
    ancestors.pop();
  };
  for (const root of roots) walk(root);
  if (on("detached-account-logout")) checkDetachedAccountLogout(roots, masked, emit);
}

function checkFile(file, src, ruleFilter, findings) {
  if (isMinifiedSource(src)) return findings;
  const ext = path.extname(file).toLowerCase();
  const navLinks = MARKUP_EXTS.has(ext) && /<nav[\s>]/i.test(src) ? new Set() : null;
  const masked = maskSource(src, ext, navLinks);
  const seen = new Set();
  let lineStarts = null;

  const emit = (offset, rule, confidence, problem, remedy) => {
    if (ruleFilter && !ruleFilter.has(rule)) return;
    lineStarts ??= buildLineStarts(src);
    const line = lineFromStarts(lineStarts, offset);
    if (isIgnoredByComment(src, lineStarts, line, rule)) return;
    const key = `${line}:${rule}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({
      file,
      line,
      rule,
      confidence,
      snippet: normalizeSnippet(getLineText(src, lineStarts, line)),
      problem,
      suggestion: remedy.suggestion,
      example: remedy.example,
    });
  };

  for (const segment of getCssSegments(masked, ext)) {
    for (const block of parseCssBlocks(segment.text, segment.offset, { includeTopLevel: segment.includeTopLevel })) {
      checkDeclarations(block.decls, { selector: block.selector }, emit);
    }
  }

  if (MARKUP_EXTS.has(ext)) {
    scanMarkupTags(masked, ext, navLinks, emit);
    if (!ruleFilter || [...STRUCTURAL_RULES].some((r) => ruleFilter.has(r))) {
      scanMarkupStructure(masked, ext, ruleFilter, emit);
    }
  }
  if (ext === ".swift") checkSwiftFile(masked, emit);
  if (ext === ".svg") checkSvgFile(masked, emit);

  return findings;
}

function isAuditableFileName(name, includeTests) {
  if (!CODE_EXTS.has(path.extname(name).toLowerCase()) || name.includes(".min.") || name.endsWith(".d.ts")) return false;
  return includeTests || !TEST_FILE_RE.test(name);
}

function collectFiles(root, includeTests) {
  const stat = fs.statSync(root);
  if (stat.isFile()) {
    return isAuditableFileName(path.basename(root), includeTests) && stat.size <= MAX_FILE_BYTES ? [path.resolve(root)] : [];
  }
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) || entry.name.endsWith(".xcodeproj")) continue;
        if (!includeTests && (TEST_DIRS.has(entry.name) || entry.name.endsWith("Tests"))) continue;
        walk(full);
      } else if (entry.isFile()) {
        if (!isAuditableFileName(entry.name, includeTests)) continue;
        if (fs.statSync(full).size <= MAX_FILE_BYTES) files.push(path.resolve(full));
      }
    }
  };
  walk(root);
  return files;
}

/** Audit UI sources under `paths` for AI-slop patterns and return structured findings. */
export function audit({ paths = ["."], rules = null, includeTests = false } = {}) {
  const ruleFilter = rules ? new Set(rules) : null;
  const files = [...new Set(paths.flatMap((p) => collectFiles(p, includeTests)))].sort();
  const findings = [];
  for (const file of files) {
    checkFile(file, fs.readFileSync(file, "utf8"), ruleFilter, findings);
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return { files: files.length, findings };
}

function formatText(result, cwd) {
  const rel = (f) => {
    const r = path.relative(cwd, f);
    return !r || r.startsWith("..") ? path.resolve(f) : r;
  };
  const byFile = new Map();
  for (const f of result.findings) {
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file).push(f);
  }
  const lines = [];
  for (const [file, list] of byFile) {
    lines.push(rel(file));
    for (const f of list) {
      lines.push(`  L${f.line}  ${f.rule}  [${f.confidence}]`);
      if (f.snippet) lines.push(`    Code:       ${f.snippet}`);
      lines.push(`    Problem:    ${f.problem}`);
      lines.push(`    Suggestion: ${f.suggestion}`);
      lines.push(`    Example:    ${f.example}`);
    }
    lines.push("");
  }
  const fix = result.findings.filter((f) => f.confidence === "fix").length;
  lines.push(`${result.findings.length} findings (${fix} fix, ${result.findings.length - fix} review) across ${byFile.size} of ${result.files} files.`);
  return lines.join("\n");
}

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
