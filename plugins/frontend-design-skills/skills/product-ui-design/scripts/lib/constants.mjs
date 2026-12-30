// Shared rule IDs, patterns, limits, and remediation messages for the UI-slop auditor.

export const RULES = [
  "rounded-accent-border",
  "left-accent-bar",
  "pulsing-kicker-badge",
  "gradient-text",
  "sticky-viewport-gap",
  "ambient-gradient-blob",
  "heavy-glass-panel",
  "emoji-as-ui-icon",
  "hover-scale-card",
  "transition-all",
  "header-legal-link",
  "decorative-brand-pill",
  "text-only-feature-grid",
  "crowded-row-actions",
  "tight-label-box",
  "unaligned-inline-icon",
  "flex-icon-shrink",
  "detached-account-logout",
  "dead-end-notice",
  "wordy-helper-text",
  "version-in-copy",
  "layout-containment-trap",
  "double-focus-line",
];

export const RULE_SET = new Set(RULES);

export const SKIP_DIRS = new Set([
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

export const TEST_DIRS = new Set(["test", "tests", "__tests__", "fixtures"]);
export const TEST_FILE_RE = /(?:\.(?:test|spec)\.[A-Za-z0-9]+|Tests\.swift)$/;
export const CSS_EXTS = new Set([".css", ".scss", ".less"]);
export const JS_EXTS = new Set([".js", ".mjs", ".ts", ".tsx", ".jsx"]);
export const HTML_TEMPLATE_EXTS = new Set([".html", ".htm", ".vue", ".svelte"]);
export const STYLE_TAG_EXTS = new Set([...HTML_TEMPLATE_EXTS, ".astro", ".svg"]);
export const MARKUP_EXTS = new Set([...JS_EXTS, ...HTML_TEMPLATE_EXTS, ".astro"]);
export const CODE_EXTS = new Set([...CSS_EXTS, ...MARKUP_EXTS, ".swift", ".svg"]);
export const HTML_COMMENT_EXTS = new Set([...STYLE_TAG_EXTS, ".tsx", ".jsx"]);
export const SLASH_COMMENT_EXTS = new Set([".scss", ".less", ".swift", ".astro", ...JS_EXTS]);
export const EXTERNAL_URL_RE = /^(?:https?:|data:|\/\/)/i;
export const EMBED_OPEN_RE = /<(script|style|textarea|title)\b([^>]*)>/yi;

export const MAX_FILE_BYTES = 500_000;
export const MAX_LINE_LEN = 2000;

export const NEUTRAL_COLOR_TOKENS = new Set([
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

export const ACCENT_TOKEN_RE =
  /(?:primary|accent|brand|note|info|warn|warning|danger|error|destructive|success|emerald|green|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|red|coral|orange|amber|yellow|lime|aqua)/i;

// "primary" after a neutral role names a tier (--text-primary), not the brand color
export const ACCENT_SEGMENT_RE = new RegExp(`^(?!primary$)${ACCENT_TOKEN_RE.source}$`, "i");
export const NEUTRAL_ROLES = new Set(
  "border bg background fg text surface line hairline ink separator divider foreground muted subtle gray grey zinc slate neutral stone".split(" "),
);

export const MEDIA_TAGS = new Set(["img", "picture", "video", "canvas"]);
export const MEDIA_SELECTOR_RE = new RegExp(`(?:^|[\\s>+~(])(?:${[...MEDIA_TAGS].join("|")})(?![\\w-])`);

const DECORATIVE_EMOJI = "🚀✨⚡🔥💡🎯🤖🎨💎🌟⭐🎉🔮🧠";
export const EMOJI_RE = new RegExp(`[${DECORATIVE_EMOJI}🛡🔒📊📈✅❌⚠📌⚙🛠📦]`, "u");
export const NAV_EMOJI_RE = new RegExp(`^[${DECORATIVE_EMOJI}]\\uFE0F?\\s+\\p{L}`, "u");
export const MIDDOT_KICKER_RE = /[A-Z0-9]{2,}\s*[·•]\s*[A-Z0-9]{2,}/;
export const TACTICAL_KICKER_RE = /^(?:(?:0\d\s*(?:[—–-]\s+|\/{1,2}\s*))|\/\/\s*)[A-Z][A-Z0-9 ,:|/—–-]*$/;
export const TW_TOKEN_RE = /^[A-Za-z0-9_.:/\-\[\]#%,()!]+$/;
export const BARE_UTILITY_RE =
  /^(?:flex|grid|block|inline|hidden|contents|relative|absolute|fixed|sticky|static|border|rounded|shadow|transition|uppercase|lowercase|capitalize|truncate|italic|underline|group|peer|container|isolate|invisible|visible|outline|ring|blur|grow|shrink|antialiased)$/;
export const TW_BORDER_WIDTH_RE = /^(0|1|2|4|8|\[(\d+(?:\.\d+)?)px\])$/;
export const TW_BORDER_STYLES = new Set(["solid", "dashed", "dotted", "double", "none"]);
const CSS_LENGTH_RE = "(\\d+(?:\\.\\d+)?(?:px|rem|em))";
export const CSS_INSET_SHADOW_RE = new RegExp(`^inset\\s+${CSS_LENGTH_RE}\\s+0(?:px)?\\s+${CSS_LENGTH_RE}?`, "i");
export const CSS_BLUR_RE = new RegExp(`blur\\(\\s*${CSS_LENGTH_RE}\\s*\\)`, "i");
export const STICKY_TAG_RE = /<(\/?)([A-Za-z][A-Za-z0-9._:-]*)(?=[\s/>])/y;
export const TAG_SCAN_LIMIT = 8192;
export const REGEX_PREFIX_KEYWORDS = new Set([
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
export const STRUCTURAL_RULES = new Set([
  "header-legal-link",
  "decorative-brand-pill",
  "pulsing-kicker-badge",
  "text-only-feature-grid",
  "crowded-row-actions",
  "tight-label-box",
  "unaligned-inline-icon",
  "flex-icon-shrink",
  "detached-account-logout",
  "dead-end-notice",
  "wordy-helper-text",
]);
// An update message that names a version, written as x.y.z or as an interpolated `version`, `latestVersion` or `app.version`
const VERSION = String.raw`v?(?:\d+\.\d+\.\d+|(?:\$?\{|\\\()(?:[\w.]*\.)?(?:version|\w*Version)[})])`;
export const VERSION_COPY_RE = new RegExp(`["'\`>]\\s*(?:(?:[Uu]pdate|[Uu]pgrade) to ${VERSION}|[Vv]ersion ${VERSION} is (?:ready|available))`, "g");
export const HTML_VOID_TAGS = new Set([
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
export const JSX_TAG_PREFIX_KEYWORDS = new Set(["return", "case", "throw", "else", "yield", "await", "default"]);
export const ICON_PKG_RE =
  /(?:lucide|heroicons|tabler|radix-ui\/react-icons|phosphor|react-icons|@iconify|hugeicons|feather|fontawesome|solar-icons|iconoir|remixicon|mingcute)/i;
export const LEGAL_ROUTE_RE =
  /(?:^|[/#?])(?:privacy(?:-?policy)?|terms(?:-of-(?:service|use))?|tos|legal(?:-?notice)?|cookie(?:-?policy|s)?|kvkk|gizlilik|kullanim-?(?:kosullari|sartlari))(?:$|[/#?])/i;
export const LEGAL_SETTINGS_ROUTE_RE = /^\/?(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:settings|account|profile|preferences|dashboard)\//i;
export const LEGAL_EXPR_PROP_RE =
  /(?:^|[.\s([,])(?:[A-Za-z_$][\w$]*\.)*(?:privacy(?:_?policy)?|terms(?:_?of_?(?:service|use))?|tos|legal(?:_?notice)?|cookie_?policy|kvkk|gizlilik|kullanim_?kosullari)\b/i;
export const LEGAL_EXPR_CONST_RE =
  /\b(?:PRIVACY(?:_POLICY)?|TERMS(?:_OF_(?:SERVICE|USE))?|LEGAL(?:_NOTICE)?|COOKIE_POLICY|KVKK|GIZLILIK|KULLANIM_KOSULLARI)\b/;
export const LEGAL_SETTINGS_PROP_RE = /\b(?:settings|account|profile|preferences)[.:/](?:privacy|terms)\b/i;
export const LEGAL_TEXT_RE =
  /(?:\b(?:privacy\s*(?:policy|notice|statement|&|and)|terms\s+(?:of\s+(?:service|use)|(?:&|and)\s*conditions)|legal\s*(?:notice|info|information|policy|terms|&|and\s*privacy)|cookie\s*(?:policy|notice)|gizlilik(?!\s+ayarlari)\b|kvkk\b|kullanim\s+(?:kosullari|sartlari)\b)|^(?:privacy|terms|terms of service|terms of use|legal|cookie policy|cookies|gizlilik|kvkk|kullanim kosullari)$)/i;
export const LEGAL_I18N_KEY_RE =
  /(?:^|[.:/])(?:[a-z0-9_-]+[.:/])*(?:privacy(?:_?policy)?|terms(?:_?of_?(?:service|use))?|tos|legal(?:_?notice)?|cookie_?policy|kvkk|gizlilik|kullanim_?kosullari)(?:$|label|link|title|text|[.:/])/i;
export const PILL_TAGS = new Set(["span", "div", "p", "badge", "chip", "pill", "tag"]);
export const INLINE_CONTROL_TAGS = new Set(["button", "a", "label"]);
export const INLINE_CONTROL_COMPONENTS = new Set(["Button", "Link", "NavLink"]);
export const INLINE_CONTROL_TRIGGER_RE =
  /^(?:Select|Autocomplete|ComboBox|Combobox|Dropdown|DropdownMenu|Menu|Popover)\.?Trigger$/;
export const CARD_BLOCK_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "ul", "ol", "li", "table", "blockquote", "pre", "article", "section"]);
export const KPI_LITERAL_RE =
  /^[+\-~≈<>]?[$€£₺¥]?\s*\d[\d.,\s]*[%kKmMbB]?(?:\s*(?:ms|s|m|h|d|wk|mo|yr|px|%|TL|USD|EUR|\/\s*\d+))?$/i;
export const KPI_EXPR_RE =
  /(?:\b(?:count|total|metric|kpi|stats?|percent(?:age)?|rate|amount|revenue|score|avg|average|median|sum|ratio|delta|uptime|latency|formatNumber|NumberFormat)\b|\.(?:value|count|total|metric|num|number|percent|rate|amount|score)\b)/i;
export const CHROME_TAGS = new Set(["header", "aside", "nav"]);
export const NON_CHROME_BLOCK_TAGS = new Set(["article", "dialog", "table", "thead", "tbody", "tr", "td", "th"]);
export const NON_CHROME_COMPONENT_RE = /(?:Modal|Dialog|AlertDialog|Card|Table)$/i;
export const MENU_OR_POPOVER_BODY_TAG_RE =
  /^(?:MenuItems|MenuContent|MenuList|DropdownContent|DropdownPanel|PopoverContent|PopoverDialog|PopoverPanel|PopoverHeader|DropdownPopover|DropdownMenuContent|DropdownMenuLabel|MenuItem|DropdownItem|DropdownMenuItem)$/;
export const MENU_OR_POPOVER_WRAPPER_RE = /^(?:Menu|DropdownMenu|Dropdown|Popover|[A-Z]\w*(?:DropdownMenu|Popover))$/;
export const MENU_OR_POPOVER_COMPOUND_RE =
  /^(?:Menu|DropdownMenu|Dropdown|Popover)\.(?:Items|Content|List|Popover|Dialog|Panel|Header|Menu|Item|Label)$/;
export const AVATAR_TRIGGER_TAG_RE = /^(?:Pressable|DialogTrigger|ModalTrigger)$/;
export const AVATAR_TRIGGER_SUFFIX_RE =
  /(?:^|\.)(?:Button|IconButton|Link|NavLink|RouterLink|NuxtLink)$|^(?:Menu|Dropdown|DropdownMenu|Popover|Account|Profile|User)(?:\.|)(?:Trigger|Button)$/;
export const INTERACTIVE_PROP_RE =
  /\b(?:href|to|onClick|onPress|onMouseDown|onPointerDown|aria-haspopup|aria-expanded)\s*=|\brole\s*=\s*["']?(?:button|link|menuitem|tab)["']?/i;
export const LOGOUT_LABEL_RE =
  /\b(?:sign[\s_-]?out|log[\s_-]?out|logout|signout|cikis(?:\s+yap)?|oturumu\s+kapat)\b|^exit(?:\s+(?:app|account|session))?$/i;
export const LOGOUT_EXPR_RE =
  /\b(?:sign[\s_-]?out|log[\s_-]?out|logout|signout|handleSignOut|handleLogout|onSignOut|onLogout)\b/i;
export const LOGOUT_ICON_TAG_RE =
  /(?:LogOut|Logout|SignOut|ArrowRight(?:Start)?OnRectangle|ArrowLeft(?:Start)?OnRectangle|ExitToApp|ExitIcon|BoxArrowRight|LogoutBox)/i;
export const LOGOUT_ICON_NAME_RE =
  /^(?:[\w-]+:)?(?:log[-_]?out|sign[-_]?out|logout|signout|exit[-_]to[-_]app|arrow[-_](?:right|left)(?:[-_]start)?[-_]on[-_]rectangle|box[-_]arrow[-_]right)$/i;

export const BREAKPOINT_PREFIXES = ["", "sm:", "md:", "lg:", "xl:", "2xl:"];
export const MAX_BP_TO_MIN_BP = new Map(
  BREAKPOINT_PREFIXES.slice(1).map((bp, i) => [`max-${bp}`, BREAKPOINT_PREFIXES[i]]),
);
export const MAX_BREAKPOINT_PREFIXES = [...MAX_BP_TO_MIN_BP.keys()].reverse();
export const CONTAINER_STEP_INDEX = new Map(["3xs", "2xs", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl"].map((s, i) => [s, i]));
export const CONTAINER_VARIANT_RE = /^@(3xs|2xs|xs|sm|md|lg|xl|[2-7]xl)(\/[\w-]+)?:$/;

export const LABEL_BOX_TOKEN_RE = /^[@A-Za-z0-9_.:/\-\[\]#%,()!]+$/;
export const LABEL_BOX_DISPLAY_RE = /^(?:hidden|block|inline|inline-block|contents|flex|inline-flex|grid|inline-grid|flow-root|list-item|table(?:-[\w-]+)?)$/;
export const LABEL_BOX_SR_RE = /^(?:not-)?sr-only$/;
export const LABEL_BOX_WIDTH_RE = /^(?:w|size)-/;
export const LABEL_BOX_CLASS_GROUPS = [
  LABEL_BOX_DISPLAY_RE,
  LABEL_BOX_SR_RE,
  LABEL_BOX_WIDTH_RE,
  /^max-w-/,
  /^flex-(?:row|col)(?:-reverse)?$/,
  /^flex-(?:wrap|wrap-reverse|nowrap)$/,
  /^(?:in)?visible$/,
  /^opacity-/,
  /^items-(?:center|start|end|baseline|stretch)$/,
  /^overflow-(?![xy]-)/,
  /^overflow-x-/,
  /^col-span-/,
];

export const RULE_REMEDIES = {
  "rounded-accent-border": {
    css: {
      suggestion: "Replace the curved single-side stripe with a uniform 1px subtly tinted border and quiet tinted surface.",
      example: "border: 1px solid color-mix(in srgb, var(--note) 26%, var(--border)); background: color-mix(in srgb, var(--note) 7%, var(--subtle)); border-radius: 8px;",
    },
    tw: {
      suggestion: "Replace the single-side thick border on a rounded box with a uniform 1px tinted border, quiet surface fill, and a leading icon or concise title.",
      example: '<div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-4">',
    },
    inline: {
      suggestion: "Use a uniform 1px border and subtle surface tint instead of mixing borderRadius with a thick left border.",
      example: 'style={{ borderRadius: 8, border: "1px solid rgba(59, 130, 246, 0.28)", background: "rgba(59, 130, 246, 0.06)" }}',
    },
  },
  "left-accent-bar": {
    css: {
      suggestion: "Remove the decorative left accent bar. Separate the section with a 1px hairline border/divider or a quiet surface card.",
      example: "border: 1px solid var(--border); border-radius: 8px; background: var(--subtle);",
    },
    cssNeutral: {
      suggestion: "Needs human context: verify whether this 2px neutral left rule is structural or an unnecessary accent line, and switch to a 1px hairline or top separator if decorative.",
      example: "border-left: 1px solid var(--separator);",
    },
    cssModifier: {
      suggestion: "Replace the left-border color override with a uniform tinted border and subtle status surface.",
      example: "border-color: color-mix(in srgb, var(--warn) 28%, var(--border)); background: color-mix(in srgb, var(--warn) 7%, var(--subtle));",
    },
    tw: {
      suggestion: "Remove the vertical left stripe. Separate standalone notes with a hairline top rule or wrap callouts in a quiet 1px-bordered surface.",
      example: '<aside className="border-t border-zinc-800 pt-7">',
    },
    twNeutral: {
      suggestion: "Needs human context: verify whether this 2px neutral left rule marks a nested disclosure or reads as a callout bar. Soften it to a 1px hairline (`border-l border-separator/70`) or indentation alone if redundant.",
      example: '<div className="ml-9 border-l border-separator/70 py-1 pl-3">',
    },
    swift: {
      suggestion: "Remove the leading vertical bar overlay and differentiate rows with a subtle background fill, 1pt stroke, or an SF Symbol icon.",
      example: ".background(Color.secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 8, style: .continuous))",
    },
    svg: {
      suggestion: "Needs human context: verify whether this thin left rectangle is an intentional chart bar or a decorative accent stripe, and replace decorative card stripes with a uniform outer stroke.",
      example: '<rect x="0" y="0" width="320" height="80" rx="8" fill="none" stroke="currentColor" stroke-opacity="0.16" />',
    },
    email: {
      suggestion: "Replace the narrow colored email table cell with a subtle inset panel bordered uniformly at 1px.",
      example: '<td style="padding: 12px 16px; border: 1px solid #e5e7eb; border-radius: 8px; background: #f8fafc;">',
    },
  },
  "pulsing-kicker-badge": {
    dot: {
      suggestion: "Needs human context: remove `animate-ping`/`animate-pulse` blinking animation. Use a steady indicator dot or a real level meter/timestamp if recording is active.",
      example: '<span className="size-1.5 rounded-full bg-current" aria-hidden="true" />',
    },
    kicker: {
      suggestion: "Needs human context: drop a kicker that repeats its heading. Keep numbers and labels that orient the user.",
      example: '<h2 className="text-2xl font-semibold tracking-tight">Concrete product outcome</h2>',
    },
    plainEyebrow: {
      suggestion: "Needs human context: drop a muted eyebrow above `<h1>` when the headline stands on its own.",
      example: '<h1 className="text-4xl font-semibold tracking-tight text-foreground">Teach your AI agent how to ship.</h1>',
    },
  },
  "gradient-text": {
    suggestion: "Needs human context: use solid high-contrast foreground text on headlines and reserve accent color for interactive actions.",
    example: '<h1 className="text-4xl font-semibold tracking-tight text-foreground">',
  },
  "sticky-viewport-gap": {
    suggestion: "Check the gap from the intro to the preview before it sticks on tall screens. Size the sticky box to its content and center it with a top offset.",
    example: ".preview { position: sticky; top: clamp(1rem, (100svh - var(--preview-height)) / 2, 10rem); }",
  },
  "ambient-gradient-blob": {
    suggestion: "Needs human context: replace the blurred orb with the real product visual, set on a soft gradient stage if the page needs color.",
    example: '<div className="rounded-2xl bg-gradient-to-b from-primary/15 to-transparent p-6"><ProductDemo /></div>',
  },
  "heavy-glass-panel": {
    suggestion: "Needs human context: keep glass for surfaces that content passes behind, such as docks, composers and menus, and give cards in the page flow a solid surface.",
    example: '<div className="rounded-xl border border-border bg-surface p-5">',
  },
  "emoji-as-ui-icon": {
    suggestion: "Needs human context: remove the decorative emoji or use a consistent icon if it clarifies the label.",
    example: '<button type="button" className="inline-flex items-center gap-2"><RocketIcon className="size-4" aria-hidden="true" /> Deploy</button>',
  },
  "hover-scale-card": {
    suggestion: "Needs human context: avoid scaling entire cards on hover. Signal interactivity with a subtle border or surface transition.",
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
    pillRoster: {
      suggestion: "Needs human context: name tools or models with unlabelled full-color brand logos, and categories with plain text or a list.",
      example: '<div className="flex items-center gap-4"><ClaudeLogo /><CodexLogo /><AntigravityLogo /></div>',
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
    actionRow: {
      suggestion: "Add `flex-wrap` (or stack on narrow screens with `flex-col sm:flex-row`) so localized button labels wrap inside cards on mobile viewports (375-390px).",
      example: '<div className="flex flex-wrap gap-2"><Button>Edit</Button><Button>Delete</Button></div>',
    },
    dateGrid: {
      suggestion: "Start narrow date, month, and time grids at 1 column (`grid-cols-1 sm:grid-cols-2`) with `min-w-0` so native iOS controls fit without overflowing or overlapping adjacent columns.",
      example: '<div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="min-w-0">Start<input type="month" className="w-full min-w-0" /></label></div>',
    },
    cssGrid: {
      suggestion: "Use `minmax()` minimums or drop fixed track widths so the grid fits narrow desktop panels without clipping the last column.",
      example: "grid-template-columns: 36px minmax(120px, 160px) minmax(180px, 1.5fr) minmax(120px, 0.75fr) 112px;",
    },
    mobileNowrap: {
      suggestion: "Let mobile tab or button labels wrap, or add `overflow: hidden` with `text-overflow: ellipsis` or `overflow-x: auto`, so narrow screens do not clip them.",
      example: "@media (max-width: 760px) { .tool-tab { white-space: normal; padding: 8px 10px; line-height: 1.2; } }",
    },
  },
  "layout-containment-trap": {
    css: {
      suggestion: "Needs human context: `contain` values layout, paint, strict, and content trap `position: fixed` overlays inside that element. Drop containment on overlay ancestors or use `contain: style`.",
      example: ".demo-frame { overflow-x: clip }",
    },
    tw: {
      suggestion: "Needs human context: `contain-layout`, `contain-paint`, `contain-strict`, and `contain-content` trap `position: fixed` overlays inside the container. Remove the containment utility on overlay ancestors.",
      example: '<div className="overflow-x-clip">',
    },
    ancestor: {
      suggestion: "Needs human context: move the blur, transform or filter to a `::before` layer, or render the fixed dock or sheet outside this element.",
      example: ".app-header::before { content: \"\"; position: absolute; inset: 0; z-index: -1; backdrop-filter: blur(16px); }",
    },
  },
  "double-focus-line": {
    suggestion: "Needs human context: use one 2px focus outline with zero offset.",
    example: '<a className="rounded-md border border-border focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary">',
  },
  "crowded-row-actions": {
    suggestion: "Keep status visible, move occasional commands into More and show at most two icons. See row actions in control-examples.md.",
    example: '<li><span>{task.title}</span><span>Overdue</span><RowMenu aria-label={`More actions for ${task.title}`} /></li>',
  },
  "unaligned-inline-icon": {
    suggestion: "Needs human context: add `items-center` (or `align-items: center`) to horizontal flex controls pairing an icon or logo with text.",
    example: '<button type="button" className="inline-flex items-center gap-2"><SearchIcon className="size-4" /> Search</button>',
  },
  "flex-icon-shrink": {
    tw: {
      suggestion: "Needs human context: add `shrink-0` to the icon and let the label wrap so the icon keeps its width at `320px`.",
      example: '<button type="button" className="inline-flex items-center gap-2"><ToolIcon className="size-5 shrink-0" aria-hidden="true" /><span>Tool name</span></button>',
    },
    css: {
      suggestion: "Needs human context: add `flex: 0 0 auto` to the icon and let the label wrap so the icon keeps its width at `320px`.",
      example: ".tool-tab svg { flex: 0 0 auto; }",
    },
  },
  "version-in-copy": {
    suggestion: "Name the action alone. Keep the version in About and diagnostics.",
    example: "<button>Update</button>",
  },
  "wordy-helper-text": {
    suggestion: "Delete the line if people press the right control without it. Otherwise keep one short line, and keep facts such as a plan type as a chip.",
    example: '<h3>Connect your AI</h3><div className="flex items-center justify-between"><span>Claude</span><button type="button">Connect</button></div>',
  },
  "dead-end-notice": {
    suggestion: "Put the fixing action in the notice, for the exact account and access the error names, and keep closing as a small secondary mark. See notices that carry their fix in control-examples.md.",
    example: '<div role="alert"><p>Allow replies as {email}</p><button type="button" onClick={reconnect}>Reconnect</button><button type="button" aria-label="Dismiss" onClick={dismiss}><XIcon aria-hidden="true" /></button></div>',
  },
  "detached-account-logout": {
    logout: {
      suggestion: "Needs human context: move the detached icon-only logout button inside a clickable avatar menu trigger (`aria-haspopup=\"menu\"`) with Settings and a labeled Sign out item.",
      example: '<button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${user.email}`} onClick={toggle}><UserAvatar user={user} /></button>{open ? <div role="menu"><a role="menuitem" href="/settings">Settings</a><button type="button" role="menuitem" onClick={signOut}>Sign out</button></div> : null}',
    },
    avatar: {
      suggestion: "Needs human context: turn this chrome avatar into an interactive menu trigger (`<button aria-haspopup=\"menu\">` or `<Dropdown.Trigger>`) opening an account menu with Settings and Sign out.",
      example: '<button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${user.email}`} onClick={toggle}><UserAvatar user={user} /></button>{open ? <div role="menu"><a role="menuitem" href="/settings">Settings</a><button type="button" role="menuitem" onClick={signOut}>Sign out</button></div> : null}',
    },
  },
};
