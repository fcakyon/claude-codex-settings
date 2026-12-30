// File collection, source auditing, and text formatting for the UI-slop auditor.

import fs from "node:fs";
import path from "node:path";

import {
  BARE_UTILITY_RE,
  CODE_EXTS,
  CSS_EXTS,
  EMOJI_RE,
  JS_EXTS,
  MARKUP_EXTS,
  MAX_FILE_BYTES,
  MAX_LINE_LEN,
  MIDDOT_KICKER_RE,
  NAV_EMOJI_RE,
  RULE_REMEDIES,
  SKIP_DIRS,
  STICKY_TAG_RE,
  STRUCTURAL_RULES,
  TACTICAL_KICKER_RE,
  TAG_SCAN_LIMIT,
  TEST_DIRS,
  TEST_FILE_RE,
  VERSION_COPY_RE,
} from "./constants.mjs";
import {
  analyzeClassTokens,
  applyEdgeLayer,
  branchKey,
  checkCssResponsiveRisks,
  checkDeclarations,
  checkFixedDescendantTraps,
  collectCssContext,
  createCssContext,
  getCssSegments,
  intersectBranchLists,
  isNeutralCssColor,
  makeStyleSegment,
  mediaScreenBranches,
  parseCssBlocks,
  parseDeclarations,
  parseInlineStyleObject,
  qualifyAnonLayers,
} from "./css.mjs";
import {
  extractJsStringChunks,
  extractTagClasses,
  hasSameTagOpen,
  readAttrValue,
  tokenizeClassLiterals,
} from "./dom.mjs";
import { findBalancedEnd, findTagEnd, maskSource, readHtmlTagAttrs } from "./mask.mjs";
import {
  extractRelativeImports,
  hasElementOwnNoShrink,
  isIconRootVisuallyHidden,
  mergeIconClasses,
  pickInnermostScope,
  scanMarkupStructure,
} from "./structural.mjs";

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

const CSS_MODULE_RE = /\.module\.(?:css|scss|less)$/i;
const EXTERNAL_URL_RE = /^(?:https?:|data:|\/\/)/i;
const HTML_EXTS = new Set([".html", ".htm"]);
const EMPTY_MAP = new Map();
const EMPTY_ARR = [];
const LINK_WANTED_ATTRS = new Set(["rel", "href", "media"]);
const SCRIPT_WANTED_ATTRS = new Set(["src", "type"]);

const hasCssEntries = (ctx) => Boolean(ctx && (ctx.classes.size || ctx.icons.size || ctx.layerOrder.size));

const RAW_CLOSE_RES = new Map([
  ["script", /<\/script\s*>/gi],
  ["style", /<\/style\s*>/gi],
  ["textarea", /<\/textarea\s*>/gi],
  ["title", /<\/title\s*>/gi],
]);

function isSelfClosingBefore(text, endIdx) {
  let k = endIdx - 1;
  while (k >= 0 && /\s/.test(text[k])) k--;
  return text[k] === "/";
}

function findHtmlTagEnd(src, start) {
  const limit = Math.min(src.length, start + TAG_SCAN_LIMIT);
  let i = start;
  while (i < limit) {
    const c = src[i];
    if (c === '"' || c === "'") {
      const close = src.indexOf(c, i + 1);
      i = close === -1 || close >= limit ? limit : close + 1;
      continue;
    }
    if (c === ">") return i;
    i++;
  }
  return -1;
}

function scanActiveHtmlTags(masked, { stylesOnly = false } = {}) {
  const links = [];
  const scripts = [];
  const styles = [];
  let templateDepth = 0;
  let i = 0;
  while (i < masked.length) {
    const lt = masked.indexOf("<", i);
    if (lt === -1) break;
    STICKY_TAG_RE.lastIndex = lt;
    const m = STICKY_TAG_RE.exec(masked);
    if (!m) {
      i = lt + 1;
      continue;
    }
    const end = findHtmlTagEnd(masked, lt + m[0].length);
    if (end === -1) break;
    const tagLow = m[2].toLowerCase();
    if (m[1] === "/") {
      if (tagLow === "template" && templateDepth > 0) templateDepth--;
      i = end + 1;
      continue;
    }
    if (tagLow === "template") {
      if (!isSelfClosingBefore(masked, end)) templateDepth++;
      i = end + 1;
      continue;
    }
    const closeRe = RAW_CLOSE_RES.get(tagLow);
    if (closeRe) {
      closeRe.lastIndex = end + 1;
      const closeMatch = closeRe.exec(masked);
      if (templateDepth === 0) {
        if (!stylesOnly && tagLow === "script") {
          scripts.push({ offset: lt, attrs: readHtmlTagAttrs(masked.slice(lt, end + 1), SCRIPT_WANTED_ATTRS) });
        } else if (tagLow === "style" && closeMatch && !isSelfClosingBefore(masked, end)) {
          styles.push(makeStyleSegment(masked.slice(lt, end + 1), masked.slice(end + 1, closeMatch.index), end + 1, lt));
        }
      }
      i = closeMatch ? closeMatch.index + closeMatch[0].length : masked.length;
      continue;
    }
    if (!stylesOnly && tagLow === "link" && templateDepth === 0) {
      links.push({ offset: lt, attrs: readHtmlTagAttrs(masked.slice(lt, end + 1), LINK_WANTED_ATTRS) });
    }
    i = end + 1;
  }
  return { links, scripts, styles };
}

function extractHtmlStylesheetLinks(rawLinks) {
  const links = [];
  for (const { offset, attrs } of rawLinks) {
    const rel = (attrs.get("rel") ?? "").trim().toLowerCase();
    const href = (attrs.get("href") ?? "").trim();
    const media = (attrs.get("media") ?? "").trim().toLowerCase();
    if (!rel.split(/\s+/).includes("stylesheet") || !href || EXTERNAL_URL_RE.test(href)) continue;
    links.push({ href, media, offset });
  }
  return links;
}

function extractHtmlModuleScripts(rawScripts) {
  const srcs = [];
  for (const { attrs } of rawScripts) {
    if ((attrs.get("type") ?? "").trim().toLowerCase() !== "module") continue;
    const src = (attrs.get("src") ?? "").trim();
    if (!src || EXTERNAL_URL_RE.test(src)) continue;
    srcs.push(src);
  }
  return srcs;
}

function resolveRootRelative(fromFile, clean, searchRoots, probeDir) {
  if (!clean) return null;
  if (!clean.startsWith("/")) return probeDir(path.dirname(fromFile), clean);
  const rel = clean.slice(1);
  let dir = path.dirname(fromFile);
  while (true) {
    const hit = probeDir(dir, rel);
    if (hit) return hit;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  for (let i = 0; i < searchRoots.length; i++) {
    const hit = probeDir(searchRoots[i], rel);
    if (hit) return hit;
  }
  return null;
}

function resolveStylesheetPath(fromFile, href, cssState) {
  const key = `${fromFile}\0${href}`;
  if (cssState.resolveCache.has(key)) return cssState.resolveCache.get(key);
  const { byFile, searchRoots } = cssState;
  const clean = href.replace(/[?#].*$/, "");
  const found = resolveRootRelative(fromFile, clean, searchRoots, (dir, rel) => {
    const direct = path.resolve(dir, rel);
    if (byFile.has(direct)) return direct;
    const pub = path.resolve(dir, "public", rel);
    return byFile.has(pub) ? pub : null;
  });
  cssState.resolveCache.set(key, found);
  return found;
}

function intersectEdgeBranches(parentBranches, query) {
  if (!query) return parentBranches;
  const next = mediaScreenBranches([query]);
  if (!next.length) return [];
  return parentBranches ? intersectBranchLists(parentBranches, next) : next;
}

const isRealCssFile = (file) => !file.startsWith("\0");
const isLayerEntry = (entry) => entry.file.startsWith("\0layers:");
const makeLayerEntry = (key, layerOrder) => ({
  file: `\0layers:${key}`,
  edgeBranches: null,
  edgeLayer: "",
  edgeConditional: false,
  ctx: { fileId: 0, classes: EMPTY_MAP, icons: EMPTY_MAP, layerOrder },
});
const MAX_EXPAND_NODES = 512;
const edgeBranchKey = (branches) => (branches ? branches.map(branchKey).join(",") : "");
const edgeCacheKey = (edge) => `${edge.file}\0${edge.edgeLayer}\0${edge.edgeConditional}\0${edgeBranchKey(edge.edgeBranches)}`;

function nextImportEdge(edge, fileId, imp, cssState, layerOrder = null) {
  const dep = imp.spec ? resolveStylesheetPath(edge.file, imp.spec, cssState) : null;
  if (!dep && (!layerOrder || !imp.layer)) return null;
  const nextBranches = intersectEdgeBranches(edge.edgeBranches, imp.media);
  if (nextBranches && !nextBranches.length) return null;
  const edgeLayer = applyEdgeLayer(qualifyAnonLayers(imp.layer, fileId), edge.edgeLayer);
  if (!dep) {
    layerOrder.add(edgeLayer);
    return null;
  }
  return {
    file: dep,
    edgeBranches: nextBranches,
    edgeLayer,
    edgeConditional: Boolean(edge.edgeConditional || imp.hasSupports),
  };
}

function expandCssGraphBounded(rootEdge, cssState) {
  const cacheKey = edgeCacheKey(rootEdge);
  const layerOrder = new Set();
  const sweep = (reverse) => {
    const rules = [];
    const seen = new Set();
    const visiting = new Set();
    const stack = [];
    const push = (edge) => {
      const key = `${edge.file}\0${edge.edgeLayer ? "L" : "U"}\0${edge.edgeBranches ? (edge.edgeConditional ? "C" : "W") : "A"}`;
      if (visiting.has(edge.file) || seen.has(key)) return;
      const info = cssState.byFile.get(edge.file);
      if (!info) return;
      seen.add(key);
      visiting.add(edge.file);
      if (edge.edgeLayer) layerOrder.add(edge.edgeLayer);
      if (reverse && hasCssEntries(info.ctx)) rules.push({ ...edge, ctx: info.ctx });
      stack.push({ edge, info, idx: reverse ? info.prelude.length - 1 : 0 });
    };
    push(rootEdge);
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const { edge, info } = frame;
      const inBounds = reverse ? frame.idx >= 0 : frame.idx < info.prelude.length;
      if (inBounds) {
        const item = info.prelude[reverse ? frame.idx-- : frame.idx++];
        if (item.kind === "layer") {
          if (!reverse) {
            for (const name of item.names) {
              if (name) layerOrder.add(applyEdgeLayer(qualifyAnonLayers(name, info.ctx.fileId), edge.edgeLayer));
            }
          }
          continue;
        }
        const next = nextImportEdge(edge, info.ctx.fileId, item.imp, cssState, reverse ? null : layerOrder);
        if (next) push(next);
        continue;
      }
      stack.pop();
      visiting.delete(edge.file);
      for (const name of info.ctx.layerOrder ?? []) {
        if (name) layerOrder.add(applyEdgeLayer(name, edge.edgeLayer));
      }
      if (!reverse && hasCssEntries(info.ctx)) rules.push({ ...edge, ctx: info.ctx });
    }
    if (reverse) rules.reverse();
    return rules;
  };
  const fwdRules = sweep(false);
  const revRules = sweep(true);
  const deduped = dedupRuleEntries([...fwdRules, ...revRules]);
  const result = layerOrder.size ? [makeLayerEntry(cacheKey, layerOrder), ...deduped] : deduped;
  cssState.expandCache.set(cacheKey, result);
  return result;
}

function expandCssGraph(rootEdge, cssState) {
  const cacheKey = edgeCacheKey(rootEdge);
  const cached = cssState.expandCache.get(cacheKey);
  if (cached) return cached;

  // Pass 1: forward DFS records @layer order by first appearance and caches resolved child edges.
  const layerOrder = new Set();
  const visiting = new Set();
  const nodes = new Map();
  const visitsByFile = new Set();
  let overflowed = false;
  const stack = [];
  const push = (edge) => {
    const key = edgeCacheKey(edge);
    if (visiting.has(edge.file)) return nodes.get(key) ?? null;
    const existing = nodes.get(key);
    if (existing) return existing;
    if (visitsByFile.has(edge.file) && nodes.size - visitsByFile.size >= MAX_EXPAND_NODES) {
      overflowed = true;
      return null;
    }
    const info = cssState.byFile.get(edge.file);
    if (!info) return null;
    visitsByFile.add(edge.file);
    const node = { key, edge, info, children: [] };
    nodes.set(key, node);
    visiting.add(edge.file);
    if (edge.edgeLayer) layerOrder.add(edge.edgeLayer);
    stack.push({ node, idx: 0 });
    return node;
  };
  const rootNode = push(rootEdge);
  if (!rootNode) {
    cssState.expandCache.set(cacheKey, EMPTY_ARR);
    return EMPTY_ARR;
  }
  while (stack.length) {
    const frame = stack[stack.length - 1];
    const { node } = frame;
    if (frame.idx < node.info.prelude.length) {
      const item = node.info.prelude[frame.idx++];
      if (item.kind === "layer") {
        for (const name of item.names) {
          if (name) layerOrder.add(applyEdgeLayer(qualifyAnonLayers(name, node.info.ctx.fileId), node.edge.edgeLayer));
        }
        continue;
      }
      const next = nextImportEdge(node.edge, node.info.ctx.fileId, item.imp, cssState, layerOrder);
      const child = next ? push(next) : null;
      if (overflowed) return expandCssGraphBounded(rootEdge, cssState);
      if (child) node.children.push(child);
      continue;
    }
    stack.pop();
    visiting.delete(node.edge.file);
    for (const name of node.info.ctx.layerOrder ?? []) {
      if (name) layerOrder.add(applyEdgeLayer(name, node.edge.edgeLayer));
    }
  }

  // Pass 2: reverse-child preorder DFS with active-path cycle guard emits rules by last appearance once reversed.
  const revRules = [];
  const seen = new Set();
  const revVisiting = new Set();
  const revStack = [{ node: rootNode, idx: null }];
  while (revStack.length) {
    const frame = revStack[revStack.length - 1];
    const { node } = frame;
    if (frame.idx === null) {
      if (revVisiting.has(node.edge.file) || seen.has(node.key)) {
        revStack.pop();
        continue;
      }
      seen.add(node.key);
      revVisiting.add(node.edge.file);
      if (hasCssEntries(node.info.ctx)) revRules.push({ ...node.edge, ctx: node.info.ctx });
      frame.idx = node.children.length - 1;
      continue;
    }
    while (frame.idx >= 0) {
      const child = node.children[frame.idx--];
      if (!seen.has(child.key) && !revVisiting.has(child.edge.file)) {
        revStack.push({ node: child, idx: null });
        break;
      }
    }
    if (frame.idx < 0 && revStack[revStack.length - 1] === frame) {
      revStack.pop();
      revVisiting.delete(node.edge.file);
    }
  }
  revRules.reverse();
  const result = layerOrder.size ? [makeLayerEntry(cacheKey, layerOrder), ...revRules] : revRules;
  cssState.expandCache.set(cacheKey, result);
  return result;
}

function dedupRuleEntries(entries) {
  if (entries.length <= 1) return entries;
  const keys = entries.map((e) => (isLayerEntry(e) ? "" : edgeCacheKey(e)));
  const lastIdx = new Map();
  for (let i = 0; i < keys.length; i++) {
    if (keys[i]) lastIdx.set(keys[i], i);
  }
  const out = [];
  for (let i = 0; i < entries.length; i++) {
    if (!keys[i] || lastIdx.get(keys[i]) === i) out.push(entries[i]);
  }
  return out;
}

function expandStyleSegment(segment, blocks, file, cssState, ruleFilter) {
  const edgeBranches = intersectEdgeBranches(null, segment.media);
  if (edgeBranches && !edgeBranches.length) return { styleCtx: null, entries: [] };
  const styleCtx = createCssContext(++cssState.nextFileId);
  collectCssContext(blocks, styleCtx, ruleFilter);
  const hasEntries = hasCssEntries(styleCtx);
  const styleFile = `\0style:${styleCtx.fileId}`;
  const prelude = blocks.prelude ?? EMPTY_ARR;
  if (!prelude.length) {
    const entries = hasEntries ? [{ file: styleFile, edgeBranches, edgeLayer: "", edgeConditional: false, ctx: styleCtx }] : [];
    return { styleCtx: hasEntries ? styleCtx : null, entries };
  }
  const layerOrder = new Set();
  const lastExpByKey = new Map();
  const baseEdge = { file, edgeBranches, edgeLayer: "", edgeConditional: false };
  for (const item of prelude) {
    if (item.kind === "layer") {
      for (const name of item.names) {
        if (name) layerOrder.add(qualifyAnonLayers(name, styleCtx.fileId));
      }
      continue;
    }
    const next = nextImportEdge(baseEdge, styleCtx.fileId, item.imp, cssState, layerOrder);
    if (!next) continue;
    const impKey = edgeCacheKey(next);
    if (lastExpByKey.has(impKey)) {
      const exp = lastExpByKey.get(impKey);
      lastExpByKey.delete(impKey);
      lastExpByKey.set(impKey, exp);
      continue;
    }
    const exp = expandCssGraph(next, cssState);
    if (exp[0] && isLayerEntry(exp[0])) {
      for (const name of exp[0].ctx.layerOrder) layerOrder.add(name);
    }
    lastExpByKey.set(impKey, exp);
  }
  const rules = [];
  for (const exp of lastExpByKey.values()) {
    for (let j = exp[0] && isLayerEntry(exp[0]) ? 1 : 0; j < exp.length; j++) rules.push(exp[j]);
  }
  for (const name of styleCtx.layerOrder) layerOrder.add(name);
  if (hasEntries) rules.push({ file: styleFile, edgeBranches, edgeLayer: "", edgeConditional: false, ctx: styleCtx });
  const deduped = dedupRuleEntries(rules);
  const entries = layerOrder.size ? [makeLayerEntry(styleFile, layerOrder), ...deduped] : deduped;
  return { styleCtx: hasEntries ? styleCtx : null, entries };
}

function nearestPackageRoot(startDir, cache) {
  const visited = [];
  let dir = startDir;
  let res = "";
  while (true) {
    if (cache.has(dir)) {
      res = cache.get(dir);
      break;
    }
    visited.push(dir);
    if (fs.existsSync(path.join(dir, "package.json"))) {
      res = dir;
      break;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  for (const d of visited) cache.set(d, res);
  return res;
}

function buildModuleGraph(cssState, fileSet, importsByFile, htmlOwnedCssFiles, htmlEntries) {
  const deps = new Map();
  const resolvedOrdered = new Map();
  const nodeSet = new Set();
  for (const { scriptMods } of htmlEntries ?? []) {
    for (const mod of scriptMods) nodeSet.add(mod);
  }
  for (const [file, imp] of importsByFile) {
    if (!imp.ordered?.length) continue;
    nodeSet.add(file);
    const seen = new Set();
    const list = [];
    const items = [];
    for (const item of imp.ordered) {
      if (item.kind === "css") {
        items.push({ kind: "css", dep: resolveStylesheetPath(file, item.spec, cssState), isModuleCss: CSS_MODULE_RE.test(item.spec) });
        continue;
      }
      const target = resolveRelativeModule(file, item.spec, fileSet);
      if (!target) continue;
      items.push({ kind: "module", target });
      if (target !== file && !seen.has(target)) {
        seen.add(target);
        list.push(target);
        nodeSet.add(target);
      }
    }
    resolvedOrdered.set(file, items);
    if (list.length) deps.set(file, list);
  }

  const allNodes = [...nodeSet].sort();
  let nextIndex = 0;
  const indices = new Map();
  const lowlinks = new Map();
  const onStack = new Set();
  const sccStack = [];
  const sccIdOf = new Map();
  const sccNodes = [];
  const workStack = [];
  const enter = (v) => {
    indices.set(v, nextIndex);
    lowlinks.set(v, nextIndex);
    nextIndex++;
    sccStack.push(v);
    onStack.add(v);
    workStack.push({ v, targets: deps.get(v) ?? EMPTY_ARR, i: 0 });
  };
  for (const n of allNodes) {
    if (indices.has(n)) continue;
    enter(n);
    while (workStack.length) {
      const frame = workStack[workStack.length - 1];
      if (frame.i < frame.targets.length) {
        const w = frame.targets[frame.i++];
        if (!indices.has(w)) {
          enter(w);
        } else if (onStack.has(w)) {
          lowlinks.set(frame.v, Math.min(lowlinks.get(frame.v), indices.get(w)));
        }
        continue;
      }
      workStack.pop();
      const v = frame.v;
      if (workStack.length) {
        const parent = workStack[workStack.length - 1].v;
        lowlinks.set(parent, Math.min(lowlinks.get(parent), lowlinks.get(v)));
      }
      if (lowlinks.get(v) === indices.get(v)) {
        const id = sccNodes.length;
        const members = [];
        while (true) {
          const w = sccStack.pop();
          onStack.delete(w);
          sccIdOf.set(w, id);
          members.push(w);
          if (w === v) break;
        }
        members.sort();
        sccNodes.push(members);
      }
    }
  }

  const sccCount = sccNodes.length;
  const sccInDeg = new Int32Array(sccCount);
  const sccEdges = Array.from({ length: sccCount }, () => new Set());
  for (const [u, targets] of deps) {
    const su = sccIdOf.get(u);
    for (const v of targets) {
      const sv = sccIdOf.get(v);
      if (su !== sv && !sccEdges[su].has(sv)) {
        sccEdges[su].add(sv);
        sccInDeg[sv]++;
      }
    }
  }

  const importedCssFiles = new Set();
  const layersBySig = new Map();
  const collectEntryCss = (entryFiles, prefixLayers = null) => {
    const visited = new Set();
    const seenCssDeps = new Set();
    const entries = prefixLayers?.length ? [...prefixLayers] : [];
    const modStack = [];
    for (let i = entryFiles.length - 1; i >= 0; i--) modStack.push({ mod: entryFiles[i], i: 0, items: null });
    let hasExplicitCss = prefixLayers !== null;
    while (modStack.length) {
      const frame = modStack[modStack.length - 1];
      if (frame.items === null) {
        if (visited.has(frame.mod)) {
          modStack.pop();
          continue;
        }
        visited.add(frame.mod);
        frame.items = resolvedOrdered.get(frame.mod) ?? EMPTY_ARR;
      }
      if (frame.i >= frame.items.length) {
        modStack.pop();
        continue;
      }
      const item = frame.items[frame.i++];
      if (item.kind === "css") {
        if (!item.isModuleCss) hasExplicitCss = true;
        if (!item.dep || seenCssDeps.has(item.dep)) continue;
        seenCssDeps.add(item.dep);
        for (const entry of expandCssGraph({ file: item.dep, edgeBranches: null, edgeLayer: "", edgeConditional: false }, cssState)) {
          entries.push(entry);
          if (isRealCssFile(entry.file)) importedCssFiles.add(entry.file);
        }
      } else if (!visited.has(item.target)) {
        modStack.push({ mod: item.target, i: 0, items: null });
      }
    }
    const deduped = dedupRuleEntries(entries);
    const sig = deduped.length ? deduped.map(edgeCacheKey).join("\x01") : hasExplicitCss ? "\0explicit" : "";
    if (deduped.length && !layersBySig.has(sig)) {
      layersBySig.set(
        sig,
        deduped.map((entry, idx) => ({ ...entry, sourceGroup: idx + 1 })),
      );
    }
    return sig;
  };

  // Tarjan emits SCCs in reverse topological order, so iterating downward visits sources first.
  const sccSigs = Array.from({ length: sccCount }, () => new Set());
  const htmlDrivenSccs = new Set();
  const htmlPageLayersByFile = new Map();
  for (const { file: htmlFile, scriptMods, htmlLayers } of htmlEntries ?? []) {
    const sig = collectEntryCss(scriptMods, htmlLayers);
    htmlPageLayersByFile.set(htmlFile, layersBySig.get(sig) ?? EMPTY_ARR);
    for (const mod of scriptMods) {
      const sid = sccIdOf.get(mod);
      if (sid === undefined) continue;
      htmlDrivenSccs.add(sid);
      sccSigs[sid].add(sig);
    }
  }
  for (let id = sccCount - 1; id >= 0; id--) {
    if (sccInDeg[id] === 0 && !htmlDrivenSccs.has(id)) sccSigs[id].add(collectEntryCss([sccNodes[id][0]]));
    for (const next of sccEdges[id]) {
      for (const sig of sccSigs[id]) sccSigs[next].add(sig);
    }
  }
  const sigsByFile = new Map();
  for (let id = 0; id < sccCount; id++) {
    const sigs = sccSigs[id];
    for (const file of sccNodes[id]) sigsByFile.set(file, sigs);
  }

  const unimportedByPkg = new Map();
  for (const [cssFile, info] of cssState.byFile) {
    if (importedCssFiles.has(cssFile) || htmlOwnedCssFiles?.has(cssFile) || !hasCssEntries(info.ctx)) continue;
    const cssDir = path.dirname(cssFile);
    const pkg = nearestPackageRoot(cssDir, cssState.pkgCache);
    let byDir = unimportedByPkg.get(pkg);
    if (!byDir) {
      byDir = new Map();
      unimportedByPkg.set(pkg, byDir);
    }
    let list = byDir.get(cssDir);
    if (!list) {
      list = [];
      byDir.set(cssDir, list);
    }
    list.push(info.ctx);
  }
  return { sigsByFile, layersBySig, unimportedByPkg, htmlPageLayersByFile };
}

function buildHtmlCssLayers(rawLinks, file, cssState, styleItems) {
  const items = [];
  for (const link of extractHtmlStylesheetLinks(rawLinks)) {
    const resolved = resolveStylesheetPath(file, link.href, cssState);
    if (!resolved) continue;
    const edgeBranches = intersectEdgeBranches(null, link.media);
    if (edgeBranches && !edgeBranches.length) continue;
    items.push({ kind: "link", offset: link.offset, edge: { file: resolved, edgeBranches, edgeLayer: "", edgeConditional: false } });
  }
  for (const s of styleItems) items.push({ kind: "style", offset: s.offset, entries: s.entries });
  items.sort((a, b) => a.offset - b.offset);
  const layers = [];
  let seq = 0;
  for (const item of items) {
    const entries = item.kind === "link" ? expandCssGraph(item.edge, cssState) : item.entries;
    for (const entry of entries) layers.push({ ...entry, sourceGroup: ++seq });
  }
  return layers;
}

function collectUnimportedFallback(file, cssState, unimportedByPkg) {
  const out = [];
  if (!unimportedByPkg?.size) return out;
  const callerDir = path.dirname(file);
  const callerPkg = nearestPackageRoot(callerDir, cssState.pkgCache);
  const byDir = unimportedByPkg.get(callerPkg);
  if (!byDir) return out;
  let dir = callerDir;
  while (true) {
    const list = byDir.get(dir);
    if (list) for (const ctx of list) out.push({ ctx, sourceGroup: 0 });
    if (dir === callerPkg) break;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return out;
}

function buildModuleCssLayerSets(file, cssState, localStyleEntries, graph) {
  const rawSigs = graph?.sigsByFile.get(file);
  const sigs = rawSigs?.size ? rawSigs : [""];
  let unimportedFallback = null;
  const sets = [];
  for (const sig of sigs) {
    let base = [];
    if (sig === "") {
      unimportedFallback ??= collectUnimportedFallback(file, cssState, graph?.unimportedByPkg);
      base = unimportedFallback;
    } else if (sig !== "\0explicit") {
      base = graph.layersBySig.get(sig) ?? [];
    }
    const offset = base.length ? base[base.length - 1].sourceGroup : 0;
    sets.push(
      localStyleEntries.length
        ? [...base, ...localStyleEntries.map((entry, idx) => ({ ...entry, sourceGroup: offset + idx + 1 }))]
        : base,
    );
  }
  return sets;
}

function checkFile(file, src, ruleFilter, findings, cssState, iconTracker = null, pre = null, moduleGraph = null) {
  if (!pre && isMinifiedSource(src)) return findings;
  const ext = path.extname(file).toLowerCase();
  const isCss = CSS_EXTS.has(ext);
  const isHtml = HTML_EXTS.has(ext);
  const navLinks = pre ? pre.navLinks : MARKUP_EXTS.has(ext) && /<nav[\s>]/i.test(src) ? new Set() : null;
  const masked = pre ? pre.masked : maskSource(src, ext, navLinks);
  const seen = new Set();
  let lineStarts = null;

  const emit = (offset, rule, confidence, problem, remedy, meta = null) => {
    if (ruleFilter && !ruleFilter.has(rule)) return;
    lineStarts ??= buildLineStarts(src);
    const line = lineFromStarts(lineStarts, offset);
    if (isIgnoredByComment(src, lineStarts, line, rule)) return;
    const defer = Boolean(meta?.deferItems && iconTracker);
    const key = defer ? "" : `${line}:${rule}`;
    if (!defer) {
      if (seen.has(key)) return;
      seen.add(key);
    }
    const finding = {
      file,
      line,
      rule,
      confidence,
      snippet: normalizeSnippet(getLineText(src, lineStarts, line)),
      problem,
      suggestion: remedy.suggestion,
      example: remedy.example,
    };
    if (defer) {
      const imports = new Map();
      for (const { name } of meta.deferItems) {
        const b = meta.imports.get(name);
        if (b) imports.set(name, b);
      }
      iconTracker.pending.push({
        finding,
        deferItems: meta.deferItems,
        nodeOffset: meta.nodeOffset,
        buttonClasses: meta.buttonClasses,
        cssLayers: meta.cssLayers,
        imports,
      });
    } else {
      findings.push(finding);
    }
  };

  const htmlTags = !pre && isHtml ? scanActiveHtmlTags(masked, { stylesOnly: !cssState }) : null;
  const segments = pre?.segments ?? (htmlTags ? htmlTags.styles : getCssSegments(masked, ext));
  const segmentBlocks = pre?.segmentBlocks ?? parseSegmentBlocks(segments);
  let cachedRelativeImports = pre?.imports ?? null;
  const getRelativeImports = () => (cachedRelativeImports ??= extractRelativeImports(masked));
  let fileLocalCss = null;
  let cssLayerSets = [[]];
  if (cssState) {
    if (isCss) {
      if (!CSS_MODULE_RE.test(file)) {
        const fileCtx = createCssContext(++cssState.nextFileId);
        const prelude = [];
        for (const blocks of segmentBlocks) {
          collectCssContext(blocks, fileCtx, ruleFilter);
          if (blocks.prelude?.length) prelude.push(...blocks.prelude);
        }
        if (hasCssEntries(fileCtx) || prelude.length) {
          cssState.byFile.set(file, { ctx: fileCtx, prelude });
        }
      }
    } else if (MARKUP_EXTS.has(ext) && masked.includes("<")) {
      if (isHtml) {
        const pageLayers = moduleGraph?.htmlPageLayersByFile.get(file);
        cssLayerSets = [pageLayers ?? pre?.htmlLayers ?? collectHtmlLayers(htmlTags.links, file, segments, segmentBlocks, cssState, ruleFilter)];
      } else {
        const localStyleEntries = [];
        for (let i = 0; i < segmentBlocks.length; i++) {
          const { styleCtx, entries } = expandStyleSegment(segments[i], segmentBlocks[i], file, cssState, ruleFilter);
          if (entries.length) localStyleEntries.push(...entries);
          if (styleCtx) fileLocalCss = styleCtx;
        }
        cssLayerSets = buildModuleCssLayerSets(file, cssState, localStyleEntries, moduleGraph);
      }
    }
  }
  for (const blocks of segmentBlocks) {
    for (const block of blocks) checkDeclarations(block.decls, { selector: block.selector }, emit);
    if (!ruleFilter || ruleFilter.has("layout-containment-trap")) checkFixedDescendantTraps(blocks, emit);
    checkCssResponsiveRisks(blocks, ruleFilter, emit);
  }

  if (MARKUP_EXTS.has(ext)) {
    scanMarkupTags(masked, ext, navLinks, emit);
    if (!ruleFilter || [...STRUCTURAL_RULES].some((r) => ruleFilter.has(r))) {
      scanMarkupStructure(masked, ext, ruleFilter, emit, cssLayerSets, iconTracker, file, fileLocalCss, getRelativeImports);
    }
  }
  if (MARKUP_EXTS.has(ext) || ext === ".swift") {
    for (const m of masked.matchAll(VERSION_COPY_RE)) emit(m.index, "version-in-copy", "review", "People cannot act on a version number.", RULE_REMEDIES["version-in-copy"]);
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

const MODULE_EXTS = [".tsx", ".ts", ".jsx", ".js", ".mjs", ".astro", ".vue", ".svelte"];

function resolveModuleCandidates(base, fileSet) {
  const candidates = [base];
  const jsExt = /\.(?:js|mjs|jsx)$/.exec(base);
  if (jsExt) {
    const stem = base.slice(0, -jsExt[0].length);
    candidates.push(`${stem}.tsx`, `${stem}.ts`, `${stem}.jsx`);
  }
  for (const ext of MODULE_EXTS) candidates.push(`${base}${ext}`);
  for (const ext of [".tsx", ".ts", ".jsx", ".js"]) candidates.push(path.join(base, `index${ext}`));
  for (const cand of candidates) {
    if (fileSet.has(cand)) return cand;
  }
  return null;
}

function resolveRelativeModule(callerFile, spec, fileSet) {
  return resolveModuleCandidates(path.resolve(path.dirname(callerFile), spec), fileSet);
}

function parseSegmentBlocks(segments) {
  const anonCounter = { value: 0 };
  return segments.map((segment) =>
    parseCssBlocks(segment.text, segment.offset, {
      includeTopLevel: segment.includeTopLevel,
      anonCounter,
      baseMedia: segment.media ? [segment.media] : [],
    }),
  );
}

function collectHtmlLayers(rawLinks, file, segments, segmentBlocks, cssState, ruleFilter) {
  const styleItems = [];
  for (let i = 0; i < segmentBlocks.length; i++) {
    const { entries } = expandStyleSegment(segments[i], segmentBlocks[i], file, cssState, ruleFilter);
    if (entries.length) styleItems.push({ offset: segments[i].tagOffset ?? segments[i].offset, entries });
  }
  return buildHtmlCssLayers(rawLinks, file, cssState, styleItems);
}

function resolveHtmlScriptPath(htmlFile, src, fileSet, searchRoots, cache = null) {
  const key = `${htmlFile}\0${src}`;
  if (cache?.has(key)) return cache.get(key);
  const clean = src.replace(/[?#].*$/, "");
  const hit = resolveRootRelative(htmlFile, clean, searchRoots, (dir, rel) =>
    resolveModuleCandidates(path.resolve(dir, rel), fileSet),
  );
  cache?.set(key, hit);
  return hit;
}

function resolveBoundIcon(name, nodeOffset, callerFile, imports, fileExports, fileSet) {
  const localEntries = fileExports.get(callerFile)?.locals.get(name);
  if (localEntries?.length) {
    const best = pickInnermostScope(localEntries, nodeOffset);
    if (best) return best.rootInfos;
  }
  const binding = imports.get(name);
  if (!binding) return undefined;
  const target = resolveRelativeModule(callerFile, binding.spec, fileSet);
  if (!target) return undefined;
  const exp = fileExports.get(target);
  if (!exp) return null;
  return binding.importedName === "default" ? exp.default : exp.named.get(binding.importedName) ?? null;
}

function isDeferredIconItemProtected(item, nodeOffset, callerFile, imports, buttonClasses, cssLayers, fileExports, fileSet) {
  const rootInfos = resolveBoundIcon(item.name, nodeOffset, callerFile, imports, fileExports, fileSet);
  if (rootInfos === undefined) return item.callSiteProtected;
  if (!rootInfos?.length) return false;
  let maxGroup = null;
  return rootInfos.every((rootInfo) => {
    if (rootInfo.hiddenAttr && !rootInfo.hiddenOverridable) return true;
    let itemClasses = rootInfo.itemClasses;
    if (rootInfo.classForward === "replace" && item.hasCallSiteClass) {
      itemClasses = item.callSiteClasses;
    } else if (rootInfo.classForward === "merge" && item.callSiteClasses?.size) {
      itemClasses = mergeIconClasses(rootInfo.itemClasses, item.callSiteClasses);
    }
    let inline = rootInfo.inline;
    if (rootInfo.styleForward === "replace" && item.hasCallSiteStyle) {
      inline = item.callSiteInline;
    } else if ((rootInfo.styleForward === "before" || rootInfo.styleForward === "after") && item.callSiteInline?.length) {
      const merged =
        rootInfo.styleForward === "before"
          ? [...item.callSiteInline, ...rootInfo.inline]
          : [...rootInfo.inline, ...item.callSiteInline];
      inline = merged.map((d, idx) => ({ ...d, offset: idx }));
    }
    if (isIconRootVisuallyHidden(rootInfo, itemClasses, inline, item.hasCallSiteHiddenFalse, item.hasCallSiteHiddenTrue)) return true;
    let mergedLayers = cssLayers;
    if (rootInfo.defLocalCss) {
      maxGroup ??= cssLayers.reduce((m, l) => Math.max(m, l.sourceGroup ?? 0), 0);
      mergedLayers = [...cssLayers, { ctx: rootInfo.defLocalCss, sourceGroup: maxGroup + 1 }];
    }
    return (
      hasElementOwnNoShrink({ itemClasses, inline }, mergedLayers, {
        buttonClasses,
        itemTag: rootInfo.tag,
        isDirectChild: item.isDirectChild,
      }) === true
    );
  });
}

/** Audit UI sources under `paths` for AI-slop patterns and return structured findings. */
export function audit({ paths = ["."], rules = null, includeTests = false } = {}) {
  const ruleFilter = rules ? new Set(rules) : null;
  const files = [...new Set(paths.flatMap((p) => collectFiles(p, includeTests)))].sort();
  const fileSet = new Set(files);
  const needCssCtx = !ruleFilter || ruleFilter.has("text-only-feature-grid") || ruleFilter.has("flex-icon-shrink");
  const cssState = needCssCtx
    ? {
        byFile: new Map(),
        resolveCache: new Map(),
        scriptCache: new Map(),
        expandCache: new Map(),
        pkgCache: new Map(),
        nextFileId: 0,
        searchRoots: [...new Set(paths.map((p) => (fs.statSync(p).isDirectory() ? path.resolve(p) : path.dirname(path.resolve(p)))))],
      }
    : null;
  const iconTracker = !ruleFilter || ruleFilter.has("flex-icon-shrink") ? { fileExports: new Map(), pending: [] } : null;
  const cssFiles = [];
  const otherFiles = [];
  for (const file of files) {
    (CSS_EXTS.has(path.extname(file).toLowerCase()) ? cssFiles : otherFiles).push(file);
  }
  const findings = [];
  for (const file of cssFiles) {
    checkFile(file, fs.readFileSync(file, "utf8"), ruleFilter, findings, cssState, iconTracker);
  }
  const preByFile = new Map();
  const minifiedFiles = new Set();
  const importsByFile = new Map();
  let moduleGraph = null;
  if (cssState) {
    const readMasked = (file, ext) => {
      const src = fs.readFileSync(file, "utf8");
      if (isMinifiedSource(src)) {
        minifiedFiles.add(file);
        return null;
      }
      const navLinks = /<nav[\s>]/i.test(src) ? new Set() : null;
      return { src, navLinks, masked: maskSource(src, ext, navLinks) };
    };
    const htmlOwnedCssFiles = new Set();
    const htmlPages = [];
    const nonHtmlMarkup = [];
    let hasHtmlLayers = false;
    for (const file of otherFiles) {
      const ext = path.extname(file).toLowerCase();
      if (!MARKUP_EXTS.has(ext)) continue;
      if (!HTML_EXTS.has(ext)) {
        nonHtmlMarkup.push([file, ext]);
        continue;
      }
      const read = readMasked(file, ext);
      if (!read) continue;
      const { src, navLinks, masked } = read;
      const htmlTags = scanActiveHtmlTags(masked);
      const segments = htmlTags.styles;
      const segmentBlocks = parseSegmentBlocks(segments);
      const htmlLayers = collectHtmlLayers(htmlTags.links, file, segments, segmentBlocks, cssState, ruleFilter);
      if (htmlLayers.length) hasHtmlLayers = true;
      for (const entry of htmlLayers) {
        if (isRealCssFile(entry.file)) htmlOwnedCssFiles.add(entry.file);
      }
      if (htmlTags.scripts.length) htmlPages.push({ file, htmlLayers, scripts: htmlTags.scripts });
      preByFile.set(file, { src, masked, navLinks, imports: null, htmlLayers, segments, segmentBlocks });
    }
    if (cssState.byFile.size || hasHtmlLayers) {
      const htmlEntries = [];
      for (const { file, htmlLayers, scripts } of htmlPages) {
        const scriptMods = [];
        for (const s of extractHtmlModuleScripts(scripts)) {
          const mod = resolveHtmlScriptPath(file, s, fileSet, cssState.searchRoots, cssState.scriptCache);
          if (mod) scriptMods.push(mod);
        }
        if (scriptMods.length) htmlEntries.push({ file, scriptMods, htmlLayers });
      }
      for (const [file, ext] of nonHtmlMarkup) {
        const read = readMasked(file, ext);
        if (!read) continue;
        const { src, navLinks, masked } = read;
        const imports = /\bimport\b|\bexport\s*(?:\*|\{)/.test(src) ? extractRelativeImports(masked) : null;
        if (imports) importsByFile.set(file, imports);
        preByFile.set(file, { src, masked, navLinks, imports });
      }
      moduleGraph = buildModuleGraph(cssState, fileSet, importsByFile, htmlOwnedCssFiles, htmlEntries);
    }
  }
  for (const file of otherFiles) {
    if (minifiedFiles.has(file)) continue;
    const pre = preByFile.get(file) ?? null;
    preByFile.delete(file);
    const src = pre ? pre.src : fs.readFileSync(file, "utf8");
    checkFile(file, src, ruleFilter, findings, cssState, iconTracker, pre, moduleGraph);
  }
  if (iconTracker?.pending.length) {
    const existingKeys = new Set(findings.map((f) => `${f.file}:${f.line}:${f.rule}`));
    for (const { finding, deferItems, nodeOffset, buttonClasses, cssLayers, imports } of iconTracker.pending) {
      if (
        deferItems.every((item) =>
          isDeferredIconItemProtected(item, nodeOffset, finding.file, imports, buttonClasses, cssLayers, iconTracker.fileExports, fileSet),
        )
      ) {
        continue;
      }
      const key = `${finding.file}:${finding.line}:${finding.rule}`;
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        findings.push(finding);
      }
    }
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  return { files: files.length, findings };
}

export function formatText(result, cwd) {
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
