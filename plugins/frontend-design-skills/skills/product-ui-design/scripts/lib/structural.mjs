// Structural UI-slop checks over parsed HTML/JSX/Vue/Svelte/Astro element trees.

import {
  AVATAR_TRIGGER_SUFFIX_RE,
  AVATAR_TRIGGER_TAG_RE,
  BREAKPOINT_PREFIXES,
  CARD_BLOCK_TAGS,
  CHROME_TAGS,
  CONTAINER_STEP_INDEX,
  CONTAINER_VARIANT_RE,
  INLINE_CONTROL_COMPONENTS,
  INLINE_CONTROL_TAGS,
  INLINE_CONTROL_TRIGGER_RE,
  INTERACTIVE_PROP_RE,
  JS_EXTS,
  KPI_EXPR_RE,
  KPI_LITERAL_RE,
  LABEL_BOX_CLASS_GROUPS,
  LABEL_BOX_DISPLAY_RE,
  LABEL_BOX_SR_RE,
  LABEL_BOX_TOKEN_RE,
  LABEL_BOX_WIDTH_RE,
  MAX_BP_TO_MIN_BP,
  MAX_BREAKPOINT_PREFIXES,
  LEGAL_EXPR_CONST_RE,
  LEGAL_EXPR_PROP_RE,
  LEGAL_I18N_KEY_RE,
  LEGAL_ROUTE_RE,
  LEGAL_SETTINGS_PROP_RE,
  LEGAL_SETTINGS_ROUTE_RE,
  LEGAL_TEXT_RE,
  LOGOUT_EXPR_RE,
  LOGOUT_ICON_NAME_RE,
  LOGOUT_ICON_TAG_RE,
  LOGOUT_LABEL_RE,
  MEDIA_TAGS,
  MENU_OR_POPOVER_BODY_TAG_RE,
  MENU_OR_POPOVER_COMPOUND_RE,
  MENU_OR_POPOVER_WRAPPER_RE,
  NON_CHROME_BLOCK_TAGS,
  NON_CHROME_COMPONENT_RE,
  PILL_TAGS,
  RULE_REMEDIES,
  TW_TOKEN_RE,
} from "./constants.mjs";
import {
  countGridTemplateTracks,
  DESKTOP_CSS_WIDTH,
  hasCardSurfaceDecls,
  isCssMultiColGrid,
  isCssSurfaceCard,
  isNeutralCssColor,
  MOBILE_CSS_WIDTH,
  parseLengthPx,
  pickWinningProp,
  resolveCssClassDecls,
  resolveIconNoShrink,
  splitTopLevel,
  stripVariantPrefix,
  winningDecls,
} from "./css.mjs";
import {
  areMutuallyExclusive,
  extractAttrValues,
  extractIconSymbols,
  extractJsStringChunks,
  extractTagClasses,
  foldTurkish,
  getNodeBaseSet,
  getNodeInlineDecls,
  getNodeTokens,
  getSubtreeExprs,
  getSubtreeText,
  hasSubtreeTag,
  isInteractiveElement,
  parseMarkupElements,
  readAttrValue,
  unwrapFragments,
} from "./dom.mjs";
import { findBalancedEnd, isRegexStart, scanTagAttrs, scanTemplateLiteral, skipQuoted, skipRegexLiteral, skipTemplateLiteral } from "./mask.mjs";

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

function isPillShape(node, baseSet, inline) {
  const isPillComponent = node.tagName === "Badge" || node.tagName === "Chip" || node.tagName === "Pill";
  const hasExplicitNonPillRadius = [...baseSet].some((b) => /^rounded-(?:none|xs|sm|md|lg|xl|2xl|3xl)$/.test(b));
  const hasRoundedFull =
    baseSet.has("rounded-full") ||
    inline.some((d) => d.prop === "border-radius" && (parseLengthPx(d.value) ?? 0) >= 999);
  return hasRoundedFull || (isPillComponent && !hasExplicitNonPillRadius);
}

function checkDecorativeBrandPill(node, ancestors, allNodes, iconSymbols, emit) {
  if (!PILL_TAGS.has(node.tagLow)) return;
  if (isInteractiveElement(node)) return;
  if (hasSubtreeTag(node, (d) => isInteractiveElement(d) || /^(?:ChevronDown|ChevronsUpDown|CaretDown|ChevronUpDown|ExpandMore|KeyboardArrowDown)(?:Icon)?$/.test(d.tagName))) {
    return;
  }

  const baseSet = getNodeBaseSet(node);
  const inline = getNodeInlineDecls(node);
  const isPillComponent = node.tagName === "Badge" || node.tagName === "Chip" || node.tagName === "Pill";
  if (!isPillShape(node, baseSet, inline)) return;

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

function isSurfaceCard(node, cssLayers) {
  if (isInteractiveElement(node) || node.tagLow === "dl" || node.tagLow === "table") return false;
  if (node.tagName === "Card" || node.tagName === "CardRoot") return true;
  const baseSet = getNodeBaseSet(node);
  const inline = getNodeInlineDecls(node);
  if (isCssSurfaceCard(resolveCssClassDecls(baseSet, cssLayers, DESKTOP_CSS_WIDTH, inline))) return true;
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
  return hasBorder || hasBg || hasShadow || hasRing || hasCardSurfaceDecls(inline);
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

function checkTextOnlyFeatureGrid(gridNode, iconSymbols, cssCtx, emit) {
  if (gridNode.tagLow === "dl" || gridNode.tagLow === "table" || gridNode.tagLow === "thead" || gridNode.tagLow === "tbody") return;
  const baseSet = getNodeBaseSet(gridNode);
  const inline = getNodeInlineDecls(gridNode);
  const isMultiColTw = [...baseSet].some((b) => {
    const cols = parseTwGridColsCount(b);
    return cols >= 2 && cols <= 6;
  });
  const isMultiColCss = isCssMultiColGrid(resolveCssClassDecls(baseSet, cssCtx, DESKTOP_CSS_WIDTH, inline));
  if (!isMultiColTw && !isMultiColCss) return;

  let textOnlyCount = 0;
  let hasMapTemplate = false;
  for (const child of unwrapFragments(gridNode.children)) {
    if (!isSurfaceCard(child, cssCtx)) continue;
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

function hasSubtreeVisibleText(node, skip = null) {
  if (skip?.(node) || node.tagLow === "svg" || node.tagLow === "style" || node.tagLow === "script") return false;
  if (isSrOnlyNode(node)) return false;
  if (hasOwnVisibleText(node)) return true;
  return node.children.some((ch) => hasSubtreeVisibleText(ch, skip));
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

function isTransparentIconWrapper(ch) {
  return (
    ch.tagLow !== "svg" &&
    ch.tagLow !== "style" &&
    ch.tagLow !== "script" &&
    !isSrOnlyNode(ch) &&
    !hasSubtreeVisibleText(ch)
  );
}

function hasDirectInlineIcon(controlNode, iconSymbols, skipNode = null) {
  if (hasInlineIconAttr(controlNode.tagText, iconSymbols)) return true;
  const walk = (n) => {
    for (const ch of n.children) {
      if (skipNode && skipNode(ch)) continue;
      if (isInlineIconName(ch.tagName, iconSymbols)) return true;
      if (isTransparentIconWrapper(ch) && walk(ch)) return true;
    }
    return false;
  };
  return walk(controlNode);
}

function hasOwnVisibleText(node) {
  return node.ownTexts.some((t) => /[A-Za-z0-9\p{L}]/u.test(t.text)) || node.ownExprs.some(isVisibleTextExpr);
}

function hasMultiLineCardStructure(controlNode) {
  let textBlockDivs = 0;
  let multiLine = false;
  const hasVisibleBlockSiblings = (spanNode) => {
    const parent = spanNode.parent;
    if (!parent || parent === controlNode) return false;
    return hasOwnVisibleText(parent) || parent.children.some((sib) => sib !== spanNode && hasSubtreeVisibleText(sib));
  };
  const walk = (n) => {
    if (multiLine) return;
    if (n !== controlNode && CARD_BLOCK_TAGS.has(n.tagLow)) {
      multiLine = true;
      return;
    }
    if (n !== controlNode && (n.tagLow === "div" || n.tagLow === "span")) {
      const nBase = getNodeBaseSet(n);
      const nInline = getNodeInlineDecls(n);
      if (
        (nBase.has("flex-col") || nBase.has("flex-col-reverse") || isInlineFlexColumn(nInline)) &&
        hasSubtreeVisibleText(n)
      ) {
        multiLine = true;
        return;
      }
      const isSpan = n.tagLow === "span";
      const isBlockSpan =
        isSpan && (nBase.has("block") || nInline.some((d) => d.prop === "display" && /^block$/i.test(d.value)));
      const countsAsTextBlock = isSpan
        ? isBlockSpan && hasSubtreeVisibleText(n)
        : hasOwnVisibleText(n) || n.children.some((ch) => ch.tagLow !== "div" && hasSubtreeVisibleText(ch));
      if (countsAsTextBlock) {
        textBlockDivs++;
        if (textBlockDivs >= 2 || (isSpan && hasVisibleBlockSiblings(n))) {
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
  if (isHiddenAttr(node.tagText)) return true;
  const tokens = extractTagClasses(node.tagText, TW_TOKEN_RE, true);
  return tokens.some((t) => ["hidden", "invisible", "opacity-0", "sr-only"].includes(t)) &&
    !tokens.some((t) => /^(?:sm|md|lg|xl|2xl):(?:flex|inline-flex|block|inline|grid|visible|opacity-100)$/.test(t));
}

const ROW_POSITIVE_DECISION_RE = /^(?:accept|approve|confirm|allow|merge|save|apply|restore|unlink|remove|delete|disconnect|revoke)$/i;
const ROW_NEGATIVE_DECISION_RE = /^(?:dismiss|decline|reject|deny|cancel|ignore|discard|keep separate|keep|skip)$/i;

function isBinaryDecisionPair(rowButtons) {
  if (rowButtons.length !== 2) return false;
  const [first, second] = rowButtons.map((btn) => staticControlLabel(btn, ""));
  if (!first || !second) return false;
  return (
    (ROW_POSITIVE_DECISION_RE.test(first) && ROW_NEGATIVE_DECISION_RE.test(second)) ||
    (ROW_POSITIVE_DECISION_RE.test(second) && ROW_NEGATIVE_DECISION_RE.test(first))
  );
}

function isFullRowNavigationButton(node) {
  if (node.tagLow !== "button") return false;
  const base = getNodeBaseSet(node);
  return base.has("w-full") && (base.has("text-left") || base.has("text-start")) && hasSubtreeVisibleText(node);
}

function rowBranchViolates(subset) {
  const btns = subset.filter((item) => item.kind !== "link");
  const buttons = btns.length;
  const labeled = btns.filter((item) => item.kind === "labeled").length;
  const namedIcons = btns.filter((item) => item.kind === "namedIcon").length;
  const links = subset.length - buttons;
  if (buttons <= 2 && buttons === namedIcons) return false;
  if (links === 0 && isBinaryDecisionPair(btns.map((item) => item.node))) return false;
  return labeled >= 2 || buttons >= 3 || (buttons - namedIcons >= 2 && links >= 1);
}

function firstConflictTernaryId(items) {
  const seen = new Map();
  for (const { node } of items) {
    for (const [id, arm] of node.branchPath ?? []) {
      const prev = seen.get(id);
      if (prev === undefined) seen.set(id, arm);
      else if (prev !== arm) return id;
    }
  }
  return null;
}

function hasViolatingRowBranch(items, depth = 0) {
  const ternaryId = firstConflictTernaryId(items);
  if (ternaryId === null) return rowBranchViolates(items);
  const keepArm = (arm) =>
    items.filter(({ node }) => !node.branchPath?.some(([id, a]) => id === ternaryId && a !== arm));
  return hasViolatingRowBranch(keepArm(0), depth + 1) || (depth < 8 && hasViolatingRowBranch(keepArm(1), depth + 1));
}

function checkRowActions(row, iconSymbols, emit) {
  const items = [];
  const visit = (node) => {
    if (isListRow(node) || hidesRowActions(node)) return;
    if (/\srole\s*=\s*["'](?:navigation|checkbox|switch|radio|tab)["']/i.test(node.tagText)) return;
    if (isFullRowNavigationButton(node)) {
      items.push({ node, kind: "link" });
      return;
    }
    if (isButtonControl(node) || node.tagName.endsWith("Button") || getNodeBaseSet(node).has("button")) {
      if (hasVisibleButtonText(node)) items.push({ node, kind: "labeled" });
      else if (
        (extractAttrValues(node.tagText, ["aria-label", "aria-labelledby"]).some((v) => v.kind === "expr" ? hasMeaningfulButtonExpr(v.body) : v.body.trim()) ||
          hasSubtreeTag(node, (child) => isSrOnlyNode(child) && hasVisibleButtonText(child))) &&
        (node.tagName.endsWith("IconButton") || hasDirectInlineIcon(node, iconSymbols))
      ) items.push({ node, kind: "namedIcon" });
      else items.push({ node, kind: "other" });
    } else if (node.tagLow === "a" || node.tagName.endsWith("Link")) {
      items.push({ node, kind: "link" });
    } else {
      node.children.forEach(visit);
    }
  };
  row.children.forEach(visit);
  if (hasViolatingRowBranch(items)) {
    emit(row.openOffset, "crowded-row-actions", "review",
      "Several controls share a list row. Check whether each needs to be visible on every item.",
      RULE_REMEDIES["crowded-row-actions"]);
  }
}

function checkUnalignedFlexControl(node, iconSymbols, emit) {
  if (
    !INLINE_CONTROL_TAGS.has(node.tagLow) &&
    !INLINE_CONTROL_COMPONENTS.has(node.tagName) &&
    !INLINE_CONTROL_TRIGGER_RE.test(node.tagName)
  ) {
    return;
  }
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

function isAriaHiddenAttr(tagText) {
  return /\baria-hidden(?:\s*=\s*(?:["']true["']|\{\s*true\s*\})|(?=\s+(?:[A-Za-z_:@]|$)|\s*\/?>))/i.test(tagText);
}

function isSrOnlyNode(node, classes = getNodeBaseSet(node)) {
  return classes.has("sr-only") || classes.has("visually-hidden");
}

function isHiddenTextNode(node, classes = getNodeBaseSet(node)) {
  if (node.tagLow === "svg" || node.tagLow === "title") return true;
  if (isAriaHiddenAttr(node.tagText)) return true;
  return isSrOnlyNode(node, classes);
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

function cascadeSingleVariant(variant) {
  if (MAX_BP_TO_MIN_BP.has(variant)) return cascadeSingleVariant(MAX_BP_TO_MIN_BP.get(variant));
  const bpIndex = BREAKPOINT_PREFIXES.indexOf(variant);
  if (bpIndex >= 0) {
    // Include max-* ranges wider than the current min-width band (for example max-md at sm).
    const activeMax = MAX_BREAKPOINT_PREFIXES.slice(0, MAX_BREAKPOINT_PREFIXES.length - bpIndex);
    return ["", ...activeMax, ...BREAKPOINT_PREFIXES.slice(1, bpIndex + 1)];
  }
  const cq = CONTAINER_VARIANT_RE.exec(variant);
  if (cq) {
    const step = CONTAINER_STEP_INDEX.get(cq[1]);
    const suffix = cq[2] || "";
    const out = ["", ...MAX_BREAKPOINT_PREFIXES];
    for (const [name, idx] of CONTAINER_STEP_INDEX) {
      if (idx <= step) out.push(`@${name}${suffix}:`);
    }
    return out;
  }
  return ["", ...MAX_BREAKPOINT_PREFIXES, variant];
}

function cascadeLabelBoxVariants(state) {
  return [...new Set(state ? state.split("|").flatMap(cascadeSingleVariant) : cascadeSingleVariant(""))];
}

function expandLabelBoxStates(variants) {
  const viewports = [""];
  const containers = new Map();
  const others = [];
  for (const variant of variants) {
    if (!variant) continue;
    if (MAX_BP_TO_MIN_BP.has(variant)) {
      const equiv = MAX_BP_TO_MIN_BP.get(variant);
      if (equiv && !viewports.includes(equiv)) viewports.push(equiv);
      continue;
    }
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

function labelBoxTokens(node) {
  return node.labelBoxTokens ??= extractTagClasses(node.tagText, LABEL_BOX_TOKEN_RE).map((token) => {
    const base = stripVariantPrefix(token);
    return { base, variant: token.slice(0, token.length - base.length) };
  });
}

function labelBoxVariants(nodes) {
  return new Set(["", ...nodes.flatMap((node) => labelBoxTokens(node).map(({ variant }) => variant))]);
}

function labelBoxVisibilityVariants(node) {
  if (node.labelBoxVisibilityVariants) return node.labelBoxVisibilityVariants;
  const variants = new Set();
  for (const child of node.children) {
    for (const { base, variant } of labelBoxTokens(child)) {
      if (variant && (LABEL_BOX_DISPLAY_RE.test(base) || LABEL_BOX_SR_RE.test(base))) variants.add(variant);
    }
    for (const variant of labelBoxVisibilityVariants(child)) variants.add(variant);
  }
  return node.labelBoxVisibilityVariants = variants;
}

function setGroupedClass(map, cls) {
  const key = LABEL_BOX_CLASS_GROUPS.find((group) => group.test(cls)) ?? cls;
  if (map.has(key)) map.delete(key);
  map.set(key, cls);
}

function labelBoxClasses(node, variant) {
  const cache = node.labelBoxClasses ??= new Map();
  if (cache.has(variant)) return cache.get(variant);
  const tokens = labelBoxTokens(node);
  const active = new Map();
  for (const layer of cascadeLabelBoxVariants(variant)) {
    const layerTokens = tokens.filter(({ variant: prefix }) => prefix === layer)
      .sort((a, b) => labelBoxUtilityRank(a.base) - labelBoxUtilityRank(b.base));
    for (const { base } of layerTokens) setGroupedClass(active, base);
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

function findTopLevelTernary(expr) {
  let brace = 0;
  let paren = 0;
  let bracket = 0;
  let ternaryDepth = 0;
  let questionIdx = -1;
  let i = 0;
  while (i < expr.length) {
    const c = expr[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(expr, i, { stopOnNewline: true });
      continue;
    }
    if (c === "`") {
      i = skipTemplateLiteral(expr, i);
      continue;
    }
    if (c === "/" && isRegexStart(expr, i)) {
      i = skipRegexLiteral(expr, i);
      continue;
    }
    if (c === "{") brace++;
    else if (c === "}" && brace > 0) brace--;
    else if (c === "(") paren++;
    else if (c === ")" && paren > 0) paren--;
    else if (c === "[") bracket++;
    else if (c === "]" && bracket > 0) bracket--;
    else if (brace === 0 && paren === 0 && bracket === 0) {
      if (c === "?" && expr[i + 1] !== "." && expr[i + 1] !== "?" && expr[i - 1] !== "?") {
        if (ternaryDepth === 0 && questionIdx === -1) questionIdx = i;
        ternaryDepth++;
      } else if (c === ":" && ternaryDepth > 0) {
        ternaryDepth--;
        if (ternaryDepth === 0 && questionIdx !== -1) {
          return { thenExpr: expr.slice(questionIdx + 1, i), elseExpr: expr.slice(i + 1) };
        }
      }
    }
    i++;
  }
  return null;
}

function stripOuterParens(expr) {
  let text = expr.trim();
  while (text.startsWith("(") && text.endsWith(")")) {
    if (findBalancedEnd(text, 0, "(", ")") !== text.length - 1) break;
    text = text.slice(1, -1).trim();
  }
  return text;
}

function staticLiteralExpr(expr) {
  const clean = stripOuterParens(expr);
  const simple = /^(?:"([^"]*)"|'([^']*)'|`([^`$]*)`)$/.exec(clean);
  if (simple) return simple.slice(1).find((part) => part !== undefined);
  const ternary = findTopLevelTernary(clean);
  if (!ternary) return undefined;
  const thenVal = staticLiteralExpr(ternary.thenExpr);
  const elseVal = staticLiteralExpr(ternary.elseExpr);
  if (thenVal === undefined || elseVal === undefined) return undefined;
  return thenVal.length >= elseVal.length ? thenVal : elseVal;
}

function staticControlLabel(node, variant) {
  if (labelBoxHidden(node, variant)) return "";
  const parts = node.selfClosing
    ? extractAttrValues(node.tagText, ["label", "text", "children"]).map((value) => value.kind === "quoted" ? value.body : staticLiteralExpr(value.body))
    : [...node.ownTexts.map((part) => part.text), ...node.ownExprs.map((part) => staticLiteralExpr(part.expr)),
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
    if (labelBoxTokens(ch).some(({ base }) => base === "truncate" || base === "text-ellipsis")) list.push(ch);
    list.push(...truncateDescendants(ch));
  }
  node._truncDescendants = list;
  return list;
}

const ACTION_ROW_SKIP_TAGS = new Set(["nav", "header", "ul", "ol", "li", "tr", "a", "button"]);
const ACTION_ROW_SKIP_ROLES = new Set(["tablist", "toolbar", "menubar"]);
const ACTION_ROW_BUTTON_SKIP_ROLES = new Set(["checkbox", "switch", "radio", "tab", "menuitem"]);
const ACTION_ROW_BLOCKED_DESCENDANT_TAGS = new Set([
  "ul",
  "ol",
  "table",
  "nav",
  "header",
  "footer",
  "aside",
  "main",
  "article",
  "section",
  "form",
  "dialog",
]);

function hasNodeRole(node, roleSet) {
  return extractAttrValues(node.tagText, ["role"]).some((v) => {
    const raw = v.kind === "quoted" ? v.body : extractJsStringChunks(v.body).join(" ");
    return raw.trim().toLowerCase().split(/\s+/).some((r) => roleSet.has(r));
  });
}

function isHiddenAttr(tagText) {
  return /\shidden(?:\s*=\s*(?:["'][^"']*["']|\{\s*true\s*\}|hidden\b)|(?=\s+(?:[A-Za-z_:@]|$)|\s*\/?>))/i.test(tagText);
}

const HIDDEN_CLASSES = ["hidden", "invisible", "opacity-0", "sr-only", "visually-hidden"];
const isHiddenDecl = (d) =>
  (d.prop === "display" && /^none$/i.test(d.value.trim())) ||
  (d.prop === "visibility" && /^hidden$/i.test(d.value.trim())) ||
  (d.prop === "opacity" && /^0(?:\.0+)?$/i.test(d.value.trim()));
const isOverrideDecl = (d) => Boolean(d && (d.inline || d.important));

function isVisuallyHiddenAtBase(node, { skipConditional = true, classes = null, inline = null } = {}) {
  const cacheable = skipConditional && classes === null && inline === null;
  if (cacheable && node._visuallyHiddenAtBase !== undefined) return node._visuallyHiddenAtBase;
  inline ??= getNodeInlineDecls(node);
  let result;
  if (isHiddenAttr(node.tagText) || inline.some(isHiddenDecl)) {
    result = true;
  } else {
    const active =
      classes ??
      (() => {
        const baseTokens = [];
        const maxBuckets = new Map(MAX_BREAKPOINT_PREFIXES.map((p) => [p, []]));
        for (const tok of extractTagClasses(node.tagText, LABEL_BOX_TOKEN_RE, skipConditional)) {
          const base = stripVariantPrefix(tok);
          const prefix = tok.slice(0, tok.length - base.length);
          if (!prefix) baseTokens.push(base);
          else if (maxBuckets.has(prefix)) maxBuckets.get(prefix).push(base);
        }
        const map = new Map();
        for (const layer of [baseTokens, ...maxBuckets.values()]) {
          for (const base of layer) setGroupedClass(map, base);
        }
        return new Set(map.values());
      })();
    result = HIDDEN_CLASSES.some((cls) => active.has(cls));
  }
  if (cacheable) node._visuallyHiddenAtBase = result;
  return result;
}

function isHiddenAtBase(node, { skipConditional = true, classes = null, inline = null } = {}) {
  const cacheable = skipConditional && classes === null && inline === null;
  if (cacheable && node._hiddenAtBase !== undefined) return node._hiddenAtBase;
  const result = isAriaHiddenAttr(node.tagText) || isVisuallyHiddenAtBase(node, { skipConditional, classes, inline });
  if (cacheable) node._hiddenAtBase = result;
  return result;
}

function isInlineFlexColumn(inline) {
  return inline.some(
    (d) =>
      (d.prop === "flex-direction" && /^column(?:-reverse)?$/i.test(d.value)) ||
      (d.prop === "flex-flow" && /\bcolumn(?:-reverse)?\b/i.test(d.value)),
  );
}

function baseFlexSource(baseClasses, inline) {
  const inlineDisplay = inline.findLast((d) => d.prop === "display")?.value?.toLowerCase();
  if (inlineDisplay) return inlineDisplay === "flex" || inlineDisplay === "inline-flex" ? "inline" : "blocked";
  if (baseClasses.has("flex") || baseClasses.has("inline-flex")) return "tw";
  return null;
}

const hasDisplayToken = (classes) => {
  for (const c of classes) if (LABEL_BOX_DISPLAY_RE.test(c)) return true;
  return false;
};

function isHorizontalFlexAtBase(baseClasses, inline, cssByProp = null) {
  if (cssByProp) {
    const displayDecl = cssByProp.get("display");
    if (isOverrideDecl(displayDecl)) {
      if (!/^(?:inline-)?flex$/i.test(displayDecl.value.trim())) return false;
    } else if (
      !baseClasses.has("flex") &&
      !baseClasses.has("inline-flex") &&
      (hasDisplayToken(baseClasses) || !/^(?:inline-)?flex$/i.test(displayDecl?.value?.trim() ?? ""))
    ) {
      return false;
    }
    const dirDecl = pickWinningProp(cssByProp, "flex-direction", "flex-flow");
    if (isOverrideDecl(dirDecl)) return !/\bcolumn(?:-reverse)?\b/i.test(dirDecl.value);
    if (baseClasses.has("flex-col") || baseClasses.has("flex-col-reverse")) return false;
    if (!baseClasses.has("flex-row") && !baseClasses.has("flex-row-reverse") && dirDecl && /\bcolumn(?:-reverse)?\b/i.test(dirDecl.value)) {
      return false;
    }
    return true;
  }
  const flexSrc = baseFlexSource(baseClasses, inline);
  if (flexSrc === "blocked" || !flexSrc) return false;
  if (baseClasses.has("flex-col") || baseClasses.has("flex-col-reverse")) return false;
  return !isInlineFlexColumn(inline);
}

function wrapsOrScrollsAtBase(baseClasses, inline) {
  const inlineWrap = inline.findLast((d) => d.prop === "flex-wrap")?.value?.toLowerCase();
  if (inlineWrap === "nowrap") return false;
  if (inlineWrap === "wrap" || inlineWrap === "wrap-reverse") return true;
  if (
    inline.some(
      (d) =>
        (d.prop === "flex-flow" && /\bwrap(?:-reverse)?\b/i.test(d.value)) ||
        ((d.prop === "overflow-x" || d.prop === "overflow") && /^(?:auto|scroll)$/i.test(d.value)),
    )
  ) {
    return true;
  }
  return (
    baseClasses.has("flex-wrap") ||
    baseClasses.has("flex-wrap-reverse") ||
    baseClasses.has("overflow-x-auto") ||
    baseClasses.has("overflow-x-scroll") ||
    baseClasses.has("overflow-auto") ||
    baseClasses.has("overflow-scroll")
  );
}

function isNonDialogMenuBody(node) {
  return (
    MENU_OR_POPOVER_BODY_TAG_RE.test(node.tagName) ||
    MENU_OR_POPOVER_COMPOUND_RE.test(node.tagName) ||
    /\brole\s*=\s*["']?(?:menu|listbox|menuitem)["']?/i.test(node.tagText)
  );
}

function isSkippedActionRowContainer(node, ancestors) {
  if (ACTION_ROW_SKIP_TAGS.has(node.tagLow)) return true;
  if (isButtonControl(node) || node.tagName.endsWith("Button")) return true;
  if (isListRow(node) || ancestors.some(isListRow)) return true;
  if (isMenuOrPopoverBody(node) || hasNodeRole(node, ACTION_ROW_SKIP_ROLES)) return true;
  if (ancestors.some((a) => hasNodeRole(a, ACTION_ROW_SKIP_ROLES) || isNonDialogMenuBody(a))) return true;
  return false;
}

function isVisibleActionButton(node) {
  if (!isButtonControl(node) && !node.tagName.endsWith("Button")) return false;
  if (node.tagName.endsWith("IconButton") || hasExplicitIsIconOnly(node.tagText)) return false;
  if (hasNodeRole(node, ACTION_ROW_BUTTON_SKIP_ROLES)) return false;
  if (isHiddenAtBase(node)) return false;
  return hasVisibleButtonText(node, (child) => labelBoxHidden(child, ""));
}

function actionRowSimultaneousGroups(buttons) {
  if (buttons.length < 2) return [];
  const armsByTernary = new Map();
  for (const btn of buttons) {
    for (const [id, arm] of btn.branchPath) {
      armsByTernary.set(id, (armsByTernary.get(id) ?? 0) | (arm === 0 ? 1 : 2));
    }
  }
  const splitIds = [...armsByTernary.entries()].filter(([, mask]) => mask === 3).map(([id]) => id).slice(0, 5);
  if (!splitIds.length) return [buttons];
  let assignments = [new Map()];
  for (const id of splitIds) {
    assignments = assignments.flatMap((prev) => [0, 1].map((arm) => new Map(prev).set(id, arm)));
  }
  return assignments.map((choice) =>
    buttons.filter((btn) => btn.branchPath.every(([id, arm]) => !choice.has(id) || choice.get(id) === arm)),
  );
}

function propagateBranchPath(nodes, baseBranch) {
  if (!baseBranch.length) return;
  for (const node of nodes) {
    node.branchPath = [...baseBranch, ...node.branchPath];
    propagateBranchPath(node.children, baseBranch);
  }
}

function triggerNodes(ch, triggerAttr) {
  if (ch._triggerNodes !== undefined) return ch._triggerNodes;
  const wrapper = parseMarkupElements(`<div>{${triggerAttr.body}}</div>`, ".tsx").roots[0];
  const nodes = wrapper ? wrapper.children : [];
  propagateBranchPath(nodes, ch.branchPath);
  ch._triggerNodes = nodes;
  return nodes;
}

function shouldStopActionRowDescent(node) {
  if (isHiddenAtBase(node)) return true;
  if (ACTION_ROW_BLOCKED_DESCENDANT_TAGS.has(node.tagLow) || CARD_BLOCK_TAGS.has(node.tagLow) || isListRow(node)) return true;
  if (isMenuOrPopoverBody(node) || hasNodeRole(node, ACTION_ROW_SKIP_ROLES)) return true;
  if (isSurfaceCard(node) || hasSubtreeTag(node, (d) => CARD_BLOCK_TAGS.has(d.tagLow))) return true;
  const classes = labelBoxClasses(node, "");
  const inline = getNodeInlineDecls(node);
  if (
    classes.has("flex-col") ||
    classes.has("flex-col-reverse") ||
    classes.has("grid") ||
    classes.has("inline-grid") ||
    wrapsOrScrollsAtBase(classes, inline)
  ) {
    return true;
  }
  return isInlineFlexColumn(inline) || inline.some((d) => d.prop === "display" && /^(?:inline-)?grid$/i.test(d.value));
}

// Two labeled buttons fit a phone, three in one row usually do not.
function hasOwnActionRow(node) {
  const classes = labelBoxClasses(node, "");
  const inline = getNodeInlineDecls(node);
  return (
    isHorizontalFlexAtBase(classes, inline) &&
    !wrapsOrScrollsAtBase(classes, inline) &&
    actionRowSimultaneousGroups(actionRowButtons(node)).some((group) => group.length >= 3)
  );
}

function actionRowButtons(container) {
  if (container._actionRowButtons !== undefined) return container._actionRowButtons;
  const buttons = [];
  const visit = (children, depth) => {
    for (const ch of children) {
      if (ch.tagName === "") {
        visit(ch.children, depth);
        continue;
      }
      if (isHiddenAtBase(ch)) continue;
      if (isButtonControl(ch) || ch.tagName.endsWith("Button")) {
        const triggerAttr =
          ch.tagLow !== "button" ? extractAttrValues(ch.tagText, ["trigger"]).find((v) => v.kind === "expr") : null;
        if (triggerAttr) visit(triggerNodes(ch, triggerAttr), depth + 1);
        else if (isVisibleActionButton(ch)) buttons.push(ch);
        continue;
      }
      if (depth >= 3) continue;
      if (isMenuOrPopoverWrapper(ch)) {
        visit(collectTriggerChildren(ch), depth + 1);
        continue;
      }
      if (shouldStopActionRowDescent(ch)) continue;
      if (hasOwnActionRow(ch)) continue;
      visit(ch.children, depth + 1);
    }
  };
  visit(container.children, 1);
  container._actionRowButtons = buttons;
  return buttons;
}

const DATE_INPUT_TYPES = new Set(["date", "month", "time", "datetime-local", "week"]);

function isBaseGridDisplay(classes, inline) {
  const inlineDisplay = inline.findLast((d) => d.prop === "display")?.value?.toLowerCase();
  const hasInlineGrid = inlineDisplay === "grid" || inlineDisplay === "inline-grid";
  const hasTwGrid = classes.has("grid") || classes.has("inline-grid");
  if (!hasTwGrid && !hasInlineGrid) return false;
  return !inlineDisplay || hasInlineGrid;
}

function parseTwGridColsCount(token) {
  if (!token.startsWith("grid-cols-") || token === "grid-cols-1" || token === "grid-cols-none" || token === "grid-cols-subgrid") return 0;
  const fixed = /^grid-cols-(\d+)$/.exec(token);
  if (fixed) return parseInt(fixed[1], 10);
  const arb = /^grid-cols-\[(.+)\]$/.exec(token);
  return arb ? countGridTemplateTracks(arb[1].replace(/_/g, " ")) : 0;
}

function baseGridColumnCount(node, baseClasses = labelBoxClasses(node, ""), inline = getNodeInlineDecls(node)) {
  if (node._baseGridCols !== undefined) return node._baseGridCols;
  let cols = 0;
  if (isBaseGridDisplay(baseClasses, inline)) {
    const inlineCols = inline.findLast((d) => d.prop === "grid-template-columns")?.value;
    if (inlineCols !== undefined) {
      const count = countGridTemplateTracks(inlineCols);
      cols = count >= 2 ? count : 0;
    } else {
      let lastArb = null;
      let maxFixed = 0;
      for (const token of baseClasses) {
        if (/^grid-cols-\[/.test(token)) lastArb = token;
        else maxFixed = Math.max(maxFixed, parseTwGridColsCount(token));
      }
      const count = lastArb !== null ? parseTwGridColsCount(lastArb) : maxFixed;
      cols = count >= 2 ? count : 0;
    }
  }
  node._baseGridCols = cols;
  return cols;
}

function isFullSpanGridItem(item, cols) {
  const inline = getNodeInlineDecls(item);
  const colDecl = inline.findLast((d) => d.prop === "grid-column")?.value;
  if (colDecl !== undefined) {
    if (/\b1\s*\/\s*-1\b/.test(colDecl)) return true;
    const spanMatch = /\bspan\s+(\d+)\b/i.exec(colDecl);
    return Boolean(spanMatch && parseInt(spanMatch[1], 10) >= cols);
  }
  const classes = labelBoxClasses(item, "");
  if (classes.has("col-span-full")) return true;
  const spanTok = [...classes].find((tok) => tok.startsWith("col-span-"));
  const m = spanTok && /^col-span-(\d+)$/.exec(spanTok);
  return Boolean(m && parseInt(m[1], 10) >= cols);
}

function isDateLikeInput(node) {
  if (node.tagLow !== "input" && !node.tagName.endsWith("Input")) return false;
  return extractAttrValues(node.tagText, ["type"]).some((v) => {
    const chunks = v.kind === "quoted" ? [v.body] : extractJsStringChunks(v.body);
    return chunks.some((chunk) => DATE_INPUT_TYPES.has(chunk.trim().toLowerCase()));
  });
}

function hasDateLikeInput(container, cols) {
  const visit = (node) => {
    if (isHiddenAtBase(node)) return false;
    if (isDateLikeInput(node)) return true;
    if (CARD_BLOCK_TAGS.has(node.tagLow) || isSurfaceCard(node) || isListRow(node)) return false;
    if (baseGridColumnCount(node) >= 2) return false;
    return unwrapFragments(node.children).some(visit);
  };
  return unwrapFragments(container.children).some((item) => {
    if (isHiddenAtBase(item) || isFullSpanGridItem(item, cols)) return false;
    return visit(item);
  });
}

function checkTightLabelBox(node, ancestors, emit, hiddenBaseAbove = false) {
  const report = (variant, problem) =>
    emit(node.openOffset, "tight-label-box", "review", problem, RULE_REMEDIES["tight-label-box"][variant]);
  const rail = CHROME_TAGS.has(node.tagLow);
  const control = labelBoxControl(node);
  const inline = getNodeInlineDecls(node);
  if ((rail || control) && hasLabelBoxWidth(new Set(labelBoxTokens(node).map(({ base }) => base)), inline)) {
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

  const baseClasses = labelBoxClasses(node, "");
  const hiddenAtBase = hiddenBaseAbove || isHiddenAtBase(node, { skipConditional: false, classes: baseClasses, inline });
  if (
    !hiddenAtBase &&
    !isSkippedActionRowContainer(node, ancestors) &&
    hasOwnActionRow(node)
  ) {
    return report("actionRow", "Horizontal flex row of labeled buttons has no wrap or mobile stack fallback.");
  }

  const baseGridCols = hiddenAtBase ? 0 : baseGridColumnCount(node, baseClasses, inline);
  if (baseGridCols >= 2 && hasDateLikeInput(node, baseGridCols)) {
    return report("dateGrid", "Multi-column grid at mobile base width contains a native date, month, or time input that can overflow or overlap on iOS Safari.");
  }

  const parent = ancestors.at(-1);
  if (!parent) return;
  const variants = labelBoxVariants([node, parent]);
  const growing = labelBoxTokens(node).some(({ base }) => ["flex-1", "grow", "flex-auto"].includes(base));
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

const NOTICE_TAG_RE = /^(?:Inline)?(?:Alert|Banner|Callout|Notice|Toast|Snackbar)$/;
const NOTICE_ROLES = new Set(["alert", "alertdialog", "status"]);
const isNotice = (n) => NOTICE_TAG_RE.test(n.tagName) || hasNodeRole(n, NOTICE_ROLES);
// The person must act: "Reconnect your calendar", "Sign in again", "Allow microphone access", "Grant permission"
const NOTICE_FIX_RE =
  /\b(?:reconnect|re-?authenticate|re-?authori[sz]e|(?:sign|log) in again|(?:allow|enable|grant|restore|update)\b[^.!?]{0,40}\b(?:access|permissions?))\b/i;
// The whole label must read as closing, since "Close and sign in" also carries the fix
const NOTICE_CLOSE_RE =
  /^(?:(?:dismiss|close|cancel|hide|ok|okay|got it|not now|later|x)(?: (?:(?:this|the) )?(?:alert|banner|dialog|message|notice|notification|toast))?|[×✕]|&times;)$/i;
// An action the notice receives from elsewhere may be the fix
const NOTICE_SLOT_RE = /\b(?:actions?|children|cta|buttons?|footer|link)\b/i;

function checkDeadEndNotice(node, ancestors, emit) {
  if (!isNotice(node) || ancestors.some(isNotice)) return;
  const controlsIn = (n) => n.children.flatMap((c) => (isInteractiveElement(c) ? [c] : controlsIn(c)));
  // An alert role often sits on the message alone, with its controls beside it
  const holder = controlsIn(node).length ? node : (ancestors.at(-1) ?? node);
  if ([node, holder].some((n) => NOTICE_SLOT_RE.test(n.tagText))) return;
  if (getSubtreeExprs(holder).some((expr) => NOTICE_SLOT_RE.test(expr))) return;
  const labels = controlsIn(holder).map((n) => {
    const named = extractAttrValues(n.tagText, ["aria-label", "label", "title"])
      .map((v) => (v.kind === "quoted" ? v.body : staticLiteralExpr(v.body)))
      .find(Boolean);
    return getSubtreeText(n) || named || "";
  });
  const message = [];
  const visit = (n) => {
    if (n !== node && isInteractiveElement(n)) return;
    message.push(...n.ownTexts.map((t) => t.text), ...n.ownExprs.flatMap((e) => extractJsStringChunks(e.expr)));
    n.children.forEach(visit);
  };
  visit(node);
  const asks = message.join(" ").replace(/\s+/g, " ").match(NOTICE_FIX_RE);
  // A control without a static label may be the fix, so only known close controls count against the notice
  if (!asks || !labels.length || !labels.every((label) => NOTICE_CLOSE_RE.test(label.trim()))) return;
  emit(
    node.openOffset,
    "dead-end-notice",
    "review",
    `Notice asks the person to "${asks[0]}" but its only control closes it.`,
    RULE_REMEDIES["dead-end-notice"],
  );
}

const MAX_HELPER_WORDS = 20;
const HELPER_TAG_RE = /^(?:p|(?:\w+\.)?\w*Description)$/;
const HELPER_TITLE_RE = /^(?:h[2-6]|(?:\w+\.)?\w*(?:Title|Heading))$/;
const isButtonLike = (n) => isInteractiveElement(n) && n.tagLow !== "a" && !/Link$/.test(n.tagName);

const countWords = (text) => text.split(/\s+/).filter(Boolean).length;
/** Count the words shown at once. Of several strings in one expression only the longest counts. */
const shownWords = (node) =>
  node.ownTexts.reduce((sum, t) => sum + countWords(t.text), 0) +
  node.ownExprs.reduce((sum, e) => sum + Math.max(0, ...extractJsStringChunks(e.expr).map(countWords)), 0) +
  node.children.reduce((sum, child) => sum + shownWords(child), 0);

/** Flag long static text under a heading whose own block already holds the control. */
function checkWordyHelperText(node, ancestors, emit) {
  if (!HELPER_TAG_RE.test(node.tagName) || [...ancestors, node].some((n) => n.tagLow === "article" || isNotice(n))) return;
  const words = shownWords(node);
  if (words <= MAX_HELPER_WORDS) return;
  const [parent, block] = ancestors.filter((a) => a.tagName).reverse();
  const siblings = unwrapFragments(parent?.children ?? []);
  if (!siblings.slice(0, siblings.indexOf(node)).some((n) => HELPER_TITLE_RE.test(n.tagName))) return;
  // The control sits in the text's own block or directly beside it, never in a neighboring section
  const isContent = (n) => /^(?:section|article|li|tr)$/.test(n.tagLow) || HELPER_TITLE_RE.test(n.tagName);
  const holdsControl = (n) => isButtonLike(n) || (!isContent(n) && !hasSubtreeTag(n, isContent) && hasSubtreeTag(n, isButtonLike));
  if (!hasSubtreeTag(parent, isButtonLike) && !unwrapFragments(block?.children ?? []).some(holdsControl)) return;
  emit(node.openOffset, "wordy-helper-text", "review", `${words} words of helper text beside a control.`, RULE_REMEDIES["wordy-helper-text"]);
}

const TAB_ROLES = new Set(["tab"]);
const PILL_STATUS_WORDS_RE =
  /^(?:pro|max|free|plus|team|enterprise|beta|alpha|new|live|draft|active|inactive|pending|connected|disconnected|failed|error|done|ready|synced|paused|archived|open|closed|merged|online|offline|verified|trial|default|optional|required|read only|admin|owner|member|viewer|guest|all|ok)$/i;

function isPlainTextPill(node, iconSymbols) {
  if (!PILL_TAGS.has(node.tagLow) || node.ownExprs.length > 0 || isInteractiveElement(node)) return false;
  const baseSet = getNodeBaseSet(node);
  const inline = getNodeInlineDecls(node);
  if (!isPillShape(node, baseSet, inline)) return false;
  let hasBorderOrBg = false;
  for (const b of baseSet) {
    if (b === "border" || (/^bg-/.test(b) && !/^bg-(?:transparent|none|white|black|background|surface|inherit|current)$/.test(b))) {
      hasBorderOrBg = true;
      break;
    }
  }
  if (!hasBorderOrBg) {
    hasBorderOrBg = inline.some(
      (d) => /^(?:border|border-color|background|background-color)$/.test(d.prop) && !/^(?:none|0|transparent)$/i.test(d.value.trim()),
    );
  }
  if (!hasBorderOrBg || isVisualOrIconNode(node, iconSymbols)) return false;
  if (hasSubtreeTag(node, (d) => d.ownExprs.length > 0 || isInteractiveElement(d) || isVisualOrIconNode(d, iconSymbols))) {
    return false;
  }
  const text = getSubtreeText(node);
  if (!/^[A-Z]/.test(text) || text.length > 24 || /\d/.test(text) || PILL_STATUS_WORDS_RE.test(text)) return false;
  return countWords(text) <= 3;
}

const PILL_ROSTER_SKIP_TAGS = new Set(["ul", "ol", "li", "table", "tr", "nav", "dialog"]);

function checkTextPillRoster(node, iconSymbols, emit) {
  const baseClasses = labelBoxClasses(node, "");
  const inline = getNodeInlineDecls(node);
  if (!isHorizontalFlexAtBase(baseClasses, inline)) return;
  const unwrapped = unwrapFragments(node.children);
  if (unwrapped.length < 3) return;
  const pills = [];
  for (let i = 0; i < unwrapped.length; i++) {
    const child = unwrapped[i];
    if (!isHiddenAtBase(child) && isPlainTextPill(child, iconSymbols)) pills.push(child);
    if (pills.length + (unwrapped.length - i - 1) < 3) return;
  }
  if (actionRowSimultaneousGroups(pills).some((group) => group.length >= 3)) {
    emit(
      node.openOffset,
      "decorative-brand-pill",
      "review",
      "Row of 3 or more text-only rounded pills without icons or logos.",
      RULE_REMEDIES["decorative-brand-pill"].pillRoster,
    );
  }
}

const EYEBROW_SKIP_ATTR_RE = /\b(?:breadcrumb|date|time|meta|count|version|author|byline|step|nav|status|badge|pill)\b/i;
const EYEBROW_MUTED_CLASS_RE = /^(?:text-(?:muted|secondary|subtle|zinc|slate|gray|neutral|stone|xs|sm)(?:-[\w/]+)?|opacity-\d+)$/;

function checkPlainEyebrow(headingNode, emit) {
  if (headingNode.tagLow !== "h1" || !headingNode.parent) return;
  const siblings = unwrapFragments(headingNode.parent.children).filter((ch) => ch.tagName);
  const idx = siblings.indexOf(headingNode);
  let prev = null;
  for (let i = idx - 1; i >= 0; i--) {
    const candidate = siblings[i];
    if (isHiddenAtBase(candidate) || areMutuallyExclusive(candidate, headingNode)) continue;
    prev = candidate;
    break;
  }
  if (!prev || (prev.tagLow !== "p" && prev.tagLow !== "span") || prev.ownExprs.length > 0) return;
  if (EYEBROW_SKIP_ATTR_RE.test(prev.tagText) || isInteractiveElement(prev)) return;
  if (hasSubtreeTag(prev, (d) => d.ownExprs.length > 0 || isInteractiveElement(d) || d.tagLow === "svg" || MEDIA_TAGS.has(d.tagLow) || isTinyDotElement(d))) {
    return;
  }
  const text = getSubtreeText(prev);
  if (!text || text.length > 60 || /\d{4}|^\d+\s+|[·•/›]/.test(text)) return;
  const words = countWords(text);
  if (words < 2 || words > 8) return;
  const baseSet = getNodeBaseSet(prev);
  const inline = getNodeInlineDecls(prev);
  let isMutedOrEyebrow = /\b(?:eyebrow|kicker|tagline|overline|lead-label|subtitle)\b/i.test(prev.tagText);
  if (!isMutedOrEyebrow) {
    for (const b of baseSet) {
      if (EYEBROW_MUTED_CLASS_RE.test(b)) {
        isMutedOrEyebrow = true;
        break;
      }
    }
  }
  if (!isMutedOrEyebrow) {
    isMutedOrEyebrow = inline.some((d) => {
      if (d.prop !== "color") return false;
      const v = d.value.trim();
      return /^var\(--(?:muted|secondary|subtle)/i.test(v) || (isNeutralCssColor(v) && /^#[5-9a-f]/i.test(v));
    });
  }
  if (!isMutedOrEyebrow) return;
  emit(
    prev.openOffset,
    "pulsing-kicker-badge",
    "review",
    "Plain muted eyebrow sits directly above `<h1>`.",
    RULE_REMEDIES["pulsing-kicker-badge"].plainEyebrow,
  );
}

const CONCRETE_ICON_ROOT_TAGS = new Set(["svg", "img", "span", "div"]);
const LOCAL_ICON_NAME_SRC = "Icon|[A-Z][A-Za-z0-9]*(?:Icon|Logo|Mark)";
const LOCAL_ICON_NAME_RE = new RegExp(`^(?:${LOCAL_ICON_NAME_SRC})$`);
const LOCAL_ICON_DEF_RE = new RegExp(
  `(?:^|[;\\n])\\s*(export\\s+(?:default\\s+)?)?(?:function\\s+(${LOCAL_ICON_NAME_SRC})?\\s*\\(|const\\s+(${LOCAL_ICON_NAME_SRC})\\s*(?::[^=]+)?=\\s*(?:\\([^)]*\\)|[A-Za-z_$][\\w$]*)\\s*=>)`,
  "g",
);
const ANON_DEFAULT_ARROW_RE = /(?:^|[;\n])\s*export\s+default\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g;
const LOCAL_ICON_VAR_RE = new RegExp(`\\b(?:const|let|var)\\s+(${LOCAL_ICON_NAME_SRC})\\b`, "g");
const HAS_LOCAL_ICON_NAME_RE = /(?:Icon|Logo|Mark)\b/;
const NAMED_EXPORT_RE = /(?:^|[;\n])\s*export\s*\{([^}]+)\}(?!\s*from\b)/g;
const DEFAULT_EXPORT_IDENT_RE = /(?:^|[;\n])\s*export\s+default\s+([A-Za-z_$][\w$]*)\s*(?:;|$|\n)/g;
const CSS_IMPORT_SPEC_RE = /\.(?:css|scss|less)(?:[?#]|$)/i;

function parseNamedSpecifiers(body) {
  const pairs = [];
  for (const raw of body.split(",")) {
    const item = raw.trim();
    if (!item || /^type\s+/.test(item)) continue;
    const parts = item.split(/\s+as\s+/);
    const source = parts[0].trim();
    const alias = (parts[1] ?? parts[0]).trim();
    if (source && alias) pairs.push([source, alias]);
  }
  return pairs;
}

const skipWs = (text, pos) => {
  while (pos < text.length && /\s/.test(text[pos])) pos++;
  return pos;
};

function readQuotedSpec(text, pos) {
  const q = text[pos];
  if (q !== '"' && q !== "'") return null;
  const end = skipQuoted(text, pos, { stopOnNewline: true, requireCloseOnLine: true });
  if (end <= pos + 1 || text[end - 1] !== q) return null;
  return { value: text.slice(pos + 1, end - 1), next: end };
}

function readIdent(text, pos) {
  let end = pos;
  while (end < text.length && /[A-Za-z0-9_$]/.test(text[end])) end++;
  return end > pos ? { value: text.slice(pos, end), next: end } : null;
}

function readClauseSpec(masked, pos, allowDefault) {
  let defaultName = "";
  let namedBody = null;
  let hasNamespace = false;
  if (allowDefault) {
    const first = readIdent(masked, pos);
    if (first?.value === "type") {
      const afterType = skipWs(masked, first.next);
      const nextCh = masked[afterType];
      if (nextCh === "{" || nextCh === "*") return { skip: true, next: first.next };
      const second = readIdent(masked, afterType);
      if (second && second.value !== "from") return { skip: true, next: first.next };
    }
    if (first && first.value !== "from") {
      defaultName = first.value;
      pos = skipWs(masked, first.next);
      if (masked[pos] === ",") pos = skipWs(masked, pos + 1);
    }
  }
  if (masked[pos] === "{") {
    const end = masked.indexOf("}", pos + 1);
    if (end === -1) return null;
    namedBody = masked.slice(pos + 1, end);
    pos = skipWs(masked, end + 1);
  } else if (masked[pos] === "*") {
    hasNamespace = true;
    pos = skipWs(masked, pos + 1);
    const asKw = readIdent(masked, pos);
    if (asKw?.value === "as") {
      const ns = readIdent(masked, skipWs(masked, asKw.next));
      if (!ns) return null;
      pos = skipWs(masked, ns.next);
    } else if (allowDefault) {
      return null;
    }
  } else if (!allowDefault) {
    return null;
  }
  const fromKw = readIdent(masked, pos);
  if (fromKw?.value !== "from") return null;
  const spec = readQuotedSpec(masked, skipWs(masked, fromKw.next));
  if (!spec) return { skip: true, next: fromKw.next };
  return { defaultName, namedBody, hasNamespace, spec };
}

/** Extract relative JS module bindings and ordered runtime imports/re-exports. */
export function extractRelativeImports(masked) {
  const bindings = new Map();
  const ordered = [];
  let i = 0;
  let atLineStart = true;
  while (i < masked.length) {
    const c = masked[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(masked, i, { stopOnNewline: true });
      atLineStart = false;
      continue;
    }
    if (c === "`") {
      i = skipTemplateLiteral(masked, i);
      atLineStart = false;
      continue;
    }
    if (c === "/" && isRegexStart(masked, i)) {
      i = skipRegexLiteral(masked, i);
      atLineStart = false;
      continue;
    }
    if (c === "\n" || c === ";") {
      atLineStart = true;
      i++;
      continue;
    }
    if (c === " " || c === "\t" || c === "\r") {
      i++;
      continue;
    }
    const isImport = atLineStart && c === "i" && masked.startsWith("import", i) && /[\s"'*{]/.test(masked[i + 6] ?? "");
    const isExport = atLineStart && c === "e" && masked.startsWith("export", i) && /[\s*{]/.test(masked[i + 6] ?? "");
    atLineStart = false;
    if (!isImport && !isExport) {
      i++;
      continue;
    }
    const pos = skipWs(masked, i + 6);
    if (isImport && (masked[pos] === '"' || masked[pos] === "'")) {
      const spec = readQuotedSpec(masked, pos);
      if (spec) {
        if (spec.value.startsWith(".")) {
          ordered.push({ kind: CSS_IMPORT_SPEC_RE.test(spec.value) ? "css" : "module", spec: spec.value });
        }
        i = spec.next;
        continue;
      }
      i += 6;
      continue;
    }
    const parsed = readClauseSpec(masked, pos, isImport);
    if (!parsed) {
      i += 6;
      continue;
    }
    if (parsed.skip) {
      i = parsed.next;
      continue;
    }
    const { defaultName, namedBody, hasNamespace, spec } = parsed;
    const namedPairs = namedBody !== null ? parseNamedSpecifiers(namedBody) : [];
    const isRuntime = isImport
      ? Boolean(defaultName || hasNamespace || namedPairs.length > 0 || (namedBody !== null && !namedBody.trim()))
      : Boolean(hasNamespace || namedPairs.length > 0);
    if (isRuntime && spec.value.startsWith(".")) {
      if (CSS_IMPORT_SPEC_RE.test(spec.value)) {
        if (isImport) ordered.push({ kind: "css", spec: spec.value });
      } else {
        if (isImport) {
          if (defaultName) bindings.set(defaultName, { spec: spec.value, importedName: "default" });
          for (const [importedName, localName] of namedPairs) bindings.set(localName, { spec: spec.value, importedName });
        }
        ordered.push({ kind: "module", spec: spec.value });
      }
    }
    i = spec.next;
  }
  return { bindings, ordered };
}

function collectBraceScopes(masked) {
  const root = { start: 0, end: masked.length, topLevel: true };
  const scopes = [root];
  const stack = [root];
  const scanRange = (from, to) => {
    let i = from;
    while (i < to) {
      const c = masked[i];
      if (c === '"' || c === "'") {
        i = skipQuoted(masked, i, { stopOnNewline: true });
        continue;
      }
      if (c === "`") {
        i = scanTemplateLiteral(masked, i, { limit: to, onInterp: (s, e) => scanRange(s + 2, e - 1) });
        continue;
      }
      if (c === "/" && isRegexStart(masked, i)) {
        i = skipRegexLiteral(masked, i);
        continue;
      }
      if (c === "{") {
        const s = { start: i + 1, end: to, topLevel: false };
        scopes.push(s);
        stack.push(s);
      } else if (c === "}" && stack.length > 1) {
        stack.pop().end = i;
      }
      i++;
    }
  };
  scanRange(0, masked.length);
  return scopes;
}

/** Pick the innermost `{ start, end }` entry containing `offset` (breaking ties by latest `start`). */
export function pickInnermostScope(scopes, offset) {
  let best = null;
  let bestSpan = Infinity;
  for (let i = 0; i < scopes.length; i++) {
    const s = scopes[i];
    if (s.start <= offset && offset < s.end) {
      const span = s.end - s.start;
      if (!best || span < bestSpan || (span === bestSpan && s.start > best.start)) {
        best = s;
        bestSpan = span;
      }
    }
  }
  return best;
}

function addLocalBinding(locals, name, entry) {
  let list = locals.get(name);
  if (!list) {
    list = [];
    locals.set(name, list);
  }
  list.push(entry);
}

function extractParamIconNames(paramText) {
  const names = [];
  let inType = false;
  let angleParenDepth = 0;
  const structStack = [];
  let i = 0;
  while (i < paramText.length) {
    const c = paramText[i];
    const top = structStack[structStack.length - 1];
    const inStructType = Boolean(top?.isType);
    if (c === "{" || c === "[") {
      structStack.push({ kind: c, isType: inType || inStructType });
      inType = false;
    } else if (c === "}" || c === "]") {
      if (structStack.length) structStack.pop();
      inType = false;
    } else if (c === "(" || c === "<") {
      angleParenDepth++;
    } else if (c === ")" || c === ">") {
      if (angleParenDepth > 0) angleParenDepth--;
    } else if (c === ",") {
      if (angleParenDepth === 0) inType = false;
    } else if (c === "=") {
      if (angleParenDepth === 0 && !inType && !inStructType) {
        let d = 0;
        i++;
        while (i < paramText.length) {
          const ch = paramText[i];
          if (ch === "(" || ch === "[" || ch === "{") d++;
          else if (ch === ")" || ch === "]" || ch === "}") {
            if (d > 0) d--;
            else {
              if (structStack.length) structStack.pop();
              break;
            }
          } else if (ch === "," && d === 0) {
            inType = false;
            break;
          }
          i++;
        }
      }
    } else if (c === ":") {
      if (angleParenDepth === 0 && !structStack.length) inType = true;
    } else if (!inType && !inStructType && angleParenDepth === 0 && /[A-Za-z_$]/.test(c)) {
      const id = readIdent(paramText, i);
      if (id) {
        const after = skipWs(paramText, id.next);
        const isAliasedKey = top?.kind === "{" && paramText[after] === ":";
        if (!isAliasedKey && LOCAL_ICON_NAME_RE.test(id.value)) names.push(id.value);
        i = id.next;
        continue;
      }
    }
    i++;
  }
  return names;
}

const isWordCh = (ch) => Boolean(ch && /[A-Za-z0-9_$]/.test(ch));
const TYPE_CONT_BEFORE_BRACE = new Set([":", "|", "&", "(", "[", "<", ",", "=", ">", "?"]);

function findFnBodyRange(masked, openParen) {
  const parenEnd = findBalancedEnd(masked, openParen, "(", ")");
  if (parenEnd === -1) return null;
  let pos = skipWs(masked, parenEnd + 1);
  let braceIdx = -1;
  if (masked[pos] === "{") {
    braceIdx = pos;
  } else {
    if (masked[pos] !== ":") return null;
    pos++;
    let depth = 0;
    let lastSig = ":";
    while (pos < masked.length) {
      const c = masked[pos];
      if (c === '"' || c === "'") {
        pos = skipQuoted(masked, pos, { stopOnNewline: true });
        lastSig = "x";
        continue;
      }
      if (c === "`") {
        pos = skipTemplateLiteral(masked, pos);
        lastSig = "x";
        continue;
      }
      if (c === ";" && depth === 0) return null;
      if (c === "(" || c === "[" || c === "<") {
        depth++;
      } else if (c === ")" || c === "]" || c === ">") {
        if (depth > 0) depth--;
      } else if (c === "{") {
        if (depth === 0 && !TYPE_CONT_BEFORE_BRACE.has(lastSig)) {
          braceIdx = pos;
          break;
        }
        const end = findBalancedEnd(masked, pos, "{", "}");
        if (end === -1) return null;
        pos = end + 1;
        lastSig = "}";
        continue;
      }
      if (!/\s/.test(c)) lastSig = c;
      pos++;
    }
  }
  if (braceIdx === -1) return null;
  const bodyEnd = findBalancedEnd(masked, braceIdx, "{", "}");
  return bodyEnd === -1 ? null : { parenEnd, bodyStart: braceIdx + 1, bodyEnd };
}

function readArrowBodyRange(masked, afterPos, { unwrapParens = false } = {}) {
  const pos = skipWs(masked, afterPos);
  const ch = masked[pos];
  if (ch === "{" || (unwrapParens && ch === "(")) {
    const bodyEnd = findBalancedEnd(masked, pos, ch, ch === "{" ? "}" : ")");
    return bodyEnd === -1 ? null : { bodyStart: pos + 1, bodyEnd };
  }
  let bodyEnd = pos;
  while (bodyEnd < masked.length && masked[bodyEnd] !== ";" && masked[bodyEnd] !== "\n") bodyEnd++;
  return { bodyStart: pos, bodyEnd };
}

function skipQuotedBack(masked, idx) {
  const quote = masked[idx];
  idx--;
  while (idx >= 0 && (masked[idx] !== quote || masked[idx - 1] === "\\")) idx--;
  return idx;
}

function findMatchingOpenParenBack(masked, closeIdx) {
  let depth = 0;
  for (let q = closeIdx; q >= 0; q--) {
    const ch = masked[q];
    if (ch === '"' || ch === "'") {
      q = skipQuotedBack(masked, q);
      continue;
    }
    if (ch === ")") depth++;
    else if (ch === "(") {
      depth--;
      if (depth === 0) return q;
    }
  }
  return -1;
}

const skipWsBack = (masked, idx) => {
  while (idx >= 0 && /\s/.test(masked[idx])) idx--;
  return idx;
};

function extractArrowParamText(masked, arrowPos) {
  const p = skipWsBack(masked, arrowPos - 1);
  if (p < 0) return "";
  const returnParam = (colonIdx) => {
    const beforeColon = skipWsBack(masked, colonIdx - 1);
    if (beforeColon < 0 || masked[beforeColon] !== ")") return null;
    const openIdx = findMatchingOpenParenBack(masked, beforeColon);
    if (openIdx === -1) return null;
    const beforeOpen = skipWsBack(masked, openIdx - 1);
    if (beforeOpen >= 0 && masked[beforeOpen] === "?") return null;
    return masked.slice(openIdx + 1, beforeColon);
  };
  let scanStart = p;
  if (masked[p] === ")") {
    const openIdx = findMatchingOpenParenBack(masked, p);
    if (openIdx <= 0) return openIdx === 0 ? masked.slice(1, p) : "";
    const prev = skipWsBack(masked, openIdx - 1);
    if (prev >= 0 && masked[prev] === ":") return returnParam(prev) ?? masked.slice(openIdx + 1, p);
    if (prev < 0 || (masked[prev] !== "|" && masked[prev] !== "&")) return masked.slice(openIdx + 1, p);
    scanStart = prev;
  }
  let depth = 0;
  for (let scan = scanStart; scan >= 0; scan--) {
    const ch = masked[scan];
    if (ch === '"' || ch === "'") {
      scan = skipQuotedBack(masked, scan);
      continue;
    }
    if (ch === ")" || ch === "]" || ch === "}" || ch === ">") depth++;
    else if (ch === "(" || ch === "[" || ch === "{" || ch === "<") {
      if (depth > 0) depth--;
      else break;
    } else if (depth === 0 && ch === ":") {
      const found = returnParam(scan);
      if (found !== null) return found;
      break;
    } else if (depth === 0 && (ch === ";" || ch === "=" || ch === "?" || ch === "{" || ch === ",")) {
      break;
    }
  }
  if (masked[p] === ")") {
    const openIdx = findMatchingOpenParenBack(masked, p);
    return openIdx !== -1 ? masked.slice(openIdx + 1, p) : "";
  }
  if (isWordCh(masked[p])) {
    let start = p;
    while (start > 0 && isWordCh(masked[start - 1])) start--;
    return masked.slice(start, p + 1);
  }
  return "";
}

function findFnParamScopes(masked) {
  const out = [];
  let pos = 0;
  while ((pos = masked.indexOf("function", pos)) !== -1) {
    if (isWordCh(masked[pos - 1]) || isWordCh(masked[pos + 8])) {
      pos += 8;
      continue;
    }
    let p = skipWs(masked, pos + 8);
    if (masked[p] === "*") p = skipWs(masked, p + 1);
    const id = readIdent(masked, p);
    if (id) p = skipWs(masked, id.next);
    if (masked[p] !== "(") {
      pos += 8;
      continue;
    }
    const parenEnd = findBalancedEnd(masked, p, "(", ")");
    if (parenEnd === -1) {
      pos += 8;
      continue;
    }
    const paramText = masked.slice(p + 1, parenEnd);
    if (HAS_LOCAL_ICON_NAME_RE.test(paramText)) {
      const range = findFnBodyRange(masked, p);
      if (range) out.push({ paramText, bodyStart: range.bodyStart, bodyEnd: range.bodyEnd });
    }
    pos = parenEnd + 1;
  }
  pos = 0;
  while ((pos = masked.indexOf("=>", pos)) !== -1) {
    const paramText = extractArrowParamText(masked, pos);
    if (paramText && HAS_LOCAL_ICON_NAME_RE.test(paramText)) {
      const body = readArrowBodyRange(masked, pos + 2, { unwrapParens: true });
      if (body) out.push({ paramText, ...body });
    }
    pos += 2;
  }
  return out;
}

/** Check whether an element or deferred icon root prevents shrinking at mobile width. */
export function hasElementOwnNoShrink(nodeOrInfo, cssLayers, { buttonClasses = null, itemTag = null, isDirectChild = false } = {}) {
  const itemClasses = nodeOrInfo.itemClasses ?? labelBoxClasses(nodeOrInfo, "");
  const itemInline = nodeOrInfo.inline ?? getNodeInlineDecls(nodeOrInfo);
  return resolveIconNoShrink({ itemClasses, itemInline, buttonClasses, itemTag, isDirectChild, cssLayers, widthPx: MOBILE_CSS_WIDTH });
}

const CLASS_PROP_NAMES = new Set(["className", "class", "class:list"]);
const STYLE_PROP_NAMES = new Set(["style"]);
const HIDDEN_PROP_NAMES = new Set(["hidden"]);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CLASS_ATTR_RE = new RegExp(`\\b(?:${[...CLASS_PROP_NAMES].map(escapeRe).join("|")})\\s*=`);
const STYLE_ATTR_RE = new RegExp(`\\b(?:${[...STYLE_PROP_NAMES].map(escapeRe).join("|")})\\s*=`);

function splitBalancedTopLevel(text, sepChar, firstOnly = false) {
  const parts = [];
  let start = 0;
  let depth = 0;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(text, i, { stopOnNewline: true });
      continue;
    }
    if (c === "`") {
      i = skipTemplateLiteral(text, i);
      continue;
    }
    if (c === "{" || c === "[" || c === "(" || c === "<") depth++;
    else if ((c === "}" || c === "]" || c === ")" || c === ">") && depth > 0) depth--;
    else if (c === sepChar && depth === 0) {
      if (firstOnly) return text.slice(0, i).trim();
      parts.push(text.slice(start, i));
      start = i + 1;
    }
    i++;
  }
  if (firstOnly) return text.trim();
  parts.push(text.slice(start));
  return parts;
}

const stripTopLevelSuffix = (text, stopChar) => splitBalancedTopLevel(text, stopChar, true);

const EXCL_CLASSNAME = 1;
const EXCL_CLASS = 2;
const EXCL_CLASS_LIST = 4;
const EXCL_STYLE = 8;
const EXCL_HIDDEN = 16;

function parseDestructuredProps(body, out) {
  let exclMask = 0;
  let rests = null;
  for (const raw of splitBalancedTopLevel(body, ",")) {
    const item = raw.trim();
    if (!item) continue;
    if (item.startsWith("...")) {
      const rest = readIdent(item, skipWs(item, 3));
      if (rest) {
        out.wholeProps.add(rest.value);
        (rests ??= []).push(rest.value);
      }
      continue;
    }
    const noDefault = stripTopLevelSuffix(item, "=");
    const m = /^(?:"([^"]+)"|'([^']+)'|([A-Za-z_$][\w$]*))(?:\s*:\s*([A-Za-z_$][\w$]*))?/.exec(noDefault);
    if (!m) continue;
    const key = m[1] ?? m[2] ?? m[3];
    const alias = m[4] ?? key;
    if (CLASS_PROP_NAMES.has(key)) {
      out.classProps.add(alias);
      exclMask |= key === "className" ? EXCL_CLASSNAME : key === "class" ? EXCL_CLASS : EXCL_CLASS_LIST;
    } else if (STYLE_PROP_NAMES.has(key)) {
      out.styleProps.add(alias);
      exclMask |= EXCL_STYLE;
    } else if (HIDDEN_PROP_NAMES.has(key)) {
      out.hiddenProps.add(alias);
      exclMask |= EXCL_HIDDEN;
    }
  }
  if (rests && exclMask) {
    out.restExcluded ??= new Map();
    for (const restName of rests) {
      out.restExcluded.set(restName, (out.restExcluded.get(restName) ?? 0) | exclMask);
    }
  }
}

function stripStringLiterals(expr) {
  if (!expr.includes('"') && !expr.includes("'")) return expr;
  let out = "";
  let i = 0;
  while (i < expr.length) {
    const c = expr[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(expr, i, { stopOnNewline: true });
      out += " ";
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function buildPropMatcher(names, wholeProps, memberNames) {
  const nameAlt = names.size ? [...names].map(escapeRe).join("|") : "";
  const wpAlt = wholeProps.size ? [...wholeProps].map(escapeRe).join("|") : "";
  const memAlt = [...memberNames].map(escapeRe).join("|");
  const bareParts = [];
  const refParts = [];
  if (nameAlt) {
    bareParts.push(`(?:${nameAlt})`);
    refParts.push(`(?<![A-Za-z0-9_$.])(?:${nameAlt})(?![A-Za-z0-9_$])`);
  }
  if (wpAlt) {
    bareParts.push(`(?:${wpAlt})\\s*\\??\\.\\s*(?:${memAlt})`);
    refParts.push(`(?<![A-Za-z0-9_$])(?:${wpAlt})\\s*\\??\\.\\s*(?:${memAlt})(?![A-Za-z0-9_$])`);
  }
  return {
    bare: bareParts.length ? new RegExp(`^(?:${bareParts.join("|")})$`) : null,
    ref: refParts.length ? new RegExp(refParts.join("|")) : null,
  };
}

function getPropMatchers(propInfo) {
  const sig = `${[...propInfo.wholeProps].join("\0")}|${[...propInfo.classProps].join("\0")}|${[...propInfo.styleProps].join("\0")}|${[...propInfo.hiddenProps].join("\0")}`;
  if (propInfo._sig === sig) return propInfo._matchers;
  propInfo._sig = sig;
  propInfo._matchers = {
    cls: buildPropMatcher(propInfo.classProps, propInfo.wholeProps, CLASS_PROP_NAMES),
    style: buildPropMatcher(propInfo.styleProps, propInfo.wholeProps, STYLE_PROP_NAMES),
    hidden: buildPropMatcher(propInfo.hiddenProps, propInfo.wholeProps, HIDDEN_PROP_NAMES),
  };
  return propInfo._matchers;
}

const exprIsBarePropRef = (expr, matcher) => Boolean(matcher.bare?.test(stripOuterParens(expr)));
const exprRefsProp = (expr, matcher) => Boolean(matcher.ref?.test(stripStringLiterals(expr)));

function extractComponentProps(paramText, bodyPrelude, ext) {
  const classExclMask = JS_EXTS.has(ext) ? EXCL_CLASSNAME : ext === ".astro" ? EXCL_CLASS | EXCL_CLASS_LIST : EXCL_CLASS;
  const out = { wholeProps: new Set(), classProps: new Set(), styleProps: new Set(), hiddenProps: new Set(), restExcluded: null, classExclMask, _sig: "", _matchers: null };
  if (JS_EXTS.has(ext) && paramText) {
    const firstRaw = splitBalancedTopLevel(paramText, ",")[0] ?? "";
    const first = stripTopLevelSuffix(stripTopLevelSuffix(firstRaw, "="), ":");
    if (first.startsWith("{") && first.endsWith("}")) {
      parseDestructuredProps(first.slice(1, -1), out);
    } else if (/^[A-Za-z_$][\w$]*$/.test(first)) {
      out.wholeProps.add(first);
    }
  } else if (ext === ".astro") {
    out.wholeProps.add("Astro.props");
  } else if (ext === ".vue") {
    out.wholeProps.add("$attrs");
  } else if (ext === ".svelte") {
    out.wholeProps.add("$$props");
    out.wholeProps.add("$$restProps");
    for (const m of bodyPrelude.matchAll(/\bexport\s+let\s+(className|class|style|hidden)\b/g)) {
      if (m[1] === "style") out.styleProps.add(m[1]);
      else if (m[1] === "hidden") out.hiddenProps.add(m[1]);
      else out.classProps.add(m[1]);
    }
  }
  if (!bodyPrelude || (!out.wholeProps.size && !out.classProps.size && !out.styleProps.size && !out.hiddenProps.size)) return out;
  for (const m of bodyPrelude.matchAll(/\b(?:const|let|var)\s*\{/g)) {
    const openIdx = m.index + m[0].length - 1;
    const closeIdx = findBalancedEnd(bodyPrelude, openIdx, "{", "}");
    if (closeIdx === -1) continue;
    const after = skipWs(bodyPrelude, closeIdx + 1);
    if (bodyPrelude[after] !== "=") continue;
    const rhsStart = skipWs(bodyPrelude, after + 1);
    let rhsEnd = rhsStart;
    while (rhsEnd < bodyPrelude.length && bodyPrelude[rhsEnd] !== ";" && bodyPrelude[rhsEnd] !== "\n") rhsEnd++;
    const rhs = bodyPrelude.slice(rhsStart, rhsEnd).trim();
    if (out.wholeProps.has(rhs) || (ext === ".svelte" && /^\$props\s*\(\s*\)$/.test(rhs))) {
      parseDestructuredProps(bodyPrelude.slice(openIdx + 1, closeIdx), out);
    }
  }
  for (const m of bodyPrelude.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([^;\n]+)/g)) {
    const id = m[1];
    const cleanInit = stripStringLiterals(m[2]);
    const matchers = getPropMatchers(out);
    if (!out.classProps.has(id) && matchers.cls.ref?.test(cleanInit)) out.classProps.add(id);
    if (!out.styleProps.has(id) && matchers.style.ref?.test(cleanInit)) out.styleProps.add(id);
    if (!out.hiddenProps.has(id) && matchers.hidden.ref?.test(cleanInit)) out.hiddenProps.add(id);
  }
  return out;
}

function analyzeStyleObjectExpr(expr, styleMatcher) {
  const entries = splitBalancedTopLevel(expr.slice(1, -1), ",");
  let lastSpreadIdx = -1;
  let lastShrinkIdx = -1;
  let refsStyle = false;
  for (let idx = 0; idx < entries.length; idx++) {
    const entry = entries[idx].trim();
    if (!entry) continue;
    if (entry.startsWith("...")) {
      if (exprRefsProp(entry.slice(3), styleMatcher)) {
        lastSpreadIdx = idx;
        refsStyle = true;
      }
      continue;
    }
    const km = /^(?:["']([^"']+)["']|([A-Za-z_$][\w$-]*))\s*:([\s\S]*)$/.exec(entry);
    if (!km) continue;
    const key = (km[1] ?? km[2]).toLowerCase();
    if (key === "flexshrink" || key === "flex-shrink" || key === "flex") {
      lastShrinkIdx = idx;
      if (exprRefsProp(km[3], styleMatcher)) refsStyle = true;
    }
  }
  if (lastSpreadIdx === -1) return refsStyle ? "after" : "none";
  return lastShrinkIdx > lastSpreadIdx ? "before" : "after";
}

function scanTagForwarding(tagText, propInfo) {
  let classForward = "none";
  let styleForward = "none";
  let hiddenOverridable = false;
  if (!propInfo || (!propInfo.wholeProps.size && !propInfo.classProps.size && !propInfo.styleProps.size && !propInfo.hiddenProps.size)) {
    return { classForward, styleForward, hiddenOverridable, hiddenAttr: null };
  }
  let hiddenAttr = false;
  const matchers = getPropMatchers(propInfo);
  scanTagAttrs(tagText, (entry) => {
    if (entry.kind === "spread") {
      if (entry.expr.startsWith("...")) {
        const restName = stripOuterParens(entry.expr.slice(3));
        if (propInfo.wholeProps.has(restName)) {
          const excl = propInfo.restExcluded?.get(restName) ?? 0;
          if ((excl & propInfo.classExclMask) !== propInfo.classExclMask) classForward = "replace";
          if (!(excl & EXCL_STYLE)) styleForward = "replace";
          if (!(excl & EXCL_HIDDEN)) hiddenOverridable = true;
        }
      }
      return;
    }
    const { name: attrName, valKind, value: expr } = entry;
    if (attrName.toLowerCase() === "hidden") {
      if (valKind === "expr" && exprIsBarePropRef(expr, matchers.hidden)) {
        hiddenOverridable = true;
        hiddenAttr = false;
      } else {
        hiddenOverridable = false;
        hiddenAttr = valKind === "bool" || valKind === "quoted" || (valKind === "expr" && /^\s*true\s*$/i.test(expr));
      }
    } else if (CLASS_PROP_NAMES.has(attrName)) {
      if (valKind !== "expr") classForward = "none";
      else if (exprIsBarePropRef(expr, matchers.cls)) classForward = "replace";
      else if (exprRefsProp(expr, matchers.cls)) classForward = "merge";
      else classForward = "none";
    } else if (STYLE_PROP_NAMES.has(attrName)) {
      if (valKind !== "expr") styleForward = "none";
      else if (expr.startsWith("{") && findBalancedEnd(expr, 0, "{", "}") === expr.length - 1) styleForward = analyzeStyleObjectExpr(expr, matchers.style);
      else if (exprIsBarePropRef(expr, matchers.style)) styleForward = "replace";
      else if (exprRefsProp(expr, matchers.style)) styleForward = "after";
      else styleForward = "none";
    }
  });
  return { classForward, styleForward, hiddenOverridable, hiddenAttr };
}

/** Merge root and call-site icon classes so caller display, visibility, and opacity override root tokens. */
export function mergeIconClasses(rootClasses, callSiteClasses) {
  if (!callSiteClasses?.size) return rootClasses;
  if (!rootClasses?.size) return callSiteClasses;
  const map = new Map();
  for (const cls of rootClasses) setGroupedClass(map, cls);
  for (const cls of callSiteClasses) setGroupedClass(map, cls);
  return new Set(map.values());
}

/** Check whether a resolved icon root remains visually hidden after applying forwarded props. */
export function isIconRootVisuallyHidden(rootInfo, itemClasses, inline, hasCallSiteHiddenFalse = false, hasCallSiteHiddenTrue = false) {
  if (rootInfo.hiddenOverridable ? hasCallSiteHiddenTrue || (rootInfo.hiddenAttr && !hasCallSiteHiddenFalse) : rootInfo.hiddenAttr) return true;
  if (inline?.length && inline.some((d) => d.prop === "display" || d.prop === "visibility" || d.prop === "opacity")) {
    const eff = winningDecls(inline);
    for (const d of eff.values()) {
      if (isHiddenDecl(d)) return true;
    }
  }
  return HIDDEN_CLASSES.some((cls) => itemClasses.has(cls));
}

function makeIconRootInfo(r, defLocalCss, propInfo) {
  if (!CONCRETE_ICON_ROOT_TAGS.has(r.tagLow)) return null;
  const { classForward, styleForward, hiddenOverridable, hiddenAttr } = scanTagForwarding(r.tagText, propInfo);
  return {
    tag: r.tagLow,
    itemClasses: labelBoxClasses(r, ""),
    inline: getNodeInlineDecls(r),
    defLocalCss,
    hiddenAttr: hiddenAttr ?? isHiddenAttr(r.tagText),
    hiddenOverridable,
    classForward,
    styleForward,
  };
}

const DECL_KW_RE = /\b(?:const|let|var)\b/;

function collectLocalIconComponents(masked, ext, fileName, roots, fileLocalCss, fileExports) {
  const rec = { default: null, named: new Map(), locals: new Map() };
  fileExports.set(fileName, rec);
  if (!JS_EXTS.has(ext)) {
    const visibleRoots = roots.filter((r) => r.tagLow !== "style" && r.tagLow !== "script");
    if (visibleRoots.length > 0) {
      let cachedProps = null;
      let prevEnd = 0;
      const infos = visibleRoots.map((r) => {
        if (!cachedProps || DECL_KW_RE.test(masked.slice(prevEnd, r.openOffset))) {
          cachedProps = extractComponentProps("", masked.slice(0, r.openOffset), ext);
        }
        prevEnd = r.openOffset;
        return makeIconRootInfo(r, fileLocalCss, cachedProps);
      });
      rec.default = infos.every(Boolean) ? infos : null;
    }
    return;
  }
  const hasIconName = HAS_LOCAL_ICON_NAME_RE.test(masked);
  const defs = [];
  const defKeySet = new Set();
  for (const m of masked.matchAll(LOCAL_ICON_DEF_RE)) {
    const exportPrefix = m[1] ?? "";
    const isDefault = /\bdefault\b/.test(exportPrefix);
    const name = m[2] ?? m[3] ?? "";
    if (!name && !isDefault) continue;
    const kwOffset = m.index + m[0].search(/\S/);
    if (name) defKeySet.add(`${name}:${kwOffset}`);
    defs.push({ index: kwOffset, end: m.index + m[0].length, isFn: m[3] === undefined, exported: Boolean(exportPrefix), isDefault, name });
  }
  for (const m of masked.matchAll(ANON_DEFAULT_ARROW_RE)) {
    defs.push({ index: m.index + m[0].search(/\S/), end: m.index + m[0].length, isFn: false, exported: true, isDefault: true, name: "" });
  }
  if (!defs.length && !hasIconName) return;
  const scopes = collectBraceScopes(masked);
  defs.sort((a, b) => a.index - b.index);
  let rootIdx = 0;
  for (const def of defs) {
    const range = def.isFn ? findFnBodyRange(masked, def.end - 1) : readArrowBodyRange(masked, def.end, { unwrapParens: true });
    if (!range) continue;
    const paramText = def.isFn ? masked.slice(def.end, range.parenEnd) : extractArrowParamText(masked, def.end - 2);
    while (rootIdx < roots.length && roots[rootIdx].openOffset < range.bodyStart) rootIdx++;
    const rootInfos = [];
    let hasConcreteOnly = true;
    let cachedProps = null;
    let prevEnd = range.bodyStart;
    for (let k = rootIdx; k < roots.length && roots[k].openOffset < range.bodyEnd; k++) {
      const r = roots[k];
      if (!cachedProps || DECL_KW_RE.test(masked.slice(prevEnd, r.openOffset))) {
        cachedProps = extractComponentProps(paramText, masked.slice(range.bodyStart, r.openOffset), ext);
      }
      prevEnd = r.openOffset;
      const info = makeIconRootInfo(r, fileLocalCss, cachedProps);
      if (!info) hasConcreteOnly = false;
      else rootInfos.push(info);
    }
    const resolvedInfos = rootInfos.length > 0 && hasConcreteOnly ? rootInfos : null;
    const scope = pickInnermostScope(scopes, def.index);
    if (def.name) {
      addLocalBinding(rec.locals, def.name, { start: scope.start, end: scope.end, rootInfos: resolvedInfos });
      if (scope.topLevel && def.exported && !def.isDefault && resolvedInfos) rec.named.set(def.name, resolvedInfos);
    }
    if (scope.topLevel && def.isDefault && resolvedInfos) rec.default = resolvedInfos;
  }
  if (hasIconName) {
    for (const m of masked.matchAll(LOCAL_ICON_VAR_RE)) {
      const name = m[1];
      if (defKeySet.has(`${name}:${m.index}`)) continue;
      const scope = pickInnermostScope(scopes, m.index);
      addLocalBinding(rec.locals, name, { start: scope.start, end: scope.end, rootInfos: null });
    }
    for (const fn of findFnParamScopes(masked)) {
      for (const name of extractParamIconNames(fn.paramText)) {
        addLocalBinding(rec.locals, name, { start: fn.bodyStart, end: fn.bodyEnd, rootInfos: null });
      }
    }
  }
  const topLevelBinding = (name) => {
    const list = rec.locals.get(name);
    return list?.find((b) => b.start === 0 && b.end === masked.length && b.rootInfos) ?? null;
  };
  for (const m of masked.matchAll(DEFAULT_EXPORT_IDENT_RE)) {
    const b = topLevelBinding(m[1]);
    if (b) rec.default = b.rootInfos;
  }
  for (const m of masked.matchAll(NAMED_EXPORT_RE)) {
    for (const [localName, exportedName] of parseNamedSpecifiers(m[1])) {
      const b = topLevelBinding(localName);
      if (b) rec.named.set(exportedName, b.rootInfos);
    }
  }
}

function checkFlexIconShrink(node, ancestors, iconSymbols, cssLayers, emit, getRelativeImports) {
  const isInlineControl =
    INLINE_CONTROL_TAGS.has(node.tagLow) ||
    INLINE_CONTROL_COMPONENTS.has(node.tagName) ||
    INLINE_CONTROL_TRIGGER_RE.test(node.tagName) ||
    (/\brole\s*=/i.test(node.tagText) && hasNodeRole(node, TAB_ROLES));
  if (!isInlineControl) return;
  const baseClasses = labelBoxClasses(node, "");
  const inline = getNodeInlineDecls(node);
  const cssByProp = resolveCssClassDecls(baseClasses, cssLayers, MOBILE_CSS_WIDTH, inline);
  if (!isHorizontalFlexAtBase(baseClasses, inline, cssByProp)) return;
  const wsDecl = cssByProp?.get("white-space");
  const wsVal = wsDecl?.value?.trim().toLowerCase();
  const hasNowrap = isOverrideDecl(wsDecl) ? wsVal === "nowrap" : baseClasses.has("whitespace-nowrap") || wsVal === "nowrap";
  const parent = ancestors.findLast((a) => a.tagName);
  const parentInGrid =
    Boolean(parent) &&
    (baseGridColumnCount(parent) >= 2 ||
      isCssMultiColGrid(resolveCssClassDecls(labelBoxClasses(parent, ""), cssLayers, MOBILE_CSS_WIDTH, getNodeInlineDecls(parent))));
  if (!hasNowrap && !parentInGrid) return;
  const useTwRemedy = baseClasses.has("flex") || baseClasses.has("inline-flex") || Boolean(cssByProp?.get("display")?.inline);
  const directIconItems = [];
  for (const ch of unwrapFragments(node.children)) {
    const isLocalIconComp = !iconSymbols.has(ch.tagName) && LOCAL_ICON_NAME_RE.test(ch.tagName);
    if (!isLocalIconComp && isVisuallyHiddenAtBase(ch)) continue;
    if (isInlineIconName(ch.tagName, iconSymbols)) directIconItems.push({ item: ch, isLocalIconComp });
    else if (isTransparentIconWrapper(ch) && hasDirectInlineIcon(ch, iconSymbols, isVisuallyHiddenAtBase)) directIconItems.push({ item: ch, isLocalIconComp });
  }
  if (!directIconItems.length) return;
  const vulnerable = [];
  for (const { item, isLocalIconComp } of directIconItems) {
    const isKnownIconLib = iconSymbols.has(item.tagName);
    const itemTag =
      item.tagLow === "svg" || isKnownIconLib
        ? "svg"
        : item.tagLow === "img" || (item.tagName === "Image" && !isLocalIconComp)
          ? "img"
          : null;
    const isDirectChild = item.parent === node || item.parent?.tagName === "";
    const callSiteClasses = labelBoxClasses(item, "");
    const callSiteInline = getNodeInlineDecls(item);
    const ownRes = hasElementOwnNoShrink({ itemClasses: callSiteClasses, inline: callSiteInline }, cssLayers, {
      buttonClasses: baseClasses,
      itemTag,
      isDirectChild,
    });
    if (ownRes === true && !isLocalIconComp) continue;
    if (hasSubtreeVisibleText(node, (n) => n === item || areMutuallyExclusive(n, item) || (n !== node && isVisuallyHiddenAtBase(n)))) {
      vulnerable.push({ item, ownRes, isLocalIconComp, isDirectChild, callSiteClasses, callSiteInline });
    }
  }
  if (vulnerable.length === 0) return;
  const deferItems = vulnerable.every(({ isLocalIconComp }) => isLocalIconComp)
    ? vulnerable.map(({ item, ownRes, isDirectChild, callSiteClasses, callSiteInline }) => {
        const hasCallSiteHiddenTrue = isHiddenAttr(item.tagText);
        return {
          name: item.tagName,
          isDirectChild,
          callSiteClasses,
          callSiteInline,
          hasCallSiteClass: CLASS_ATTR_RE.test(item.tagText),
          hasCallSiteStyle: STYLE_ATTR_RE.test(item.tagText),
          hasCallSiteHiddenFalse: /\bhidden\s*=\s*\{\s*false\s*\}/i.test(item.tagText),
          hasCallSiteHiddenTrue,
          callSiteProtected: ownRes === true || hasCallSiteHiddenTrue || isVisuallyHiddenAtBase(item),
        };
      })
    : null;
  emit(
    node.openOffset,
    "flex-icon-shrink",
    "review",
    `Horizontal flex <${node.tagName}> icon can shrink at narrow widths without \`shrink-0\`.`,
    RULE_REMEDIES["flex-icon-shrink"][useTwRemedy ? "tw" : "css"],
    deferItems
      ? {
          deferItems,
          nodeOffset: node.openOffset,
          buttonClasses: baseClasses,
          cssLayers,
          imports: getRelativeImports().bindings,
        }
      : null,
  );
}

export function scanMarkupStructure(
  masked,
  ext,
  ruleFilter,
  emit,
  cssLayerSets,
  iconTracker,
  fileName,
  fileLocalCss,
  getRelativeImports,
) {
  if (!masked.includes("<")) return;
  const on = (rule) => !ruleFilter || ruleFilter.has(rule);
  const { roots, allNodes } = parseMarkupElements(masked, ext);
  if (allNodes.length === 0) return;
  if (iconTracker && on("flex-icon-shrink")) {
    collectLocalIconComponents(masked, ext, fileName, roots, fileLocalCss, iconTracker.fileExports);
  }
  const layerSets = cssLayerSets?.length ? cssLayerSets : [[]];
  const iconSymbols = extractIconSymbols(masked);
  const ancestors = [];
  const walk = (node, hiddenAbove = false, hiddenBaseAbove = false, visuallyHiddenBaseAbove = false, inPillSkipAbove = false) => {
    const hidden = hiddenAbove || (on("crowded-row-actions") && hidesRowActions(node));
    const hiddenBase = hiddenBaseAbove || isHiddenAtBase(node);
    const visuallyHiddenBase = visuallyHiddenBaseAbove || isVisuallyHiddenAtBase(node);
    const inPillSkip = inPillSkipAbove || PILL_ROSTER_SKIP_TAGS.has(node.tagLow);
    if (on("header-legal-link")) checkHeaderLegalLink(node, ancestors, emit);
    if (on("decorative-brand-pill")) {
      checkDecorativeBrandPill(node, ancestors, allNodes, iconSymbols, emit);
      if (!inPillSkip) checkTextPillRoster(node, iconSymbols, emit);
    }
    if (on("pulsing-kicker-badge")) checkPlainEyebrow(node, emit);
    if (on("text-only-feature-grid")) {
      for (const cssLayers of layerSets) checkTextOnlyFeatureGrid(node, iconSymbols, cssLayers, emit);
    }
    if (on("crowded-row-actions") && isListRow(node) && !hidden && !isInsideMenuBodyPath(node, ancestors)) {
      checkRowActions(node, iconSymbols, emit);
    }
    if (on("unaligned-inline-icon")) checkUnalignedFlexControl(node, iconSymbols, emit);
    if (on("flex-icon-shrink") && !visuallyHiddenBase) {
      for (const cssLayers of layerSets) checkFlexIconShrink(node, ancestors, iconSymbols, cssLayers, emit, getRelativeImports);
    }
    if (on("dead-end-notice")) checkDeadEndNotice(node, ancestors, emit);
    if (on("wordy-helper-text")) checkWordyHelperText(node, ancestors, emit);
    if (on("tight-label-box")) checkTightLabelBox(node, ancestors, emit, hiddenBaseAbove);
    ancestors.push(node);
    for (const ch of node.children) walk(ch, hidden, hiddenBase, visuallyHiddenBase, inPillSkip);
    ancestors.pop();
  };
  for (const root of roots) walk(root);
  if (on("detached-account-logout")) checkDetachedAccountLogout(roots, masked, emit);
}
