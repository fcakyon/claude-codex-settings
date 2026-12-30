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
const SCRIPT_WANTED_ATTRS = new Set(["src"]);

const hasCssEntries = (ctx) => Boolean(ctx && (ctx.classes.size || ctx.icons.size || ctx.layerOrder.size));

function readHtmlTags(masked, tagRe, wanted) {
  const tags = [];
  for (const m of masked.matchAll(tagRe)) {
    const end = findTagEnd(masked, m.index + m[0].length);
    if (end === -1) continue;
    tags.push({ offset: m.index, attrs: readHtmlTagAttrs(masked.slice(m.index, end + 1), wanted) });
  }
  return tags;
}

function extractHtmlStylesheetLinks(masked) {
  const links = [];
  for (const { offset, attrs } of readHtmlTags(masked, /<link\b/gi, LINK_WANTED_ATTRS)) {
    const rel = (attrs.get("rel") ?? "").trim().toLowerCase();
    const href = (attrs.get("href") ?? "").trim();
    const media = (attrs.get("media") ?? "").trim().toLowerCase();
    if (!rel.split(/\s+/).includes("stylesheet") || !href || EXTERNAL_URL_RE.test(href)) continue;
    links.push({ href, media, offset });
  }
  return links;
}

function extractHtmlModuleScripts(masked) {
  const srcs = [];
  for (const { attrs } of readHtmlTags(masked, /<script(?=[\s>])/gi, SCRIPT_WANTED_ATTRS)) {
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

const makePreImportCtx = (fileId, layerOrder) => ({ fileId, classes: EMPTY_MAP, icons: EMPTY_MAP, layerOrder });
const edgeBranchKey = (branches) => (branches ? branches.map(branchKey).join(",") : "");
const edgeCacheKey = (edge) => `${edge.file}\0${edge.edgeLayer}\0${edge.edgeConditional}\0${edgeBranchKey(edge.edgeBranches)}`;
const expandedEntryKey = (entry) => `${edgeCacheKey(entry)}\0${entry.isPreImport ? "pre" : "main"}`;

function compactExpanded(ordered) {
  if (ordered.length <= 1) return ordered;
  const keys = ordered.map(edgeCacheKey);
  const lastMainIdx = new Map();
  for (let i = 0; i < ordered.length; i++) {
    if (!ordered[i].isPreImport) lastMainIdx.set(keys[i], i);
  }
  const seenPre = new Set();
  const out = [];
  for (let i = 0; i < ordered.length; i++) {
    const e = ordered[i];
    const key = keys[i];
    if (e.isPreImport) {
      if (seenPre.has(key)) continue;
      seenPre.add(key);
      out.push(e);
    } else if (lastMainIdx.get(key) === i) {
      out.push(e);
    } else if (e.ctx?.layerOrder?.size && !seenPre.has(key)) {
      seenPre.add(key);
      out.push({ ...e, ctx: makePreImportCtx(e.ctx.fileId, e.ctx.layerOrder), isPreImport: true });
    }
  }
  return out;
}

function expandStylesheets(startEdges, cssState) {
  const cacheKey = startEdges.length === 1 ? edgeCacheKey(startEdges[0]) : startEdges.map(edgeCacheKey).join("\x01");
  const cached = cssState.expandCache.get(cacheKey);
  if (cached) return cached;
  const ordered = [];
  const visiting = new Set();
  const spanByKey = new Map();
  const stack = [];
  const pushEdge = (edge) => {
    const key = edgeCacheKey(edge);
    if (visiting.has(edge.file)) {
      if (stack.length) stack[stack.length - 1].hitCycle = true;
      return;
    }
    const span = spanByKey.get(key);
    if (span) {
      for (let j = span[0]; j < span[1]; j++) ordered.push(ordered[j]);
      if (stack.length) stack[stack.length - 1].hadReplay = true;
      return;
    }
    const info = cssState.byFile.get(edge.file);
    if (!info) return;
    visiting.add(edge.file);
    stack.push({ edge, key, info, idx: 0, startIdx: ordered.length, hitCycle: false, hadReplay: false });
  };
  let lastRootCompacted = false;
  for (let i = 0; i < startEdges.length; i++) {
    lastRootCompacted = false;
    pushEdge(startEdges[i]);
    while (stack.length) {
      const frame = stack[stack.length - 1];
      if (frame.idx < frame.info.prelude.length) {
        const item = frame.info.prelude[frame.idx++];
        if (item.kind === "layer") {
          ordered.push({ ...frame.edge, ctx: makePreImportCtx(frame.info.ctx.fileId, item.names), isPreImport: true });
          continue;
        }
        const imp = item.imp;
        const dep = resolveStylesheetPath(frame.edge.file, imp.spec, cssState);
        if (!dep) continue;
        const nextBranches = intersectEdgeBranches(frame.edge.edgeBranches, imp.media);
        if (nextBranches && !nextBranches.length) continue;
        const qualLayer = qualifyAnonLayers(imp.layer, frame.info.ctx.fileId);
        pushEdge({
          file: dep,
          edgeBranches: nextBranches,
          edgeLayer: applyEdgeLayer(qualLayer, frame.edge.edgeLayer),
          edgeConditional: Boolean(frame.edge.edgeConditional || imp.hasSupports),
        });
        continue;
      }
      stack.pop();
      visiting.delete(frame.edge.file);
      ordered.push({ ...frame.edge, ctx: frame.info.ctx, isPreImport: false });
      if (frame.hadReplay) {
        const compacted = compactExpanded(ordered.slice(frame.startIdx));
        ordered.length = frame.startIdx;
        for (let j = 0; j < compacted.length; j++) ordered.push(compacted[j]);
        for (const [k, s] of spanByKey) {
          if (s[1] > frame.startIdx) spanByKey.delete(k);
        }
        if (!stack.length) lastRootCompacted = true;
      }
      if (frame.hitCycle && stack.length) stack[stack.length - 1].hitCycle = true;
      if (!frame.hitCycle && !spanByKey.has(frame.key)) {
        spanByKey.set(frame.key, [frame.startIdx, ordered.length]);
      }
    }
  }
  const result = startEdges.length === 1 && lastRootCompacted ? ordered : compactExpanded(ordered);
  cssState.expandCache.set(cacheKey, result);
  return result;
}

function expandStyleSegment(segment, blocks, file, cssState, ruleFilter) {
  const edgeBranches = intersectEdgeBranches(null, segment.media);
  if (edgeBranches && !edgeBranches.length) return { styleCtx: null, entries: [] };
  const styleCtx = createCssContext(++cssState.nextFileId);
  collectCssContext(blocks, styleCtx, ruleFilter);
  const entries = [];
  for (const item of blocks.prelude ?? []) {
    if (item.kind === "layer") {
      entries.push({
        file: "",
        edgeBranches,
        edgeLayer: "",
        edgeConditional: false,
        ctx: makePreImportCtx(styleCtx.fileId, item.names),
        isPreImport: true,
      });
      continue;
    }
    const imp = item.imp;
    const dep = resolveStylesheetPath(file, imp.spec, cssState);
    if (!dep) continue;
    const nextBranches = intersectEdgeBranches(edgeBranches, imp.media);
    if (nextBranches && !nextBranches.length) continue;
    entries.push(
      ...expandStylesheets(
        [{ file: dep, edgeBranches: nextBranches, edgeLayer: qualifyAnonLayers(imp.layer, styleCtx.fileId), edgeConditional: Boolean(imp.hasSupports) }],
        cssState,
      ),
    );
  }
  const hasEntries = hasCssEntries(styleCtx);
  if (hasEntries) {
    entries.push({ file: "", edgeBranches, edgeLayer: "", edgeConditional: false, ctx: styleCtx, isPreImport: false });
  }
  return { styleCtx: hasEntries ? styleCtx : null, entries: compactExpanded(entries) };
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
  const collectEntryCss = (entryFile, prefixLayers = []) => {
    const visited = new Set();
    const entries = prefixLayers.length ? [...prefixLayers] : [];
    const modStack = [{ mod: entryFile, i: 0, items: null }];
    let hasExplicitCss = prefixLayers.length > 0;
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
        if (!item.dep) continue;
        for (const entry of expandStylesheets([{ file: item.dep, edgeBranches: null, edgeLayer: "", edgeConditional: false }], cssState)) {
          entries.push(entry);
          importedCssFiles.add(entry.file);
        }
      } else if (!visited.has(item.target)) {
        modStack.push({ mod: item.target, i: 0, items: null });
      }
    }
    const compacted = compactExpanded(entries);
    const sig = compacted.length ? compacted.map(expandedEntryKey).join("\x01") : hasExplicitCss ? "\0explicit" : "";
    if (compacted.length && !layersBySig.has(sig)) {
      layersBySig.set(
        sig,
        compacted.map((entry, idx) => ({ ...entry, sourceGroup: idx + 1 })),
      );
    }
    return sig;
  };

  // Tarjan emits SCCs in reverse topological order, so iterating downward visits sources first.
  const sccSigs = Array.from({ length: sccCount }, () => new Set());
  const htmlDrivenSccs = new Set();
  for (const { scriptMods, htmlLayers } of htmlEntries ?? []) {
    for (const mod of scriptMods) {
      const sid = sccIdOf.get(mod);
      if (sid === undefined) continue;
      htmlDrivenSccs.add(sid);
      sccSigs[sid].add(collectEntryCss(mod, htmlLayers));
    }
  }
  for (let id = sccCount - 1; id >= 0; id--) {
    if (sccInDeg[id] === 0 && !htmlDrivenSccs.has(id)) sccSigs[id].add(collectEntryCss(sccNodes[id][0]));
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
  return { sigsByFile, layersBySig, unimportedByPkg };
}

function buildHtmlCssLayers(masked, file, cssState, styleItems) {
  const items = [];
  for (const link of extractHtmlStylesheetLinks(masked)) {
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
    const entries = item.kind === "link" ? expandStylesheets([item.edge], cssState) : item.entries;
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

  const segments = pre?.segments ?? getCssSegments(masked, ext);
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
        cssLayerSets = [pre?.htmlLayers ?? collectHtmlLayers(masked, file, segments, segmentBlocks, cssState, ruleFilter)];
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

function collectHtmlLayers(masked, file, segments, segmentBlocks, cssState, ruleFilter) {
  const styleItems = [];
  for (let i = 0; i < segmentBlocks.length; i++) {
    const { entries } = expandStyleSegment(segments[i], segmentBlocks[i], file, cssState, ruleFilter);
    if (entries.length) styleItems.push({ offset: segments[i].tagOffset ?? segments[i].offset, entries });
  }
  return buildHtmlCssLayers(masked, file, cssState, styleItems);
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
    if (isIconRootVisuallyHidden(rootInfo, itemClasses, inline, item.hasCallSiteHiddenFalse)) return true;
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
  if (cssState?.byFile.size) {
    const htmlOwnedCssFiles = new Set();
    const htmlEntries = [];
    for (const file of otherFiles) {
      const ext = path.extname(file).toLowerCase();
      if (!MARKUP_EXTS.has(ext)) continue;
      const src = fs.readFileSync(file, "utf8");
      if (isMinifiedSource(src)) {
        minifiedFiles.add(file);
        continue;
      }
      const navLinks = /<nav[\s>]/i.test(src) ? new Set() : null;
      const masked = maskSource(src, ext, navLinks);
      if (HTML_EXTS.has(ext)) {
        const segments = getCssSegments(masked, ext);
        const segmentBlocks = parseSegmentBlocks(segments);
        const htmlLayers = collectHtmlLayers(masked, file, segments, segmentBlocks, cssState, ruleFilter);
        for (const entry of htmlLayers) {
          if (entry.file) htmlOwnedCssFiles.add(entry.file);
        }
        const scriptMods = [];
        for (const s of extractHtmlModuleScripts(masked)) {
          const mod = resolveHtmlScriptPath(file, s, fileSet, cssState.searchRoots, cssState.scriptCache);
          if (mod) scriptMods.push(mod);
        }
        if (scriptMods.length) htmlEntries.push({ scriptMods, htmlLayers });
        preByFile.set(file, { src, masked, navLinks, imports: null, htmlLayers, segments, segmentBlocks });
        continue;
      }
      const imports = /\bimport\b|\bexport\s*(?:\*|\{)/.test(src) ? extractRelativeImports(masked) : null;
      if (imports) importsByFile.set(file, imports);
      preByFile.set(file, { src, masked, navLinks, imports });
    }
    moduleGraph = buildModuleGraph(cssState, fileSet, importsByFile, htmlOwnedCssFiles, htmlEntries);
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
