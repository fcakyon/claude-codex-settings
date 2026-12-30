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
  findBalancedEnd,
  findTagEnd,
  isRegexStart,
  maskSource,
  readHtmlTagAttrs,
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
  if (/^0(?:px|rem|em)?$/i.test(s)) return { widthPx: 0, style: "none", color: "" };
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
  const color = colorParts.join(" ").trim();
  return { widthPx: widthPx ?? 1, style, color };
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
  }
  if (wDecl && (!decl || wDecl.order >= decl.order)) {
    const px = parseLengthPx(wDecl.value);
    if (px !== null) widthPx = px;
  }
  if ((parsed && (parsed.style === "none" || parsed.style === "hidden")) || color.trim().toLowerCase() === "transparent") {
    widthPx = 0;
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

const selectorList = (selector) => splitTopLevel(selector, /,/).map((sel) => sel.replace(/\s+/g, " "));

function resolveCssSelector(parentSel, childSel) {
  if (!parentSel) return childSel;
  if (!parentSel.includes(",") && !childSel.includes(",")) {
    return childSel.includes("&") ? childSel.replace(/&/g, parentSel) : `${parentSel} ${childSel}`;
  }
  const parents = selectorList(parentSel);
  const children = selectorList(childSel);
  if (!parents.length || !children.length) return childSel;
  const out = [];
  for (const c of children) {
    const hasAmp = c.includes("&");
    for (const p of parents) {
      out.push(hasAmp ? c.replace(/&/g, p) : `${p} ${c}`);
      if (out.length >= 128) return out.join(", ");
    }
  }
  return out.join(", ");
}

const ANON_LAYER_PREFIX = "\0anon:";

const qualifyAnonLayers = (layerName, fileId) =>
  fileId > 0 && layerName.includes(ANON_LAYER_PREFIX) ? layerName.replaceAll(ANON_LAYER_PREFIX, `${ANON_LAYER_PREFIX}f${fileId}:`) : layerName;

function buildLayerRankMap(layerOrder) {
  if (!layerOrder?.size) return null;
  const root = { children: new Map() };
  for (const name of layerOrder) {
    if (!name) continue;
    let cur = root;
    for (const seg of name.split(".")) {
      let next = cur.children.get(seg);
      if (!next) {
        next = { children: new Map() };
        cur.children.set(seg, next);
      }
      cur = next;
    }
  }
  const ranks = new Map();
  let seq = 0;
  const stack = [{ fullName: "", iter: root.children.entries() }];
  while (stack.length) {
    const top = stack[stack.length - 1];
    const next = top.iter.next();
    if (!next.done) {
      const [seg, child] = next.value;
      stack.push({ fullName: top.fullName ? `${top.fullName}.${seg}` : seg, iter: child.children.entries() });
    } else {
      stack.pop();
      if (top.fullName) ranks.set(top.fullName, seq++);
    }
  }
  return ranks;
}

const EXTERNAL_CSS_URL_RE = /^(?:https?:|data:|\/\/)/i;

function stripFnArg(rest, re) {
  if (!re.test(rest)) return null;
  const open = rest.indexOf("(");
  const close = findBalancedEnd(rest, open, "(", ")");
  if (close === -1) return null;
  return [rest.slice(open + 1, close).trim().replace(/\s+/g, " "), rest.slice(close + 1).trim()];
}

function parseCssImportStmt(stmt, anonCounter) {
  const m = /^@import\s+([\s\S]+)$/i.exec(stmt);
  if (!m) return null;
  const specMatch = /^(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)|"([^"]*)"|'([^']*)')([\s\S]*)$/i.exec(m[1].trim());
  if (!specMatch) return null;
  const spec = (specMatch[1] ?? specMatch[2] ?? specMatch[3] ?? specMatch[4] ?? specMatch[5] ?? "").trim();
  if (!spec) return null;
  const isExternal = EXTERNAL_CSS_URL_RE.test(spec);
  let rest = specMatch[6].trim();
  if (isExternal && !rest) return null;
  let layer = "";
  let hasSupports = false;
  const layerArg = stripFnArg(rest, /^layer\s*\(/i);
  if (layerArg) {
    [layer, rest] = layerArg;
  } else if (/^layer(?:\s|$)/i.test(rest)) {
    layer = `${ANON_LAYER_PREFIX}${++anonCounter.value}`;
    rest = rest.slice(5).trim();
  }
  if (isExternal && !layer) return null;
  const supportsArg = stripFnArg(rest, /^supports\s*\(/i);
  if (supportsArg) {
    hasSupports = true;
    rest = supportsArg[1];
  }
  const media = rest.trim().toLowerCase();
  if (media && !isScreenMedia(media)) return null;
  if (isExternal) return layer ? { spec: "", layer, hasSupports, media } : null;
  return { spec, layer, hasSupports, media };
}

/** Extract leaf/direct CSS rule blocks `{ selector, decls, ownDecls, media, layer, atConds }` using balanced braces. */
export function parseCssBlocks(cssText, baseOffset, { includeTopLevel = false, anonCounter = { value: 0 }, baseMedia = [] } = {}) {
  const blocks = [];
  const stack = [];
  const topDecls = [];
  const topMediaBlocks = [];
  const layerOrder = new Set();
  const prelude = [];
  let sawRule = false;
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
      let stmtPos = headerStart;
      while (stmtPos < i && /\s/.test(cssText[stmtPos])) stmtPos++;
      if (cssText[stmtPos] === "@") {
        const stmt = cssText.slice(stmtPos, i).trim();
        const lm = /^@layer\s+([^;{]+)$/i.exec(stmt);
        if (lm) {
          const parentLayer = stack[stack.length - 1]?.layer ?? "";
          const names = [];
          for (const part of lm[1].split(",")) {
            const seg = part.trim().replace(/\s+/g, " ");
            if (!seg) continue;
            const full = parentLayer ? `${parentLayer}.${seg}` : seg;
            layerOrder.add(full);
            names.push(full);
          }
          if (stack.length === 0 && !sawRule && names.length) prelude.push({ kind: "layer", names: new Set(names) });
        } else if (stack.length === 0 && !sawRule) {
          const imp = parseCssImportStmt(stmt, anonCounter);
          if (imp) prelude.push({ kind: "import", imp });
          else if (!/^@(?:charset|import)\b/i.test(stmt)) sawRule = true;
        }
      }
      headerStart = i + 1;
    } else if (c === "{") {
      sawRule = true;
      const parent = stack[stack.length - 1];
      if (parent) flushSpan(parent.directDecls, parent.lastPos, i);
      else if (includeTopLevel) flushSpan(topDecls, topLastPos, i);
      const rawSelector = cssText.slice(headerStart, i).trim();
      const parentSel = parent?.effectiveSelector ?? (includeTopLevel ? ":scope" : "");
      const isAt = rawSelector.startsWith("@");
      const isTransparentAt = isAt && /^@(?:media|supports|layer|container|scope|starting-style)\b/i.test(rawSelector);
      const effectiveSelector = isAt ? (isTransparentAt ? parentSel : "") : resolveCssSelector(parent?.effectiveSelector ?? "", rawSelector);
      let media = parent?.media ?? baseMedia;
      let layer = parent?.layer ?? "";
      let atConds = parent?.atConds ?? [];
      if (isTransparentAt) {
        if (/^@media\b/i.test(rawSelector)) {
          const mediaQuery = rawSelector.slice(6).trim().replace(/\s+/g, " ").toLowerCase();
          if (mediaQuery) media = [...media, mediaQuery];
        } else if (/^@layer\b/i.test(rawSelector)) {
          const seg = rawSelector.slice(6).trim().replace(/\s+/g, " ") || `${ANON_LAYER_PREFIX}${++anonCounter.value}`;
          layer = layer ? `${layer}.${seg}` : seg;
          layerOrder.add(layer);
        } else {
          atConds = [...atConds, rawSelector.replace(/\s+/g, " ").toLowerCase()];
        }
      }
      stack.push({
        isTransparentAt,
        effectiveSelector,
        media,
        layer,
        atConds,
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
            targetQueue.push({
              selector: frame.effectiveSelector,
              decls: frame.directDecls,
              ownDecls: frame.directDecls,
              media: frame.media,
              layer: frame.layer,
              atConds: frame.atConds,
            });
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
    if (topDecls.length > 0) {
      blocks.unshift({ selector: ":scope", decls: topDecls, ownDecls: topDecls, media: baseMedia, layer: "", atConds: [] });
    }
    for (const child of topMediaBlocks) {
      blocks.push({ ...child, decls: mergeDeclsInOrder(topDecls, child.decls) });
    }
  }

  blocks.layerOrder = layerOrder;
  blocks.prelude = prelude;
  return blocks;
}

const MEDIA_ATTR_ONLY = new Set(["media"]);

/** Build a CSS style-segment descriptor from an opening `<style>` tag and its body text. */
export function makeStyleSegment(openTag, text, offset, tagOffset) {
  const media = (readHtmlTagAttrs(openTag, MEDIA_ATTR_ONLY).get("media") ?? "").trim().toLowerCase();
  return { text, offset, tagOffset, media, includeTopLevel: false };
}

export function getCssSegments(masked, ext) {
  if (CSS_EXTS.has(ext)) return [{ text: masked, offset: 0, includeTopLevel: false }];
  const segments = [];
  if (STYLE_TAG_EXTS.has(ext)) {
    const closeRe = /<\/style\s*>/gi;
    for (const m of masked.matchAll(/<style(?=[\s>/])/gi)) {
      const tagEnd = findTagEnd(masked, m.index + m[0].length);
      if (tagEnd === -1 || masked[tagEnd - 1] === "/") continue;
      const bodyStart = tagEnd + 1;
      closeRe.lastIndex = bodyStart;
      const closeMatch = closeRe.exec(masked);
      if (!closeMatch) continue;
      segments.push(makeStyleSegment(masked.slice(m.index, bodyStart), masked.slice(bodyStart, closeMatch.index), bodyStart, m.index));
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
  const pInline = Boolean(prev.inline);
  const nInline = Boolean(next.inline);
  if (pInline !== nInline) return nInline;
  const pLayer = prev.layerRank ?? Infinity;
  const nLayer = next.layerRank ?? Infinity;
  if (pLayer !== nLayer) return pImp ? nLayer < pLayer : nLayer > pLayer;
  const pSpec = prev.specificity ?? 0;
  const nSpec = next.specificity ?? 0;
  if (pSpec !== nSpec) return nSpec > pSpec;
  const pGroup = prev.sourceGroup ?? 0;
  const nGroup = next.sourceGroup ?? 0;
  if (pGroup !== nGroup) return nGroup > pGroup;
  return (next.order ?? 0) >= (prev.order ?? 0);
}

function layerRankOf(layerName, rankMap) {
  if (!layerName) return Infinity;
  return rankMap?.get(layerName) ?? -1;
}

function applyWinningDecls(byProp, decls, seqRef, extra = null, useOffset = false) {
  for (const decl of decls) {
    const order = useOffset && decl.offset !== undefined ? decl.offset : seqRef.value++;
    const candidate = { ...decl, ...extra, order };
    if (compareDeclBeats(byProp.get(decl.prop), candidate)) byProp.set(decl.prop, candidate);
  }
  return byProp;
}

/** Map each property to its winning declaration, where a later one wins unless an earlier one is `!important`. */
export function winningDecls(decls) {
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

const CONTAINING_BLOCK_PROPS = ["backdrop-filter", "-webkit-backdrop-filter", "transform", "filter"];

const MEDIA_LENGTH = String.raw`(\d*\.?\d+(?:px|r?em))`;
const CLASSIC_WIDTH_RE = new RegExp(String.raw`\(\s*(min|max)-width\s*:\s*${MEDIA_LENGTH}\s*\)`, "gi");
const EXACT_WIDTH_RE = new RegExp(String.raw`\(\s*width\s*:\s*${MEDIA_LENGTH}\s*\)`, "gi");
const DOUBLE_RANGE_RE = new RegExp(String.raw`\(\s*${MEDIA_LENGTH}\s*([<>]=?)\s*width\s*([<>]=?)\s*${MEDIA_LENGTH}\s*\)`, "gi");
const WIDTH_FIRST_RE = new RegExp(String.raw`\(\s*width\s*([<>]=?)\s*${MEDIA_LENGTH}\s*\)`, "gi");
const LENGTH_FIRST_RE = new RegExp(String.raw`\(\s*${MEDIA_LENGTH}\s*([<>]=?)\s*width\s*\)`, "gi");
const flipOp = (op) => op.replace(/[<>]/, (c) => (c === "<" ? ">" : "<"));

const isEmptyBranch = (b) => b.lo > b.hi || (b.lo === b.hi && (b.loOpen || b.hiOpen));

const mergeCondParts = (a, b) => {
  if (!a?.length) return b?.length ? b : [];
  if (!b?.length) return a;
  const merged = new Set(a);
  for (const p of b) merged.add(p);
  return [...merged].sort();
};

const makeBranch = (condParts = []) => ({ lo: 0, loOpen: false, hi: Infinity, hiOpen: false, condParts, conditional: condParts.length > 0 });

function normalizeMediaCond(raw) {
  let s = raw.replace(/\s+/g, " ").trim();
  let open = 0;
  let close = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") open++;
    else if (s[i] === ")") close++;
  }
  while (open > close && s.startsWith("(")) {
    s = s.slice(1).trim();
    open--;
  }
  while (close > open && s.endsWith(")")) {
    s = s.slice(0, -1).trim();
    close--;
  }
  while (s.startsWith("(") && s.endsWith(")") && findBalancedEnd(s, 0, "(", ")") === s.length - 1) {
    s = s.slice(1, -1).trim();
  }
  return /[^\s()]/.test(s) ? s : "";
}

const EXCLUSIVE_MEDIA_FEATURES = new Set([
  "orientation",
  "prefers-color-scheme",
  "prefers-reduced-motion",
  "prefers-contrast",
  "hover",
  "pointer",
  "display-mode",
  "forced-colors",
  "inverted-colors",
  "scripting",
  "update",
]);

function hasContradictoryConds(condParts) {
  if (!condParts || condParts.length < 2) return false;
  let hasSyntax = false;
  for (let i = 0; i < condParts.length; i++) {
    const p = condParts[i];
    if (p.includes(":") || p.startsWith("not ")) {
      hasSyntax = true;
      break;
    }
  }
  if (!hasSyntax) return false;
  const featureVals = new Map();
  const pos = new Set();
  const neg = new Set();
  for (const raw of condParts) {
    if (raw.startsWith("not ")) {
      const inner = normalizeMediaCond(raw.slice(4));
      if (inner) {
        if (pos.has(inner)) return true;
        neg.add(inner);
      }
      continue;
    }
    if (neg.has(raw)) return true;
    pos.add(raw);
    const fm = /^([a-z-]+)\s*:\s*(.+)$/.exec(raw);
    if (!fm || !EXCLUSIVE_MEDIA_FEATURES.has(fm[1])) continue;
    const val = fm[2].trim();
    const prev = featureVals.get(fm[1]);
    if (prev !== undefined && prev !== val) return true;
    featureVals.set(fm[1], val);
  }
  return false;
}

export const branchKey = (b) => `${b.lo}:${b.loOpen}:${b.hi}:${b.hiOpen}:${b.condParts?.length ? b.condParts.join("&") : ""}`;

export function intersectBranch(a, b) {
  const useBLo = b.lo > a.lo || (b.lo === a.lo && b.loOpen && !a.loOpen);
  const useBHi = b.hi < a.hi || (b.hi === a.hi && b.hiOpen && !a.hiOpen);
  const condParts = mergeCondParts(a.condParts, b.condParts);
  if (hasContradictoryConds(condParts)) return null;
  const merged = {
    lo: useBLo ? b.lo : a.lo,
    loOpen: useBLo ? b.loOpen : a.loOpen,
    hi: useBHi ? b.hi : a.hi,
    hiOpen: useBHi ? b.hiOpen : a.hiOpen,
    condParts,
    conditional: condParts.length > 0,
  };
  return isEmptyBranch(merged) ? null : merged;
}

function applyMediaBound(branch, op, length) {
  const px = parseLengthPx(length);
  if (px === null) return;
  const bound =
    op === ">"
      ? { lo: px, loOpen: true, hi: Infinity, hiOpen: false }
      : op === ">="
        ? { lo: px, loOpen: false, hi: Infinity, hiOpen: false }
        : op === "<"
          ? { lo: 0, loOpen: false, hi: px, hiOpen: true }
          : op === "<="
            ? { lo: 0, loOpen: false, hi: px, hiOpen: false }
            : { lo: px, loOpen: false, hi: px, hiOpen: false };
  const merged = intersectBranch(branch, bound);
  Object.assign(branch, merged ?? { lo: Infinity, loOpen: false, hi: -Infinity, hiOpen: false });
}

const branchContainsWidth = (b, w) => (b.loOpen ? w > b.lo : w >= b.lo) && (b.hiOpen ? w < b.hi : w <= b.hi);

function parseSingleMediaBranch(raw) {
  let s = raw.replace(/\s+/g, " ").trim().toLowerCase();
  if (!s) return makeBranch();
  if (/^not\s+/.test(s)) {
    if (/^not\s+(?:print|speech)$/.test(s)) return makeBranch();
    if (/^not\s+(?:screen|all)$/.test(s)) return null;
    return makeBranch([s]);
  }
  s = s.replace(/^only\s+/, "");
  if (/^(?:print|speech)(?:\s|$)/.test(s)) return null;
  s = s.replace(/^(?:screen|all)(?:\s+and\s+|\s*$)/, "");
  if (/\bor\b/.test(s)) return makeBranch([s]);
  const branch = makeBranch();
  let rest = s;
  rest = rest.replace(DOUBLE_RANGE_RE, (_, l1, op1, op2, l2) => {
    applyMediaBound(branch, flipOp(op1), l1);
    applyMediaBound(branch, op2, l2);
    return " ";
  });
  rest = rest.replace(CLASSIC_WIDTH_RE, (_, kind, length) => {
    applyMediaBound(branch, kind === "min" ? ">=" : "<=", length);
    return " ";
  });
  rest = rest.replace(EXACT_WIDTH_RE, (_, length) => {
    applyMediaBound(branch, "=", length);
    return " ";
  });
  rest = rest.replace(WIDTH_FIRST_RE, (_, op, length) => {
    applyMediaBound(branch, op, length);
    return " ";
  });
  rest = rest.replace(LENGTH_FIRST_RE, (_, length, op) => {
    applyMediaBound(branch, flipOp(op), length);
    return " ";
  });
  if (isEmptyBranch(branch)) return null;
  const parts = new Set();
  for (const part of rest.split(/\band\b/i)) {
    const norm = normalizeMediaCond(part);
    if (norm) parts.add(norm);
  }
  if (parts.size) {
    const condParts = [...parts].sort();
    if (hasContradictoryConds(condParts)) return null;
    branch.condParts = condParts;
    branch.conditional = true;
  }
  return branch;
}

export function intersectBranchLists(a, b) {
  if (a.length === 1 && b.length === 1) {
    const m = intersectBranch(a[0], b[0]);
    return m ? [m] : [];
  }
  const out = [];
  const seen = new Set();
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      const m = intersectBranch(a[i], b[j]);
      if (!m) continue;
      const key = branchKey(m);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(m);
    }
  }
  return out;
}

/** Return screen-matching `{ lo, loOpen, hi, hiOpen, condParts, conditional }` branches for a nested `@media` stack. */
export function mediaScreenBranches(media, atConds = []) {
  const initConds = atConds?.length ? [...new Set(atConds)].sort() : [];
  let branches = [makeBranch(initConds)];
  for (const query of media ?? []) {
    const queryBranches = splitTopLevel(query, /,/).map(parseSingleMediaBranch).filter(Boolean);
    if (!queryBranches.length) return [];
    const next = intersectBranchLists(branches, queryBranches);
    if (!next.length) return [];
    branches = next;
  }
  return branches;
}

/** Return whether a media query list can match screen viewports. */
export const isScreenMedia = (media) => mediaScreenBranches([media]).length > 0;

/** Flag a rule whose blur, transform or filter traps a `position: fixed` rule nested under it in the same stylesheet and an overlapping `@media` width range. */
export function checkFixedDescendantTraps(blocks, emit) {
  const fixedRules = [];
  for (const block of blocks) {
    const byProp = winningDecls(block.decls);
    if (!/^fixed\b/i.test(byProp.get("position")?.value.trim() ?? "")) continue;
    const branches = mediaScreenBranches(block.media, block.atConds);
    if (!branches.length) continue;
    for (const selector of selectorList(block.selector)) fixedRules.push({ selector, branches });
  }
  if (fixedRules.length === 0) return;
  for (const block of blocks) {
    const byProp = winningDecls(block.decls);
    const trap = CONTAINING_BLOCK_PROPS.map((prop) => byProp.get(prop)).find((d) => d && !/^none\b/i.test(d.value.trim()));
    if (!trap) continue;
    const branches = mediaScreenBranches(block.media, block.atConds);
    if (!branches.length) continue;
    // A pseudo-element such as `header::before` can blur without becoming the containing block.
    const ancestors = selectorList(block.selector).filter((sel) => !sel.includes("::"));
    const nested = fixedRules.find(
      (fixed) =>
        branches.some((a) => fixed.branches.some((b) => intersectBranch(a, b) !== null)) &&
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
export const CARD_SURFACE_PROPS = ["border", "border-color", "border-width", "border-style", "background", "background-color", "box-shadow"];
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

export function createCssContext(fileId = 0) {
  return {
    fileId,
    classes: new Map(),
    icons: new Map(),
    layerOrder: new Set(),
    seq: 0,
  };
}

const NUMBER_RE = /^\d+(?:\.\d+)?$/;

export { qualifyAnonLayers };

function declNoShrinkValue(decl) {
  if (!decl) return null;
  if (decl.prop === "flex-shrink") {
    const v = decl.value.trim().toLowerCase();
    if (v === "initial" || v === "unset") return false;
    return NUMBER_RE.test(v) ? parseFloat(v) === 0 : null;
  }
  if (decl.prop === "flex") {
    const v = decl.value.trim().toLowerCase();
    if (v === "none") return true;
    if (/^(?:inherit|revert(?:-layer)?)$/.test(v) || /\bvar\(/i.test(v)) return null;
    const parts = splitTopLevel(v, /\s/);
    if (parts.length === 1) return false;
    if (parts.length >= 2 && NUMBER_RE.test(parts[0])) return NUMBER_RE.test(parts[1]) ? parseFloat(parts[1]) === 0 : false;
    return null;
  }
  return null;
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

const isScrollableValue = (val) => /^(?:auto|scroll)$/i.test(val);
const isEllipsisValue = (val) => /^ellipsis$/i.test(val);

function effectiveHorizontalOverflow(byProp) {
  const winner = pickWinningProp(byProp, "overflow-x", "overflow");
  if (!winner) return "";
  const val = winner.value.trim().toLowerCase();
  return winner.prop === "overflow" ? (val.split(/\s+/)[0] ?? "") : val;
}

const isScrollableDecl = (byProp) => isScrollableValue(effectiveHorizontalOverflow(byProp));

const hasWorkingEllipsisDecl = (byProp) =>
  isEllipsisValue(byProp.get("text-overflow")?.value?.trim() ?? "") &&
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
    if (propSet.has(d.prop)) out.push({ prop: d.prop, value: d.value, important: Boolean(d.important), offset: d.offset });
  }
  return out;
}

/** Collect simple-selector and direct icon CSS declarations with media branches, layer, and cascade order. */
export function collectCssContext(blocks, ctx = createCssContext(), ruleFilter = null) {
  for (const name of blocks.layerOrder ?? []) {
    if (name) ctx.layerOrder.add(qualifyAnonLayers(name, ctx.fileId));
  }
  const needCard = !ruleFilter || ruleFilter.has("text-only-feature-grid");
  const needIcons = !ruleFilter || ruleFilter.has("flex-icon-shrink");
  const classProps = new Set(CSS_CTX_GRID_PROPS);
  if (needCard) for (const p of CSS_CTX_CARD_PROPS) classProps.add(p);
  if (needIcons) for (const p of CSS_CTX_FLEX_PROPS) classProps.add(p);
  for (const block of blocks) {
    const ownDecls = block.ownDecls;
    if (!ownDecls.some((d) => classProps.has(d.prop))) continue;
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

    const branches = mediaScreenBranches(block.media, block.atConds);
    if (!branches.length) continue;
    const layer = qualifyAnonLayers(block.layer ?? "", ctx.fileId);
    const seq = ++ctx.seq;
    const classDecls = simpleNames.length ? pickContextDecls(ownDecls, classProps) : [];
    const iconDecls = iconSelectors.length ? pickContextDecls(ownDecls, CSS_CTX_ICON_PROPS) : [];
    for (const branch of branches) {
      const base = { lo: branch.lo, loOpen: branch.loOpen, hi: branch.hi, hiOpen: branch.hiOpen, conditional: branch.conditional, seq, layer };
      if (classDecls.length) {
        const entry = { ...base, decls: classDecls };
        for (const name of simpleNames) appendContextEntry(ctx.classes, name, entry);
      }
      if (iconDecls.length) {
        for (const iconSel of iconSelectors) {
          appendContextEntry(ctx.icons, iconSel.owner, { ...base, direct: iconSel.direct, tag: iconSel.tag, decls: iconDecls });
        }
      }
    }
  }
  return ctx;
}

export const applyEdgeLayer = (layerName, edgeLayer) =>
  edgeLayer ? (layerName ? `${edgeLayer}.${layerName}` : edgeLayer) : layerName;

// Returns 0 = miss, 1 = unconditional match, 2 = conditional match.
function matchEntryAtWidth(entry, edgeBranches, edgeConditional, widthPx) {
  if (!branchContainsWidth(entry, widthPx)) return 0;
  if (!edgeBranches) return entry.conditional || edgeConditional ? 2 : 1;
  let matched = false;
  for (let i = 0; i < edgeBranches.length; i++) {
    const eb = edgeBranches[i];
    if (!branchContainsWidth(eb, widthPx)) continue;
    if (!entry.conditional && !eb.conditional && !edgeConditional) return 1;
    matched = true;
  }
  return matched ? 2 : 0;
}

function combinedLayerOrder(cssLayers, orderedOnly = false) {
  let seen = null;
  for (const { ctx, sourceGroup, edgeLayer = "" } of cssLayers) {
    if (orderedOnly && sourceGroup === 0) continue;
    if (edgeLayer) {
      seen ??= new Set();
      seen.add(edgeLayer);
    }
    if (!ctx?.layerOrder?.size) continue;
    seen ??= new Set();
    for (const name of ctx.layerOrder) {
      if (name) seen.add(applyEdgeLayer(name, edgeLayer));
    }
  }
  return seen;
}

const layerRankCache = new WeakMap();

function getCssLayerRanks(cssLayers) {
  let cached = layerRankCache.get(cssLayers);
  if (!cached) {
    const orderedRanks = buildLayerRankMap(combinedLayerOrder(cssLayers, true));
    let fullRanks;
    cached = {
      orderedRanks,
      full() {
        if (fullRanks === undefined) {
          fullRanks = cssLayers.some((l) => l.sourceGroup === 0)
            ? buildLayerRankMap(combinedLayerOrder(cssLayers, false))
            : orderedRanks;
        }
        return fullRanks;
      },
    };
    layerRankCache.set(cssLayers, cached);
  }
  return cached;
}

function resolveActiveDecls(active, cssLayers) {
  if (!active.length) return null;
  const rankMap = active.some((a) => a.layerName) ? getCssLayerRanks(cssLayers).orderedRanks : null;
  active.sort((a, b) => a.sourceGroup - b.sourceGroup || a.entry.seq - b.entry.seq);
  const byProp = new Map();
  const seqRef = { value: 0 };
  for (const { entry, layerName, specificity, sourceGroup } of active) {
    applyWinningDecls(byProp, entry.decls, seqRef, { layerRank: layerRankOf(layerName, rankMap), specificity, sourceGroup }, true);
  }
  return byProp;
}

function pushMatchedEntries(out, classes, cssLayers, widthPx, bucket, specificity, { skipConditional = false, filter = null } = {}) {
  if (!classes?.size) return;
  for (const { ctx, sourceGroup, edgeBranches = null, edgeLayer = "", edgeConditional = false } of cssLayers) {
    const map = ctx?.[bucket];
    if (!map?.size) continue;
    for (const cls of classes) {
      const entries = map.get(cls);
      if (!entries) continue;
      for (const entry of entries) {
        if (filter && !filter(entry)) continue;
        const hit = matchEntryAtWidth(entry, edgeBranches, edgeConditional, widthPx);
        if (!hit || (skipConditional && hit === 2)) continue;
        out.push({
          sourceGroup,
          fileId: ctx.fileId ?? 0,
          specificity,
          entry,
          conditional: hit === 2,
          layerName: applyEdgeLayer(entry.layer ?? "", edgeLayer),
        });
      }
    }
  }
}

/** Resolve active CSS declarations for `classes` at `widthPx` across `{ ctx, sourceGroup, edgeBranches, edgeLayer, edgeConditional }` layers. */
export function resolveCssClassDecls(classes, cssLayers, widthPx, inlineDecls = null) {
  if (!cssLayers?.length && !inlineDecls?.length) return null;
  const active = [];
  if (cssLayers?.length) pushMatchedEntries(active, classes, cssLayers, widthPx, "classes", 0, { skipConditional: true });
  const byProp = resolveActiveDecls(active, cssLayers ?? []) ?? (inlineDecls?.length ? new Map() : null);
  if (byProp && inlineDecls?.length) applyWinningDecls(byProp, inlineDecls, { value: 0 }, { inline: true });
  return byProp;
}

const makeShrinkCandidate = (noShrink, overrides) => ({
  important: false,
  inline: false,
  layerRank: Infinity,
  layerName: "",
  specificity: 1,
  sourceGroup: Infinity,
  fileId: -1,
  order: 0,
  noShrink,
  ...overrides,
});

function pushTwIconShrinkCandidates(out, itemClasses) {
  if (!itemClasses) return;
  let idx = 0;
  for (const raw of itemClasses) {
    const important = raw.startsWith("!") || raw.endsWith("!");
    const base = important ? raw.replace(/^!|!$/g, "") : raw;
    const isNoShrink = base === "shrink-0" || base === "flex-none";
    const isShrink = !isNoShrink && (base === "shrink" || base === "shrink-1" || base === "flex-1" || base === "flex-auto" || base === "flex-initial");
    if (!isNoShrink && !isShrink) continue;
    out.push(makeShrinkCandidate(isNoShrink, { important, order: (base.startsWith("shrink") ? 1000 : 0) + idx++ }));
  }
}

const isSubLayer = (sub, parent) => sub.length > parent.length && sub.startsWith(parent) && sub[parent.length] === ".";

function areIconCandidatesIncomparable(a, b, orderedRanks) {
  if ((a.layerName === "") !== (b.layerName === "")) return false;
  if (a.sourceGroup !== 0 || b.sourceGroup !== 0 || a.fileId === b.fileId) return false;
  if (a.important !== b.important || a.inline !== b.inline) return false;
  if (a.layerName === b.layerName) return a.specificity === b.specificity;
  if (isSubLayer(a.layerName, b.layerName) || isSubLayer(b.layerName, a.layerName)) return false;
  if (orderedRanks?.has(a.layerName) && orderedRanks?.has(b.layerName)) return false;
  return true;
}

/** Resolve effective icon `flex-shrink` / `flex` across inline style, Tailwind utilities, item classes, and parent icon selectors. */
export function resolveIconNoShrink({ itemClasses, itemInline = [], buttonClasses = null, itemTag = null, isDirectChild = false, cssLayers = [], widthPx = MOBILE_CSS_WIDTH }) {
  const candidates = [];
  for (let i = 0; i < itemInline.length; i++) {
    const d = itemInline[i];
    if (d.prop !== "flex-shrink" && d.prop !== "flex") continue;
    const noShrink = declNoShrinkValue(d);
    if (noShrink === null) continue;
    candidates.push(makeShrinkCandidate(noShrink, { important: Boolean(d.important), inline: true, specificity: Infinity, order: d.offset ?? i }));
  }
  pushTwIconShrinkCandidates(candidates, itemClasses);

  let orderedRanks = null;
  if (cssLayers?.length) {
    const entries = [];
    pushMatchedEntries(entries, itemClasses, cssLayers, widthPx, "classes", 1);
    if (itemTag && buttonClasses?.size) {
      pushMatchedEntries(entries, buttonClasses, cssLayers, widthPx, "icons", 2, {
        filter: (entry) => entry.tag === itemTag && (!entry.direct || isDirectChild),
      });
    }
    const hasLayers = entries.some((e) => e.layerName);
    const cachedRanks = hasLayers ? getCssLayerRanks(cssLayers) : null;
    orderedRanks = cachedRanks?.orderedRanks ?? null;
    const getLayerRank = (layerName) => {
      if (!layerName) return Infinity;
      if (orderedRanks?.has(layerName)) return orderedRanks.get(layerName);
      return layerRankOf(layerName, cachedRanks.full());
    };
    for (const { sourceGroup, fileId, specificity, entry, conditional, layerName } of entries) {
      const layerRank = getLayerRank(layerName);
      for (const d of entry.decls) {
        if (d.prop !== "flex-shrink" && d.prop !== "flex") continue;
        const noShrink = declNoShrinkValue(d);
        if (noShrink === null || (conditional && noShrink === true)) continue;
        candidates.push(makeShrinkCandidate(noShrink, { important: Boolean(d.important), layerRank, layerName, specificity, sourceGroup, fileId, order: d.offset ?? 0 }));
      }
    }
  }

  if (!candidates.length) return null;
  return resolveIconCandidates(candidates, orderedRanks);
}

function resolveIconCandidates(candidates, orderedRanks) {
  let maxTier = -1;
  let orderedWinner = null;
  const unorderedByFile = new Map();
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const tier = (c.important ? 2 : 0) + (c.inline ? 1 : 0);
    if (tier < maxTier) continue;
    if (tier > maxTier) {
      maxTier = tier;
      orderedWinner = null;
      unorderedByFile.clear();
    }
    if (c.sourceGroup !== 0) {
      if (!orderedWinner || compareDeclBeats(orderedWinner, c)) orderedWinner = c;
    } else {
      const prev = unorderedByFile.get(c.fileId);
      if (!prev || compareDeclBeats(prev, c)) unorderedByFile.set(c.fileId, c);
    }
  }
  const survivors = [];
  if (orderedWinner) survivors.push(orderedWinner);
  for (const w of unorderedByFile.values()) survivors.push(w);
  for (let i = 0; i < survivors.length; i++) {
    const a = survivors[i];
    if (a.noShrink === true) continue;
    let dominated = false;
    for (let j = 0; j < survivors.length; j++) {
      if (i === j) continue;
      const b = survivors[j];
      if (areIconCandidatesIncomparable(a, b, orderedRanks)) continue;
      if (compareDeclBeats(a, b)) {
        if (compareDeclBeats(b, a) && j < i) continue;
        dominated = true;
        break;
      }
    }
    if (!dominated) return false;
  }
  return true;
}

export function isCssMultiColGrid(byProp) {
  if (!byProp) return false;
  const display = byProp.get("display")?.value?.trim().toLowerCase();
  const colsVal = byProp.get("grid-template-columns")?.value;
  return Boolean(colsVal && countGridTemplateTracks(colsVal) >= 2 && isGridDisplay(display));
}

function hasVisibleBorder(byProp) {
  const bDecl = byProp.get("border");
  const parsedBorder = bDecl ? parseBorderDecl(bDecl.value) : null;
  const styleDecl = pickWinningProp(byProp, "border-style", "border");
  const widthDecl = pickWinningProp(byProp, "border-width", "border");
  const colorDecl = pickWinningProp(byProp, "border-color", "border");
  if (!styleDecl) return false;
  if (widthDecl) {
    const widthPx =
      widthDecl === bDecl
        ? parsedBorder.widthPx
        : Math.max(...widthDecl.value.trim().split(/\s+/).map((tok) => parseLengthPx(tok) ?? 1));
    if (widthPx === 0) return false;
  }
  if (colorDecl) {
    const colorVal = colorDecl === bDecl ? parsedBorder.color : colorDecl.value.trim();
    if (/^transparent$/i.test(colorVal)) return false;
  }
  const styleVal = styleDecl === bDecl ? parsedBorder.style : styleDecl.value.trim().toLowerCase();
  if (styleVal === "none" || styleVal === "hidden") return false;
  if (!styleVal) return Boolean(styleDecl === bDecl && /\bvar\(/i.test(bDecl.value));
  return true;
}

const hasCardSurface = (byProp) =>
  Boolean(
    isSurfaceDeclValue(pickWinningProp(byProp, "background-color", "background")?.value) ||
      hasVisibleBorder(byProp) ||
      isSurfaceDeclValue(byProp.get("box-shadow")?.value),
  );

const SURFACE_PROP_RE = /^(?:background(?:-color)?|border(?:-(?:style|width|color))?|box-shadow)$/;

/** Check whether a declaration array creates a visible card surface after cascade merging. */
export function hasCardSurfaceDecls(decls) {
  if (!decls?.some((d) => SURFACE_PROP_RE.test(d.prop))) return false;
  return hasCardSurface(winningDecls(decls));
}

export function isCssSurfaceCard(byProp) {
  if (!byProp || !hasCardSurface(byProp)) return false;
  const radiusDecls = RADIUS_PROPS.map((prop) => byProp.get(prop))
    .filter(Boolean)
    .sort((a, b) => (a === b ? 0 : compareDeclBeats(a, b) ? -1 : 1));
  if (!hasNonZeroRadius(radiusDecls, false)) return false;
  const r = byProp.get("border-radius")?.value;
  const radiusPx = r ? parseLengthPx(r.split(/\s+/)[0]) : null;
  return radiusPx === null || radiusPx < 999;
}

const isNowrapDecl = (d) => d.prop === "white-space" && /^nowrap$/i.test(d.value.trim());
const isRiskDecl = (d) => d.prop === "grid-template-columns" || isNowrapDecl(d);

class DeclMaxHeap {
  constructor() {
    this.items = [];
  }
  push(item) {
    const a = this.items;
    let i = a.length;
    a.push(item);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!compareDeclBeats(a[p], a[i])) break;
      const tmp = a[p];
      a[p] = a[i];
      a[i] = tmp;
      i = p;
    }
  }
  peekValid(activeIds) {
    const a = this.items;
    while (a.length && !activeIds.has(a[0].entryId)) {
      const last = a.pop();
      if (!a.length) break;
      a[0] = last;
      let i = 0;
      const n = a.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let best = i;
        if (l < n && compareDeclBeats(a[best], a[l])) best = l;
        if (r < n && compareDeclBeats(a[best], a[r])) best = r;
        if (best === i) break;
        const tmp = a[i];
        a[i] = a[best];
        a[best] = tmp;
        i = best;
      }
    }
    return a.length ? a[0] : null;
  }
}

const cmpSweepPoint = (ax, aSide, bx, bSide) => ax - bx || aSide - bSide;

function sweepSelector(sel, entries, checkNowrap, state) {
  const { emittedGridOffsets, gridMetricsCache, offendingByWsOffset, emit } = state;
  const events = [];
  for (const e of entries) {
    events.push({ x: e.lo, side: e.loOpen ? 1 : -1, kind: 1, entry: e });
    events.push({ x: e.hi, side: e.hiOpen ? -1 : 1, kind: -1, entry: e });
  }
  events.sort((a, b) => cmpSweepPoint(a.x, a.side, b.x, b.side) || a.kind - b.kind);

  const activeIds = new Set();
  const heaps = new Map();
  const byProp = new Map();
  let ei = 0;
  while (ei < events.length) {
    const { x: curX, side: curSide } = events[ei];
    while (ei < events.length && events[ei].x === curX && events[ei].side === curSide) {
      const ev = events[ei++];
      if (ev.kind === 1) {
        activeIds.add(ev.entry.id);
        for (const d of ev.entry.decls) {
          let heap = heaps.get(d.prop);
          if (!heap) {
            heap = new DeclMaxHeap();
            heaps.set(d.prop, heap);
          }
          heap.push({
            ...d,
            order: d.offset ?? 0,
            hi: ev.entry.hi,
            layerRank: ev.entry.layerRank,
            entryId: ev.entry.id,
          });
        }
      } else {
        activeIds.delete(ev.entry.id);
      }
    }
    if (ei >= events.length || !activeIds.size) continue;
    const { x: nextX, side: nextSide } = events[ei];
    if (cmpSweepPoint(curX, curSide, nextX, nextSide) >= 0) continue;
    if (!(nextX > MOBILE_CSS_WIDTH || (nextX === MOBILE_CSS_WIDTH && nextSide === 1))) continue;

    byProp.clear();
    for (const [prop, heap] of heaps) {
      const top = heap.peekValid(activeIds);
      if (top) byProp.set(prop, top);
    }

    const wMin = curX < MOBILE_CSS_WIDTH ? MOBILE_CSS_WIDTH : curX;
    const shapedByMedia = curX > 0 || nextX < Infinity;
    const cols = byProp.get("grid-template-columns");
    if (cols && !emittedGridOffsets.has(cols.offset) && isGridDisplay(byProp.get("display")?.value?.trim().toLowerCase()) && !isScrollableDecl(byProp)) {
      let metrics = gridMetricsCache.get(cols.offset);
      if (!metrics) {
        metrics = gridTemplateMinWidthPx(cols.value);
        gridMetricsCache.set(cols.offset, metrics);
      }
      const totalMinPx = metrics.minPx + Math.max(0, metrics.tracks - 1) * effectiveColumnGapPx(byProp);
      const overflows = (cols.hi === Infinity && metrics.tracks >= 4 && totalMinPx > 700) || (shapedByMedia && metrics.tracks >= 2 && totalMinPx > wMin);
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

    if (!checkNowrap || !(curX < 760 || (curX === 760 && curSide === -1))) continue;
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

const MAX_COND_STATES = 64;
const RISK_GRID_COLS = 1;
const RISK_NOWRAP = 128;
const RISK_ANY = RISK_GRID_COLS | RISK_NOWRAP;

function entryRiskPropMask(decls) {
  let mask = 0;
  for (const d of decls) {
    if (d.prop === "grid-template-columns") mask |= RISK_GRID_COLS;
    else if (d.prop === "display" && isGridDisplay(d.value.trim().toLowerCase())) mask |= 2;
    else if (d.prop === "gap") mask |= 4;
    else if (d.prop === "column-gap") mask |= 8;
    else if (d.prop === "overflow" && !isScrollableValue(d.value.trim().split(/\s+/)[0] ?? "")) mask |= 16;
    else if (d.prop === "overflow-x" && !isScrollableValue(d.value.trim().split(/\s+/)[0] ?? "")) mask |= 32;
    else if (d.prop === "text-overflow" && !isEllipsisValue(d.value.trim())) mask |= 64;
    else if (isNowrapDecl(d)) mask |= RISK_NOWRAP;
  }
  return mask;
}

/** Check plain-CSS rules for wide fixed grids (desktop and mobile) and mobile nowrap controls. */
export function checkCssResponsiveRisks(blocks, ruleFilter, emit) {
  if (ruleFilter && !ruleFilter.has("tight-label-box")) return;
  if (!blocks.some((block) => block.ownDecls.some(isRiskDecl))) return;
  const rankMap = buildLayerRankMap(blocks.layerOrder);
  const bySelector = new Map();
  let nextEntryId = 1;
  for (const block of blocks) {
    const ownDecls = block.ownDecls;
    if (!ownDecls.some((d) => RESPONSIVE_RISK_PROPS.has(d.prop))) continue;
    const branches = mediaScreenBranches(block.media, block.atConds);
    if (!branches.length) continue;
    const fullDecls = ownDecls.filter((d) => RESPONSIVE_RISK_PROPS.has(d.prop));
    const propMask = entryRiskPropMask(fullDecls);
    const hasRisk = Boolean(propMask & RISK_ANY);
    const layerRank = layerRankOf(block.layer ?? "", rankMap);
    const selectors = selectorList(block.selector);
    for (const branch of branches) {
      const condParts = branch.condParts ?? [];
      const condKey = condParts.join(" && ");
      for (const sel of selectors) {
        appendContextEntry(bySelector, sel, {
          id: nextEntryId++,
          lo: branch.lo,
          hi: branch.hi,
          loOpen: branch.loOpen,
          hiOpen: branch.hiOpen,
          condParts,
          condKey,
          propMask,
          hasRisk,
          layerRank,
          decls: fullDecls,
        });
      }
    }
  }

  const state = {
    emittedGridOffsets: new Set(),
    gridMetricsCache: new Map(),
    offendingByWsOffset: new Map(),
    emit,
  };

  for (const [sel, entries] of bySelector) {
    if (!entries.some((e) => e.hasRisk)) continue;
    let hasUncondRisk = false;
    let hasAnyCond = false;
    const singletons = new Map();
    for (const e of entries) {
      if (!e.condKey) {
        if (e.hasRisk) hasUncondRisk = true;
        continue;
      }
      hasAnyCond = true;
      if (!e.propMask) continue;
      let group = singletons.get(e.condKey);
      if (!group) {
        group = { condParts: e.condParts, propMask: 0, ranges: [], rangeKeys: new Set() };
        singletons.set(e.condKey, group);
      }
      group.propMask |= e.propMask;
      const rKey = `${e.lo}:${e.loOpen}:${e.hi}:${e.hiOpen}`;
      if (!group.rangeKeys.has(rKey)) {
        group.rangeKeys.add(rKey);
        group.ranges.push({ lo: e.lo, loOpen: e.loOpen, hi: e.hi, hiOpen: e.hiOpen });
      }
    }
    const checkNowrap = CONTROL_SELECTOR_RE.test(sel) && !NOT_CONTROL_CONTAINER_RE.test(sel);
    if (hasUncondRisk) {
      sweepSelector(sel, hasAnyCond ? entries.filter((e) => !e.condKey) : entries, checkNowrap, state);
    }
    const condStates = new Map(singletons);
    const singletonList = [...singletons.values()];
    const queue = [...singletonList];
    for (let qi = 0; qi < queue.length && condStates.size < MAX_COND_STATES; qi++) {
      const cur = queue[qi];
      for (const g of singletonList) {
        if (condStates.size >= MAX_COND_STATES) break;
        if (cur.propMask === g.propMask && (cur.propMask & (cur.propMask - 1)) === 0) continue;
        const mergedParts = mergeCondParts(cur.condParts, g.condParts);
        if (mergedParts.length === cur.condParts.length || hasContradictoryConds(mergedParts)) continue;
        const key = mergedParts.join(" && ");
        if (condStates.has(key)) continue;
        const mergedRanges = intersectBranchLists(cur.ranges, g.ranges);
        if (!mergedRanges.length) continue;
        const next = { condParts: mergedParts, propMask: cur.propMask | g.propMask, ranges: mergedRanges };
        condStates.set(key, next);
        queue.push(next);
      }
    }
    for (const st of condStates.values()) {
      const condSet = new Set(st.condParts);
      const applicable = entries.filter((e) => e.condParts.every((p) => condSet.has(p)));
      if (applicable.some((e) => e.hasRisk)) sweepSelector(sel, applicable, checkNowrap, state);
    }
  }

  for (const [offset, sels] of state.offendingByWsOffset) {
    emit(
      offset,
      "tight-label-box",
      "review",
      `Mobile rule sets \`white-space: nowrap\` on \`${[...sels].join(", ")}\` without ellipsis or scroll.`,
      RULE_REMEDIES["tight-label-box"].mobileNowrap,
    );
  }
}
