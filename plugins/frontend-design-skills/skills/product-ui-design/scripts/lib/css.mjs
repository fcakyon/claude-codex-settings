// CSS declaration, stylesheet block, inline style, and Tailwind utility checks.

import {
  ACCENT_SEGMENT_RE,
  ACCENT_TOKEN_RE,
  CSS_BLUR_RE,
  CSS_EXTS,
  CSS_INSET_SHADOW_RE,
  JS_EXTS,
  MEDIA_SELECTOR_RE,
  MEDIA_TAGS,
  NEUTRAL_COLOR_TOKENS,
  NEUTRAL_ROLES,
  RULE_REMEDIES,
  STYLE_TAG_EXTS,
  TW_BORDER_STYLES,
  TW_BORDER_WIDTH_RE,
} from "./constants.mjs";
import {
  isRegexStart,
  maskSource,
  replaceSliceKeepingNewlines,
  scanTemplateLiteral,
  skipQuoted,
  skipRegexLiteral,
} from "./mask.mjs";

const STICKY_GAP = "Centering content in a full-height sticky box can leave a large gap below the intro.";

export function parseLengthPx(raw) {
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

export function isNeutralCssColor(raw) {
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

export function splitTopLevel(val, sepRe) {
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
export function parseDeclarations(text, baseOffset) {
  const decls = [];
  let i = 0;
  let start = 0;
  let depth = 0;
  const flush = (end) => {
    const chunk = text.slice(start, end);
    const colon = chunk.indexOf(":");
    if (colon <= 0) return;
    const prop = chunk.slice(0, colon).trim().toLowerCase();
    const rawVal = chunk.slice(colon + 1);
    const important = /\s*!important\s*$/i.test(rawVal);
    const value = rawVal.replace(/\s*!important\s*$/i, "").trim();
    if (/^[a-z-]+$/.test(prop) && value) {
      decls.push({ prop, value, important, offset: baseOffset + start + Math.max(0, chunk.search(/\S/)) });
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

function appendLayerOrder(target, names) {
  for (const name of names) {
    if (name && !target.includes(name)) target.push(name);
  }
}

/** Extract leaf/direct CSS rule blocks `{ selector, decls, media }` using balanced braces, where `media` lists the enclosing `@media` queries. */
export function parseCssBlocks(cssText, baseOffset, { includeTopLevel = false } = {}) {
  const blocks = [];
  const stack = [];
  const topDecls = [];
  const topMediaBlocks = [];
  const layerOrder = [];
  let anonLayerSeq = 0;
  let topLastPos = 0;
  let headerStart = 0;

  const mergeDeclsInOrder = (a, b) => (a.length && b.length ? [...a, ...b].sort((x, y) => x.offset - y.offset) : a.length ? a : b);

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
      if (stack.length === 0) {
        const stmt = cssText.slice(headerStart, i).trim();
        const lm = /^@layer\s+([^;{]+)$/i.exec(stmt);
        if (lm) appendLayerOrder(layerOrder, lm[1].split(",").map((part) => part.trim()));
      }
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
      let media = parent?.media ?? [];
      let layer = parent?.layer ?? "";
      let uncertainAt = Boolean(parent?.uncertainAt);
      if (isTransparentAt) {
        if (/^@media\b/i.test(rawSelector)) {
          const mediaQuery = rawSelector.slice(6).trim().replace(/\s+/g, " ").toLowerCase();
          if (mediaQuery) media = [...media, mediaQuery];
        } else if (/^@layer\b/i.test(rawSelector)) {
          const seg = rawSelector.slice(6).trim().replace(/\s+/g, " ") || `__anon_${++anonLayerSeq}`;
          layer = layer ? `${layer}.${seg}` : seg;
          appendLayerOrder(layerOrder, [layer]);
        } else {
          uncertainAt = true;
        }
      }
      stack.push({
        isTransparentAt,
        effectiveSelector,
        media,
        layer,
        uncertainAt,
        lastPos: i + 1,
        directDecls: [],
        pendingMediaBlocks: [],
      });
      headerStart = i + 1;
    } else if (c === "}" && stack.length > 0) {
      const frame = stack.pop();
      flushSpan(frame.directDecls, frame.lastPos, i);
      if (frame.effectiveSelector) {
        const parent = stack[stack.length - 1];
        const targetQueue = frame.isTransparentAt ? (parent ? parent.pendingMediaBlocks : includeTopLevel ? topMediaBlocks : null) : blocks;
        if (targetQueue) {
          if (frame.directDecls.length > 0) {
            targetQueue.push({ selector: frame.effectiveSelector, decls: frame.directDecls, media: frame.media, layer: frame.layer, uncertainAt: frame.uncertainAt });
          }
          for (const sub of frame.pendingMediaBlocks) {
            targetQueue.push({ ...sub, decls: mergeDeclsInOrder(frame.directDecls, sub.decls) });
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
    if (topDecls.length > 0) blocks.unshift({ selector: ":scope", decls: topDecls, media: [], layer: "", uncertainAt: false });
    for (const child of topMediaBlocks) {
      blocks.push({ ...child, decls: mergeDeclsInOrder(topDecls, child.decls) });
    }
  }

  blocks.layerOrder = layerOrder;
  return blocks;
}

export function getCssSegments(masked, ext) {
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

function extractBlurPx(decl) {
  if (!decl) return null;
  const bm = CSS_BLUR_RE.exec(decl.value);
  return bm ? { raw: bm[1], px: parseLengthPx(bm[1]) ?? 0 } : null;
}

// A selected nav, TOC, tab or list row may mark the current item with a rail up to 3px wide in CSS or Tailwind.
const isActiveRail = (isRail, px) => isRail && px <= 3;

function evaluateLeftBorder({ offset, widthPx, isAccent, hasLeftRadius, isBlockquote, isNavRail, suppressThinColorBar, remedies }, emit) {
  if (isActiveRail(isNavRail, widthPx)) return false;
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

const CONTAIN_TRAP_KEYWORDS = new Set(["layout", "paint", "strict", "content"]);
const CONTAIN_SAFE_KEYWORDS = new Set(["none", "size", "inline-size", "style"]);

function classifyContainValue(value) {
  const cleaned = value.replace(/\s*!important\s*$/i, "").trim();
  if (!cleaned) return "other";
  const tokens = splitTopLevel(cleaned, /\s/);
  if (tokens.some((tok) => CONTAIN_TRAP_KEYWORDS.has(tok.toLowerCase()))) return "trap";
  if (tokens.every((tok) => CONTAIN_SAFE_KEYWORDS.has(tok.toLowerCase()))) return "safe";
  return "other";
}

function compareDeclBeats(prev, next) {
  if (!prev) return true;
  const pImp = Boolean(prev.important);
  const nImp = Boolean(next.important);
  if (pImp !== nImp) return nImp;
  const pLayer = prev.layerRank ?? Infinity;
  const nLayer = next.layerRank ?? Infinity;
  if (pLayer !== nLayer) return pImp ? nLayer < pLayer : nLayer > pLayer;
  const pSpec = prev.specificity ?? 0;
  const nSpec = next.specificity ?? 0;
  if (pSpec !== nSpec) return nSpec > pSpec;
  return (next.order ?? 0) >= (prev.order ?? 0);
}

function layerRankOf(layerName, layerOrder) {
  if (!layerName) return Infinity;
  const idx = layerOrder?.indexOf(layerName) ?? -1;
  return idx >= 0 ? idx : -1;
}

function applyWinningDecls(byProp, decls, seqRef, extra = null) {
  for (const decl of decls) {
    const candidate = { ...decl, order: seqRef.value++, ...extra };
    if (compareDeclBeats(byProp.get(decl.prop), candidate)) byProp.set(decl.prop, candidate);
  }
  return byProp;
}

/** Map each property to its winning declaration, where a later one wins unless an earlier one is `!important`. */
function winningDecls(decls) {
  return applyWinningDecls(new Map(), decls, { value: 0 });
}

export function pickWinningProp(byProp, propA, propB) {
  const a = byProp.get(propA);
  const b = byProp.get(propB);
  if (!a) return b ?? null;
  if (!b) return a;
  return compareDeclBeats(a, b) ? b : a;
}

export function checkDeclarations(decls, { selector = "", tagName = "", syntax = "css", fallbackOffset = 0 }, emit) {
  const selLow = (selector || tagName).replace(/\s+/g, " ").trim().toLowerCase();
  const byProp = winningDecls(decls);
  const last = (prop) => byProp.get(prop);

  const isCssRule = Boolean(selector);
  const isBlockquote = isCssRule
    ? /(?:^|[\s>+~])blockquote(?:\b|$)/i.test(selLow) && !/(?:alert|callout|card|banner|notice)/i.test(selLow)
    : selLow === "blockquote";
  const isNavRail = /(?:aria-current|aria-selected|\.toc\b|\bnav\b|\btab\b)/i.test(selLow);
  // Bars drawn by pseudo-elements, shadows or gradients pass only on a selected state, never on a `.nav-card` or `.tab-panel`.
  const isSelectedRail = /(?:aria-current|aria-selected|\[data-(?:state|selected)|\.(?:is-)?(?:active|selected|current)\b)/i.test(selLow);
  const isTriangle =
    (parseLengthPx(last("width")?.value) === 0 && parseLengthPx(last("height")?.value) === 0) ||
    ["border-top", "border-bottom"].every((prop) => /^(?:[3-9]|\d{2,})px\b.*\btransparent$/i.test(last(prop)?.value ?? ""));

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
    if (leftPos === 0 && !hasRight && wPx !== null && wPx >= 2 && wPx <= 8 && stretchesY && hasBg && !isActiveRail(isSelectedRail, wPx)) {
      emit(
        (last("width") ?? decls[0]).offset || fallbackOffset,
        "left-accent-bar",
        "fix",
        `Pseudo-element draws a ${wPx}px vertical bar on the left edge.`,
        RULE_REMEDIES["left-accent-bar"].css,
      );
    }
  }

  // 4. box-shadow: inset left stripe (use last box-shadow decl)
  const boxShadowDecl = last("box-shadow");
  if (boxShadowDecl && boxShadowDecl.value.toLowerCase() !== "none") {
    for (const layer of splitTopLevel(boxShadowDecl.value, /,/)) {
      const insetMatch = CSS_INSET_SHADOW_RE.exec(layer);
      if (!insetMatch) continue;
      const xPx = parseLengthPx(insetMatch[1]) ?? 0;
      const blurPx = insetMatch[2] ? (parseLengthPx(insetMatch[2]) ?? 0) : 0;
      if (xPx >= 2 && xPx <= 8 && blurPx <= 2 && !/transparent\s*$/i.test(layer) && !isActiveRail(isSelectedRail, xPx)) {
        emit(
          boxShadowDecl.offset || fallbackOffset,
          "left-accent-bar",
          "fix",
          `Inset horizontal box-shadow (${insetMatch[1]} 0) fakes a left accent stripe.`,
          RULE_REMEDIES["left-accent-bar"].css,
        );
      }
    }
  }

  // 5. linear-gradient left stripe
  const bgDecl = last("background-image") ?? last("background");
  const gradientBar = bgDecl && /linear-gradient\(\s*(?:90deg|to\s+right)\s*,[^,]+?\s+([2-8])px\s*,\s*transparent/i.exec(bgDecl.value);
  if (gradientBar && !isActiveRail(isSelectedRail, Number(gradientBar[1]))) {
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
  if (pos === "sticky") {
    const viewport = ["height", "min-height", "block-size", "min-block-size"].map(last).find((decl) => /^100[sdl]?vh$/i.test(decl?.value));
    const column = /^column/i.test(last("flex-direction")?.value);
    const align = column ? ["justify-content"] : ["align-items", "align-content", "place-items", "place-content"];
    const centered = align.some((prop) => /^center\b/i.test(last(prop)?.value));
    if (viewport && centered) {
      emit(viewport.offset, "sticky-viewport-gap", "review", STICKY_GAP, RULE_REMEDIES["sticky-viewport-gap"]);
    }
  }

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
  if (bdFilter && !["sticky", "fixed", "absolute"].includes(pos) && !/(?:header|nav|navbar|dock|tab-?bar|modal|dialog|overlay|scrim|backdrop|drawer|popover|dropdown|tooltip|toast|composer|menu(?![-\w]))/i.test(selLow)) {
    const bdBlur = extractBlurPx(bdFilter);
    if (bdBlur && bdBlur.px >= 24) {
      emit(bdFilter.offset || fallbackOffset, "heavy-glass-panel", "review", `Heavy ${bdBlur.raw} backdrop blur on a static surface.`, RULE_REMEDIES["heavy-glass-panel"]);
    }
  }

  // 9. hover-scale-card (CSS rule-only)
  if (isCssRule && /:hover\b/i.test(selLow) && !/(?:^|[\s>+~])(?:img|svg|button)\b|icon|avatar|logo|slider-thumb|range-thumb|\.btn/i.test(selLow)) {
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

  // 11. layout-containment-trap
  const containDecl = last("contain");
  if (containDecl && classifyContainValue(containDecl.value) === "trap") {
    emit(containDecl.offset || fallbackOffset, "layout-containment-trap", "review", `\`contain: ${containDecl.value}\` traps \`position: fixed\` overlays inside this container.`, RULE_REMEDIES["layout-containment-trap"].css);
  }
}

const selectorList = (selector) => splitTopLevel(selector, /,/).map((sel) => sel.replace(/\s+/g, " "));
const CONTAINING_BLOCK_PROPS = ["backdrop-filter", "-webkit-backdrop-filter", "transform", "filter"];

const MEDIA_STEP = 0.001;
const MEDIA_LENGTH = String.raw`(\d*\.?\d+(?:px|r?em))`;
const MEDIA_WIDTH_FIRST = new RegExp(String.raw`(?<![\w-])width\s*([<>]=?)\s*${MEDIA_LENGTH}\b`, "g");
const MEDIA_LENGTH_FIRST = new RegExp(String.raw`${MEDIA_LENGTH}\s*([<>]=?)\s*width\b`, "g");
const flipOp = (op) => op.replace(/[<>]/, (c) => (c === "<" ? ">" : "<"));

const UNCERTAIN_MEDIA_RE = /,|\b(?:not|or)\b/;

/** Return the `[min, max]` viewport widths in px that every query in an `@media` stack allows, ignoring queries it cannot read as plain bounds. */
function mediaWidthRange(media) {
  let lo = 0;
  let hi = Infinity;
  const bound = (op, length) => {
    const px = parseLengthPx(length);
    if (op.startsWith(">")) lo = Math.max(lo, op === ">" ? px + MEDIA_STEP : px);
    else hi = Math.min(hi, op === "<" ? px - MEDIA_STEP : px);
  };
  for (const query of media) {
    if ((/\b(?:print|speech)\b/i.test(query) && !/\b(?:screen|all)\b/i.test(query)) || /\bnot\s+screen\b/i.test(query)) {
      return [Infinity, -Infinity];
    }
    if (UNCERTAIN_MEDIA_RE.test(query)) continue;
    const ranged = query.replace(/\((min|max)-width\s*:\s*([^)]+)\)/g, (_, kind, length) => `(width ${kind === "min" ? ">=" : "<="} ${length.trim()})`);
    for (const [, op, length] of ranged.matchAll(MEDIA_WIDTH_FIRST)) bound(op, length);
    for (const [, length, op] of ranged.matchAll(MEDIA_LENGTH_FIRST)) bound(flipOp(op), length);
  }
  return [lo, hi];
}

const isUncertainMedia = (block) => Boolean(block.uncertainAt) || block.media.some((q) => UNCERTAIN_MEDIA_RE.test(q));

/** Flag a rule whose blur, transform or filter traps a `position: fixed` rule nested under it in the same stylesheet and an overlapping `@media` width range. */
export function checkFixedDescendantTraps(blocks, emit) {
  const indexed = blocks.map((block) => ({ block, byProp: winningDecls(block.decls), widths: mediaWidthRange(block.media) }));
  const fixedRules = indexed
    .filter(({ byProp }) => /^fixed\b/i.test(byProp.get("position")?.value.trim() ?? ""))
    .flatMap(({ block, widths }) => selectorList(block.selector).map((selector) => ({ selector, widths })));
  if (fixedRules.length === 0) return;
  for (const { block, byProp, widths } of indexed) {
    const trap = CONTAINING_BLOCK_PROPS.map((prop) => byProp.get(prop)).find((d) => d && !/^none\b/i.test(d.value.trim()));
    if (!trap) continue;
    // A pseudo-element such as `header::before` can blur without becoming the containing block.
    const ancestors = selectorList(block.selector).filter((sel) => !sel.includes("::"));
    const nested = fixedRules.find(
      (fixed) =>
        Math.max(widths[0], fixed.widths[0]) <= Math.min(widths[1], fixed.widths[1]) &&
        ancestors.some((anc) => fixed.selector.startsWith(anc) && /^(?:\s+|\s*>\s*)[^\s>+~]/.test(fixed.selector.slice(anc.length))),
    );
    if (nested) {
      emit(trap.offset, "layout-containment-trap", "review", `\`${trap.prop}\` on \`${block.selector}\` makes it the containing block for the fixed \`${nested.selector}\`, so it scrolls and clips with that ancestor.`, RULE_REMEDIES["layout-containment-trap"].ancestor);
    }
  }
}

export function stripVariantPrefix(cls) {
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

/** Return the width in px of a narrow bar token such as `w-0.5` or `w-[3px]`, or null. */
function narrowBarPx(b) {
  const m = /^(?:w-(0\.5|1|1\.5)|(?:min-)?w-\[([2-8])px\])$/.exec(b);
  return m ? (m[2] ? Number(m[2]) : Number(m[1]) * 4) : null;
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

const FOCUS_GAP_RE = /^(.*?focus(?:-visible|-within)?:)(ring|outline)-offset-(?:\[\d*)?[1-9]/;
const FOCUS_LINE_CANCEL_RE = /^!?(?:border-(?:0|none|transparent|\[0.*\]|.+\/0)|(?:ring|outline)-offset-(?:0|\[0.*\])|ring-inset)!?$/;

export function analyzeClassTokens(tokens, offset, tagName, isEmptyTag, fullTagText, emit) {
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
  let insetTw = null;
  let hoverScaleToken = "";
  let barNarrow = false;
  let barStretch = false;
  let barBg = false;
  let hasAnimateOrCursor = false;
  let hasBaseContainNone = false;
  let baseContainToken = "";
  let impContainToken = "";
  let variantContainToken = "";

  for (const tok of tokens) {
    if (tok.startsWith("before:") || tok.startsWith("after:")) {
      const pseudo = tok.startsWith("before:") ? "before" : "after";
      const sub = tok.slice(pseudo.length + 1);
      if (!pseudoSides.has(pseudo)) pseudoSides.set(pseudo, { edge: false, narrowPx: null, stretch: false, bg: false });
      const st = pseudoSides.get(pseudo);
      const barPx = narrowBarPx(sub);
      if (sub === "left-0" || sub === "start-0") st.edge = true;
      else if (barPx !== null) st.narrowPx = barPx;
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

    const insetBar = /^shadow-\[inset_([2-8])px_0(?:px)?_/i.exec(b);
    if (!insetTw && insetBar) insetTw = { token: b, px: Number(insetBar[1]) };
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

    if (narrowBarPx(b) !== null) barNarrow = true;
    if (isStretchBarToken(b)) barStretch = true;
    if (isSolidBgToken(b)) barBg = true;
    if (b.startsWith("animate-") || b.startsWith("cursor-")) hasAnimateOrCursor = true;
    const isImp = b.startsWith("!") || b.endsWith("!");
    const bare = isImp ? b.slice(b.startsWith("!") ? 1 : 0, b.endsWith("!") ? -1 : undefined) : b;
    let containVal = "";
    const isArbContain = /^\[contain:[^\]]+\]$/i.test(bare);
    if (bare.startsWith("contain-")) containVal = bare.slice("contain-".length);
    else if (isArbContain) containVal = bare.slice("[contain:".length, -1).replace(/_/g, " ");
    if (containVal) {
      const cls = classifyContainValue(containVal);
      if (cls === "trap") {
        if (tok !== b) variantContainToken = tok;
        else if (isImp) impContainToken = tok;
        else baseContainToken = tok;
      } else if (tok === b && (bare === "contain-none" || (isArbContain && cls === "safe"))) {
        hasBaseContainNone = true;
        if (isImp) impContainToken = "";
      }
    }
  }

  const fallbackColor = borderColors.find(isAccentTwColor) ?? borderColors[0] ?? "";
  const effectiveLeftColor = leftBorderColor || fallbackColor;
  const effectiveTopColor = topBorderColor || fallbackColor;
  const isNavOrTab = /role=["']?(?:tab|tablist)|aria-current|aria-selected/i.test(fullTagText);
  const isSelectedTag = /aria-current|aria-selected/i.test(fullTagText);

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
    if (st.edge && st.narrowPx !== null && st.stretch && st.bg && !isActiveRail(isSelectedTag, st.narrowPx)) {
      emit(offset, "left-accent-bar", "fix", `Pseudo-element \`${pseudo}:\` draws a vertical left stripe.`, RULE_REMEDIES["left-accent-bar"].tw);
    }
  }

  if (insetTw && !isActiveRail(isSelectedTag, insetTw.px)) {
    emit(offset, "left-accent-bar", "fix", `Inset shadow \`${insetTw.token}\` draws a left edge stripe.`, RULE_REMEDIES["left-accent-bar"].tw);
  }

  if (!emittedBorderStripe && isEmptyTag && (tagLow === "div" || tagLow === "span") && !hasAnimateOrCursor && !(baseSet.has("absolute") && baseSet.has("-translate-x-1/2") && !baseSet.has("left-0")) && barNarrow && barStretch && barBg && !/splitter|resize|divider|separator|cursor|caret/i.test(fullTagText)) {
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

  if (baseSet.has("sticky")) {
    // Only combine utilities that can apply together in the same variant.
    for (const token of tokens.filter((t) => /(?:^|:)sticky$/.test(t))) {
      const prefix = token.slice(0, token.lastIndexOf("sticky"));
      const has = (key) => tokens.includes(key) || tokens.includes(prefix + key);
      const column = has("flex-col") || has("flex-col-reverse");
      const centered = column ? has("justify-center") : ["items-center", "content-center", "place-items-center", "place-content-center"].some(has);
      if (!centered || !tokens.some((t) => /^(?:min-)?h-(?:screen|[sdl]vh|\[100[sdl]?vh\])$/.test(t.startsWith(prefix) ? t.slice(prefix.length) : t))) continue;
      emit(offset, "sticky-viewport-gap", "review", STICKY_GAP, RULE_REMEDIES["sticky-viewport-gap"]);
      break;
    }
  }

  const isChromeOrScrim = tagLow === "header" || tagLow === "nav" || ["sticky", "fixed", "absolute", "inset-0"].some((c) => baseSet.has(c)) || hasBlackAlphaBg;
  if (!isChromeOrScrim && (heavyBlurTw || (hasCardRadius && hasBackdropBlur && hasFrostedWhiteBg))) {
    emit(offset, "heavy-glass-panel", "review", "Heavy glassmorphic blur on a non-navigation card or panel.", RULE_REMEDIES["heavy-glass-panel"]);
  }

  if (hoverScaleToken && hasCardRadius && tagLow !== "img" && tagLow !== "svg" && tagLow !== "button" && !hasSizeToken && !/avatar|icon|logo/i.test(fullTagText)) {
    emit(offset, "hover-scale-card", "review", `Card scales on hover (\`${hoverScaleToken}\`).`, RULE_REMEDIES["hover-scale-card"]);
  }

  if (baseSet.has("transition-all")) {
    emit(offset, "transition-all", "fix", "Uses `transition-all` instead of explicit transition properties.", RULE_REMEDIES["transition-all"].tw);
  }

  // A gap leaves the border visible beside the focus line. A token that cancels either one, or a ternary between class strings, clears the finding.
  const gap = tokens.find((tok) => FOCUS_GAP_RE.test(tok));
  if (gap && !/\?[\w\s(]*["'`]/.test(fullTagText)) {
    const [, variant, line] = FOCUS_GAP_RE.exec(gap);
    if (
      tokens.some((tok) => tok.startsWith(variant + line) && /^(?:-[1-9]|-\[\d.*\])?$/.test(tok.slice(variant.length + line.length))) &&
      tokens.some((tok) => /^border(?:-[1-9]\d*|-\[\d.*\])?$/.test(tok)) &&
      ![...baseSet].some((b) => FOCUS_LINE_CANCEL_RE.test(b) || (line === "outline" && /^!?outline-(?:none|hidden)!?$/.test(b)))
    ) {
      emit(offset, "double-focus-line", "review", `\`${gap}\` draws a second line outside the border.`, RULE_REMEDIES["double-focus-line"]);
    }
  }

  const containTok = impContainToken || (hasBaseContainNone ? "" : baseContainToken) || variantContainToken;
  if (containTok) {
    emit(offset, "layout-containment-trap", "review", `Class \`${containTok}\` traps \`position: fixed\` overlays inside this element.`, RULE_REMEDIES["layout-containment-trap"].tw);
  }

  return baseSet;
}

const UNITLESS_STYLE_PROPS = new Set([
  "flex-shrink",
  "flex-grow",
  "flex",
  "opacity",
  "z-index",
  "line-height",
  "order",
  "font-weight",
]);

export function parseInlineStyleObject(text, baseOffset) {
  const decls = [];
  for (const m of text.matchAll(/\b([A-Za-z-]+)\s*:\s*(?:"([^"]*)"|'([^']*)'|(\d+(?:\.\d+)?))/g)) {
    const rawProp = m[1];
    const prop = rawProp.includes("-") ? rawProp.toLowerCase() : rawProp.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    const value = (m[2] ?? m[3] ?? (UNITLESS_STYLE_PROPS.has(prop) ? m[4] : `${m[4]}px`)).trim();
    decls.push({ prop, value, offset: baseOffset + m.index });
  }
  return decls;
}

export const DESKTOP_CSS_WIDTH = 1024;
export const MOBILE_CSS_WIDTH = 320;
export const CARD_SURFACE_PROPS = ["border", "border-color", "background", "background-color", "box-shadow"];
const CARD_SURFACE_PROP_SET = new Set(CARD_SURFACE_PROPS);
const RADIUS_PROPS = [
  "border-radius",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
  "border-start-start-radius",
  "border-start-end-radius",
  "border-end-start-radius",
  "border-end-end-radius",
];
const CSS_CTX_ICON_PROPS = new Set(["flex", "flex-shrink"]);
const CSS_CTX_GRID_PROPS = new Set(["display", "grid-template-columns"]);
const CSS_CTX_FLEX_PROPS = new Set(["display", "grid-template-columns", "flex-direction", "flex-flow", "white-space", ...CSS_CTX_ICON_PROPS]);
const CSS_CTX_CARD_PROPS = new Set([...CARD_SURFACE_PROPS, ...RADIUS_PROPS]);
const RESPONSIVE_RISK_PROPS = new Set([
  "grid-template-columns",
  "display",
  "overflow",
  "overflow-x",
  "column-gap",
  "gap",
  "white-space",
  "text-overflow",
]);

export const isSurfaceDeclValue = (val) => Boolean(val && !/^(?:none|0|0px|transparent)$/i.test(val.trim()));
export const isCardSurfaceDecl = (decl) => CARD_SURFACE_PROP_SET.has(decl.prop) && isSurfaceDeclValue(decl.value);

export function createCssContext() {
  return {
    classes: new Map(),
    icons: new Map(),
    layerOrder: [],
    seq: 0,
  };
}

const NUMBER_RE = /^\d+(?:\.\d+)?$/;

/** Resolve whether `flex-shrink` / `flex` declarations (array or pre-resolved Map) prevent shrinking. */
export function resolveNoShrinkDecls(target) {
  if (!target) return null;
  const resolved = target instanceof Map ? target : target.length ? winningDecls(target) : null;
  if (!resolved) return null;
  const winner = pickWinningProp(resolved, "flex-shrink", "flex");
  if (!winner) return null;
  if (winner.prop === "flex-shrink") {
    const v = winner.value.trim();
    return NUMBER_RE.test(v) ? parseFloat(v) === 0 : null;
  }
  const v = winner.value.trim().toLowerCase();
  if (v === "none") return true;
  const parts = splitTopLevel(v, /\s/);
  return parts.length >= 2 && NUMBER_RE.test(parts[0]) && NUMBER_RE.test(parts[1]) && parseFloat(parts[1]) === 0;
}

function gridTemplateMinWidthPx(value) {
  const cleaned = value.trim();
  if (!cleaned || /^(?:none|subgrid)$/i.test(cleaned)) return { tracks: 0, minPx: 0 };
  const parts = splitTopLevel(cleaned.replace(/\[[^\]]*\]/g, " "), /\s/);
  if (parts.length === 1 && /^repeat\(\s*auto-(?:fit|fill)\s*,/i.test(parts[0])) return { tracks: 0, minPx: 0 };
  let tracks = 0;
  let minPx = 0;
  for (const track of parts) {
    const rep = /^repeat\(\s*(\d+)\s*,([\s\S]+)\)$/i.exec(track);
    if (rep) {
      const inner = gridTemplateMinWidthPx(rep[2]);
      const count = parseInt(rep[1], 10);
      tracks += count * Math.max(1, inner.tracks);
      minPx += count * inner.minPx;
      continue;
    }
    tracks++;
    const mm = /^minmax\(\s*([^,]+),/i.exec(track);
    const px = parseLengthPx(mm ? mm[1] : track);
    if (px !== null && px > 0) minPx += px;
  }
  return { tracks, minPx };
}

export function countGridTemplateTracks(value) {
  return gridTemplateMinWidthPx(value).tracks;
}

function simpleClassName(singleSelector) {
  const m = /^\.([A-Za-z_-][A-Za-z0-9_-]*)$/.exec(singleSelector.trim());
  return m ? m[1] : null;
}

function parseIconSelector(singleSelector) {
  const m = /^\.([A-Za-z_-][A-Za-z0-9_-]*)(?:\s*(>)\s*|\s+)(svg|img)$/i.exec(singleSelector.trim());
  return m ? { owner: m[1], direct: Boolean(m[2]), tag: m[3].toLowerCase() } : null;
}

const isGridDisplay = (display) => !display || display === "grid" || display === "inline-grid";

function effectiveHorizontalOverflow(byProp) {
  const winner = pickWinningProp(byProp, "overflow-x", "overflow");
  if (!winner) return "";
  const val = winner.value.trim().toLowerCase();
  return winner.prop === "overflow" ? (val.split(/\s+/)[0] ?? "") : val;
}

const isScrollableDecl = (byProp) => /^(?:auto|scroll)$/.test(effectiveHorizontalOverflow(byProp));

const hasWorkingEllipsisDecl = (byProp) =>
  /^ellipsis$/i.test(byProp.get("text-overflow")?.value?.trim() ?? "") &&
  /^(?:hidden|clip)$/.test(effectiveHorizontalOverflow(byProp));

function effectiveColumnGapPx(byProp) {
  const winner = pickWinningProp(byProp, "column-gap", "gap");
  if (!winner) return 0;
  const parts = winner.value.trim().split(/\s+/);
  const tok = winner.prop === "gap" && parts.length >= 2 ? parts[1] : parts[0];
  return parseLengthPx(tok) ?? 0;
}

const CONTROL_SELECTOR_RE = /(?:^|[\s>+~.])(?:[\w-]*?(?:tab|btn|button|chip|pill)|a)(?=$|[\s.:[#>,+~])/i;
const NOT_CONTROL_CONTAINER_RE = /\b(?:tab-?(?:list|bar|panel|group)|panels?|groups?|wrapper|container|header|nav\s+a|icon-button|badge)\b/i;

function appendContextEntry(map, name, entry) {
  let list = map.get(name);
  if (!list) {
    list = [];
    map.set(name, list);
  }
  list.push(entry);
}

function pickContextDecls(decls, propSet) {
  const out = [];
  for (const d of decls) {
    if (propSet.has(d.prop)) out.push({ prop: d.prop, value: d.value, important: Boolean(d.important) });
  }
  return out;
}

/** Collect simple-selector and direct icon CSS declarations with media bounds, layer, and cascade order. */
export function collectCssContext(blocks, ctx = createCssContext(), ruleFilter = null) {
  if (blocks.layerOrder?.length) appendLayerOrder(ctx.layerOrder, blocks.layerOrder);
  const needCard = !ruleFilter || ruleFilter.has("text-only-feature-grid");
  const needIcons = !ruleFilter || ruleFilter.has("flex-icon-shrink");
  const classProps = new Set(CSS_CTX_GRID_PROPS);
  if (needCard) for (const p of CSS_CTX_CARD_PROPS) classProps.add(p);
  if (needIcons) for (const p of CSS_CTX_FLEX_PROPS) classProps.add(p);
  for (const block of blocks) {
    if (!block.decls.some((d) => classProps.has(d.prop))) continue;
    const simpleNames = [];
    const iconSelectors = [];
    for (const sel of selectorList(block.selector)) {
      const name = simpleClassName(sel);
      if (name) simpleNames.push(name);
      if (needIcons) {
        const iconSel = parseIconSelector(sel);
        if (iconSel) iconSelectors.push(iconSel);
      }
    }
    if (!simpleNames.length && !iconSelectors.length) continue;

    const [lo, hi] = mediaWidthRange(block.media);
    if (lo > hi) continue;
    const uncertain = isUncertainMedia(block);
    const layer = block.layer ?? "";
    const seq = ++ctx.seq;
    if (simpleNames.length) {
      const decls = pickContextDecls(block.decls, classProps);
      if (decls.length) {
        const entry = { lo, hi, seq, layer, uncertain, decls };
        for (const name of simpleNames) appendContextEntry(ctx.classes, name, entry);
      }
    }
    if (iconSelectors.length && !uncertain) {
      const decls = pickContextDecls(block.decls, CSS_CTX_ICON_PROPS);
      if (decls.length) {
        for (const iconSel of iconSelectors) {
          appendContextEntry(ctx.icons, iconSel.owner, { lo, hi, seq, layer, direct: iconSel.direct, tag: iconSel.tag, decls });
        }
      }
    }
  }
  return ctx;
}

function combinedLayerOrder(cssLayers) {
  let order = null;
  for (const ctx of cssLayers) {
    if (!ctx?.layerOrder?.length) continue;
    order ??= [];
    appendLayerOrder(order, ctx.layerOrder);
  }
  return order;
}

function resolveActiveDecls(active, cssLayers) {
  if (!active.length) return null;
  const layerOrder = combinedLayerOrder(cssLayers);
  active.sort((a, b) => a.layerIdx - b.layerIdx || a.entry.seq - b.entry.seq);
  const byProp = new Map();
  const seqRef = { value: 0 };
  for (const { entry, specificity } of active) {
    applyWinningDecls(byProp, entry.decls, seqRef, { layerRank: layerRankOf(entry.layer, layerOrder), specificity });
  }
  return byProp;
}

function collectActiveClassEntries(classes, cssLayers, widthPx, { skipUncertain = false, specificity = 0 } = {}) {
  const active = [];
  for (let layerIdx = 0; layerIdx < cssLayers.length; layerIdx++) {
    const map = cssLayers[layerIdx].classes;
    if (!map?.size) continue;
    for (const cls of classes) {
      const entries = map.get(cls);
      if (!entries) continue;
      for (const entry of entries) {
        if ((skipUncertain && entry.uncertain) || entry.lo > widthPx || widthPx > entry.hi) continue;
        active.push({ layerIdx, specificity, entry });
      }
    }
  }
  return active;
}

/** Resolve active CSS declarations for `classes` at `widthPx` across `[project, local]` layers. */
export function resolveCssClassDecls(classes, cssLayers, widthPx) {
  if (!cssLayers?.length) return null;
  return resolveActiveDecls(collectActiveClassEntries(classes, cssLayers, widthPx), cssLayers);
}

/** Resolve effective icon `flex-shrink` / `flex` across item classes and matching parent icon selectors. */
export function resolveIconNoShrink(itemClasses, buttonClasses, itemTag, isDirectChild, cssLayers, widthPx) {
  if (!cssLayers?.length) return null;
  const active = collectActiveClassEntries(itemClasses, cssLayers, widthPx, { skipUncertain: true, specificity: 1 });
  if (itemTag && buttonClasses?.size) {
    for (let layerIdx = 0; layerIdx < cssLayers.length; layerIdx++) {
      const icons = cssLayers[layerIdx].icons;
      if (!icons?.size) continue;
      for (const cls of buttonClasses) {
        const entries = icons.get(cls);
        if (!entries) continue;
        for (const entry of entries) {
          if (entry.lo > widthPx || widthPx > entry.hi) continue;
          if (entry.tag !== itemTag || (entry.direct && !isDirectChild)) continue;
          active.push({ layerIdx, specificity: 2, entry });
        }
      }
    }
  }
  return resolveNoShrinkDecls(resolveActiveDecls(active, cssLayers));
}

export function isCssMultiColGrid(byProp) {
  if (!byProp) return false;
  const display = byProp.get("display")?.value?.trim().toLowerCase();
  const colsVal = byProp.get("grid-template-columns")?.value;
  return Boolean(colsVal && countGridTemplateTracks(colsVal) >= 2 && isGridDisplay(display));
}

export function isCssSurfaceCard(byProp) {
  if (!byProp) return false;
  const hasSurface =
    isSurfaceDeclValue(pickWinningProp(byProp, "background-color", "background")?.value) ||
    isSurfaceDeclValue(pickWinningProp(byProp, "border-color", "border")?.value) ||
    isSurfaceDeclValue(byProp.get("box-shadow")?.value);
  if (!hasSurface) return false;
  const radiusDecls = RADIUS_PROPS.map((prop) => byProp.get(prop)).filter(Boolean).sort((a, b) => a.order - b.order);
  if (!hasNonZeroRadius(radiusDecls, false)) return false;
  const r = byProp.get("border-radius")?.value;
  const radiusPx = r ? parseLengthPx(r.split(/\s+/)[0]) : null;
  return radiusPx === null || radiusPx < 999;
}

const EXEMPTION_PROPS = new Set(["overflow", "overflow-x", "text-overflow"]);
const isNowrapDecl = (d) => d.prop === "white-space" && /^nowrap$/i.test(d.value.trim());
const isRiskDecl = (d) => d.prop === "grid-template-columns" || isNowrapDecl(d);

function resolveSelectorAt(entries, widthPx) {
  const byProp = new Map();
  const seqRef = { value: 0 };
  for (const entry of entries) {
    if (entry.lo <= widthPx && widthPx <= entry.hi) {
      applyWinningDecls(byProp, entry.decls, seqRef, { hi: entry.hi, layerRank: entry.layerRank });
    }
  }
  return byProp;
}

/** Check plain-CSS rules for wide fixed grids (desktop and mobile) and mobile nowrap controls. */
export function checkCssResponsiveRisks(blocks, ruleFilter, emit) {
  if (ruleFilter && !ruleFilter.has("tight-label-box")) return;
  if (!blocks.some((block) => block.decls.some(isRiskDecl))) return;
  const layerOrder = blocks.layerOrder ?? [];
  const bySelector = new Map();
  for (const block of blocks) {
    const [lo, hi] = mediaWidthRange(block.media);
    if (lo > hi) continue;
    const uncertain = isUncertainMedia(block);
    const decls = block.decls.filter((d) => RESPONSIVE_RISK_PROPS.has(d.prop) && (!uncertain || !EXEMPTION_PROPS.has(d.prop)));
    if (!decls.length) continue;
    const entry = { lo, hi, layerRank: layerRankOf(block.layer ?? "", layerOrder), decls };
    for (const sel of selectorList(block.selector)) appendContextEntry(bySelector, sel, entry);
  }

  const emittedGridOffsets = new Set();
  const gridMetricsCache = new Map();
  const offendingByWsOffset = new Map();

  for (const [sel, entries] of bySelector) {
    if (!entries.some((e) => e.decls.some(isRiskDecl))) continue;

    const widthSet = new Set([MOBILE_CSS_WIDTH]);
    for (const e of entries) {
      if (e.lo > 0) widthSet.add(e.lo);
      if (e.hi < MOBILE_CSS_WIDTH) widthSet.add(e.hi);
      if (e.hi < Infinity) widthSet.add(Math.floor(e.hi) + 1);
    }
    const sampleWidths = [...widthSet].sort((a, b) => a - b);
    const checkNowrap = CONTROL_SELECTOR_RE.test(sel) && !NOT_CONTROL_CONTAINER_RE.test(sel);

    for (const width of sampleWidths) {
      const byProp = resolveSelectorAt(entries, width);
      const cols = byProp.get("grid-template-columns");
      if (cols && !emittedGridOffsets.has(cols.offset) && isGridDisplay(byProp.get("display")?.value?.trim().toLowerCase()) && !isScrollableDecl(byProp)) {
        let metrics = gridMetricsCache.get(cols.offset);
        if (!metrics) {
          metrics = gridTemplateMinWidthPx(cols.value);
          gridMetricsCache.set(cols.offset, metrics);
        }
        const totalMinPx = metrics.minPx + Math.max(0, metrics.tracks - 1) * effectiveColumnGapPx(byProp);
        const overflows = cols.hi < Infinity ? metrics.tracks >= 2 && totalMinPx > width : metrics.tracks >= 4 && totalMinPx > 700;
        if (overflows) {
          emittedGridOffsets.add(cols.offset);
          emit(
            cols.offset,
            "tight-label-box",
            "review",
            `CSS grid has ${metrics.tracks} tracks summing to ${Math.round(totalMinPx)}px minimum without horizontal scroll.`,
            RULE_REMEDIES["tight-label-box"].cssGrid,
          );
        }
      }

      if (!checkNowrap || width > 760) continue;
      const ws = byProp.get("white-space");
      if (!ws || ws.hi > 760 || !isNowrapDecl(ws) || hasWorkingEllipsisDecl(byProp) || isScrollableDecl(byProp)) continue;
      let set = offendingByWsOffset.get(ws.offset);
      if (!set) {
        set = new Set();
        offendingByWsOffset.set(ws.offset, set);
      }
      set.add(sel);
    }
  }

  for (const [offset, sels] of offendingByWsOffset) {
    emit(
      offset,
      "tight-label-box",
      "review",
      `Mobile rule sets \`white-space: nowrap\` on \`${[...sels].join(", ")}\` without ellipsis or scroll.`,
      RULE_REMEDIES["tight-label-box"].mobileNowrap,
    );
  }
}
