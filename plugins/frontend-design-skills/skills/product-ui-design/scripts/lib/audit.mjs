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
  checkCssResponsiveRisks,
  checkDeclarations,
  checkFixedDescendantTraps,
  collectCssContext,
  createCssContext,
  getCssSegments,
  intersectBranch,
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
import { findBalancedEnd, findTagEnd, maskSource } from "./mask.mjs";
import { extractRelativeImports, hasElementOwnNoShrink, pickInnermostScope, scanMarkupStructure } from "./structural.mjs";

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
const LINK_ATTR_RE = /\b(rel|href|media)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/gi;
const EMPTY_MAP = new Map();

const hasCssEntries = (ctx) => Boolean(ctx && (ctx.classes.size || ctx.icons.size || ctx.layerOrder.length));

function extractHtmlStylesheetLinks(masked) {
  const links = [];
  for (const m of masked.matchAll(/<link\b/gi)) {
    const end = findTagEnd(masked, m.index + m[0].length);
    if (end === -1) continue;
    const tag = masked.slice(m.index, end + 1);
    let rel = "";
    let href = "";
    let media = "";
    LINK_ATTR_RE.lastIndex = 0;
    let attr;
    while ((attr = LINK_ATTR_RE.exec(tag)) !== null) {
      const val = (attr[2] ?? attr[3] ?? attr[4] ?? "").trim();
      const key = attr[1].toLowerCase();
      if (key === "rel") rel = val.toLowerCase();
      else if (key === "href") href = val;
      else if (key === "media") media = val.toLowerCase();
    }
    if (!rel.split(/\s+/).includes("stylesheet") || !href || EXTERNAL_URL_RE.test(href)) continue;
    links.push({ href, media, offset: m.index });
  }
  return links;
}

function resolveStylesheetPath(fromFile, href, cssState) {
  const key = `${fromFile}\0${href}`;
  if (cssState.resolveCache.has(key)) return cssState.resolveCache.get(key);
  const { byFile, searchRoots } = cssState;
  const clean = href.replace(/[?#].*$/, "");
  const probeDir = (dir, rel) => {
    const direct = path.resolve(dir, rel);
    if (byFile.has(direct)) return direct;
    const pub = path.resolve(dir, "public", rel);
    return byFile.has(pub) ? pub : null;
  };
  let found = null;
  if (clean.startsWith("/")) {
    const rel = clean.slice(1);
    let dir = path.dirname(fromFile);
    while (!found) {
      found = probeDir(dir, rel);
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    for (let i = 0; !found && i < searchRoots.length; i++) found = probeDir(searchRoots[i], rel);
  } else if (clean) {
    const cand = path.resolve(path.dirname(fromFile), clean);
    if (byFile.has(cand)) found = cand;
  }
  cssState.resolveCache.set(key, found);
  return found;
}

function intersectEdgeBranches(parentBranches, query) {
  if (!query) return parentBranches;
  const next = mediaScreenBranches([query], false);
  if (!next.length) return [];
  if (!parentBranches) return next;
  const merged = [];
  for (const a of parentBranches) {
    for (const b of next) {
      const m = intersectBranch(a, b);
      if (m) merged.push(m);
    }
  }
  return merged;
}

const edgeBranchKey = (branches) => (branches ? branches.map((b) => `${b.lo}:${b.loOpen}:${b.hi}:${b.hiOpen}:${b.conditional}`).join(",") : "");
const edgeCacheKey = (edge) => `${edge.file}\0${edge.edgeLayer}\0${edge.edgeConditional}\0${edgeBranchKey(edge.edgeBranches)}`;

function expandStylesheets(startEdges, cssState) {
  const cacheKey = startEdges.length === 1 ? edgeCacheKey(startEdges[0]) : startEdges.map(edgeCacheKey).join("\x01");
  const cached = cssState.expandCache.get(cacheKey);
  if (cached) return cached;
  const ordered = [];
  const visiting = new Set();
  const emitted = new Set();
  const visit = (edge) => {
    const key = edgeCacheKey(edge);
    if (emitted.has(key) || visiting.has(key)) return;
    const info = cssState.byFile.get(edge.file);
    if (!info) return;
    visiting.add(key);
    if (info.preImportCtx) ordered.push({ ...edge, ctx: info.preImportCtx });
    for (const imp of info.imports) {
      const dep = resolveStylesheetPath(edge.file, imp.spec, cssState);
      if (!dep) continue;
      const nextBranches = intersectEdgeBranches(edge.edgeBranches, imp.media);
      if (nextBranches && !nextBranches.length) continue;
      const qualLayer = qualifyAnonLayers(imp.layer, info.ctx.fileId);
      visit({
        file: dep,
        edgeBranches: nextBranches,
        edgeLayer: applyEdgeLayer(qualLayer, edge.edgeLayer),
        edgeConditional: Boolean(edge.edgeConditional || imp.hasSupports),
      });
    }
    visiting.delete(key);
    emitted.add(key);
    ordered.push({ ...edge, ctx: info.ctx });
  };
  for (const edge of startEdges) visit(edge);
  cssState.expandCache.set(cacheKey, ordered);
  return ordered;
}

function nearestPackageRoot(dir, cache) {
  if (cache.has(dir)) return cache.get(dir);
  const pkgPath = path.join(dir, "package.json");
  if (fs.existsSync(pkgPath)) {
    cache.set(dir, dir);
    return dir;
  }
  const parent = path.dirname(dir);
  const res = parent === dir ? "" : nearestPackageRoot(parent, cache);
  cache.set(dir, res);
  return res;
}

function buildModuleGraph(cssState, fileSet, importsByFile) {
  const parent = new Map();
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x);
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r);
    while (parent.get(x) !== r) {
      const next = parent.get(x);
      parent.set(x, r);
      x = next;
    }
    return r;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  const importedCssFiles = new Set();
  const directCssByFile = new Map();
  for (const [file, imp] of importsByFile) {
    const seenSpecs = new Set();
    for (const binding of imp.bindings.values()) {
      if (seenSpecs.has(binding.spec)) continue;
      seenSpecs.add(binding.spec);
      const target = resolveRelativeModule(file, binding.spec, fileSet);
      if (target) union(file, target);
    }
    if (imp.cssSpecs.length) {
      const edges = [];
      for (const spec of imp.cssSpecs) {
        const dep = resolveStylesheetPath(file, spec, cssState);
        if (dep) edges.push({ file: dep, edgeBranches: null, edgeLayer: "", edgeConditional: false });
      }
      if (edges.length) {
        const expanded = expandStylesheets(edges, cssState);
        directCssByFile.set(file, expanded);
        for (const entry of expanded) importedCssFiles.add(entry.file);
      }
    }
  }
  const compCss = new Map();
  for (const [file, expanded] of directCssByFile) {
    const root = find(file);
    let map = compCss.get(root);
    if (!map) {
      map = new Map();
      compCss.set(root, map);
    }
    for (const entry of expanded) {
      if (!map.has(entry.file)) map.set(entry.file, entry);
    }
  }
  const unimportedByPkg = new Map();
  for (const [cssFile, info] of cssState.byFile) {
    if (importedCssFiles.has(cssFile) || !hasCssEntries(info.ctx)) continue;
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
  return { find, compCss, unimportedByPkg, directCssByFile };
}

function buildHtmlCssLayers(masked, file, cssState, styleEntries) {
  const items = [];
  for (const link of extractHtmlStylesheetLinks(masked)) {
    const resolved = resolveStylesheetPath(file, link.href, cssState);
    if (!resolved) continue;
    const edgeBranches = intersectEdgeBranches(null, link.media);
    if (edgeBranches && !edgeBranches.length) continue;
    items.push({ kind: "link", offset: link.offset, edge: { file: resolved, edgeBranches, edgeLayer: "", edgeConditional: false } });
  }
  for (const s of styleEntries) items.push({ kind: "style", offset: s.offset, ctx: s.ctx });
  items.sort((a, b) => a.offset - b.offset);
  const layers = [];
  let seq = 0;
  for (const item of items) {
    if (item.kind === "link") {
      for (const entry of expandStylesheets([item.edge], cssState)) {
        layers.push({ ...entry, sourceGroup: ++seq });
      }
    } else {
      layers.push({ ctx: item.ctx, sourceGroup: ++seq });
    }
  }
  return layers;
}

function buildModuleCssLayers(file, cssState, fileLocalCss, graph) {
  const direct = graph?.directCssByFile.get(file) ?? [];
  const compMap = graph ? graph.compCss.get(graph.find(file)) : null;
  const layers = [];
  if (compMap?.size) {
    const directFiles = direct.length ? new Set(direct.map((e) => e.file)) : null;
    for (const [cssFile, entry] of compMap) {
      if (!directFiles?.has(cssFile)) layers.push({ ...entry, sourceGroup: 0 });
    }
  } else if (!direct.length && graph?.unimportedByPkg.size) {
    const callerDir = path.dirname(file);
    const callerPkg = nearestPackageRoot(callerDir, cssState.pkgCache);
    const byDir = graph.unimportedByPkg.get(callerPkg);
    if (byDir) {
      let dir = callerDir;
      while (true) {
        const list = byDir.get(dir);
        if (list) for (const ctx of list) layers.push({ ctx, sourceGroup: 0 });
        if (dir === callerPkg) break;
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
      }
    }
  }
  for (let i = 0; i < direct.length; i++) layers.push({ ...direct[i], sourceGroup: i + 1 });
  if (fileLocalCss) layers.push({ ctx: fileLocalCss, sourceGroup: direct.length + 1 });
  return layers;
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

  const anonCounter = { value: 0 };
  const segments = getCssSegments(masked, ext);
  const segmentBlocks = segments.map((segment) =>
    parseCssBlocks(segment.text, segment.offset, { includeTopLevel: segment.includeTopLevel, anonCounter }),
  );
  let cachedRelativeImports = pre?.imports ?? null;
  const getRelativeImports = () => (cachedRelativeImports ??= extractRelativeImports(masked));
  let fileLocalCss = null;
  let cssLayers = [];
  if (cssState) {
    if (isCss) {
      if (!CSS_MODULE_RE.test(file)) {
        const fileCtx = createCssContext(++cssState.nextFileId);
        const imports = [];
        const preImportLayers = [];
        for (const blocks of segmentBlocks) {
          collectCssContext(blocks, fileCtx, ruleFilter);
          if (blocks.imports?.length) imports.push(...blocks.imports);
          if (blocks.preImportLayers?.length) preImportLayers.push(...blocks.preImportLayers);
        }
        if (hasCssEntries(fileCtx) || imports.length) {
          const preImportCtx = preImportLayers.length ? { fileId: fileCtx.fileId, classes: EMPTY_MAP, icons: EMPTY_MAP, layerOrder: preImportLayers } : null;
          cssState.byFile.set(file, { ctx: fileCtx, imports, preImportCtx });
        }
      }
    } else if (MARKUP_EXTS.has(ext) && masked.includes("<")) {
      if (isHtml) {
        const styleEntries = [];
        for (let i = 0; i < segmentBlocks.length; i++) {
          const styleCtx = createCssContext(++cssState.nextFileId);
          collectCssContext(segmentBlocks[i], styleCtx, ruleFilter);
          if (hasCssEntries(styleCtx)) styleEntries.push({ offset: segments[i].offset, ctx: styleCtx });
        }
        cssLayers = buildHtmlCssLayers(masked, file, cssState, styleEntries);
      } else {
        if (segmentBlocks.length > 0) {
          const localCssCtx = createCssContext(++cssState.nextFileId);
          for (const blocks of segmentBlocks) collectCssContext(blocks, localCssCtx, ruleFilter);
          if (hasCssEntries(localCssCtx)) fileLocalCss = localCssCtx;
        }
        cssLayers = buildModuleCssLayers(file, cssState, fileLocalCss, moduleGraph);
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
      scanMarkupStructure(masked, ext, ruleFilter, emit, cssLayers, iconTracker, file, fileLocalCss, getRelativeImports);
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

function resolveRelativeModule(callerFile, spec, fileSet) {
  const base = path.resolve(path.dirname(callerFile), spec);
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
    if (rootInfo.hidden) return true;
    const itemClasses = rootInfo.forwardsClass && item.callSiteClasses?.size ? new Set([...rootInfo.itemClasses, ...item.callSiteClasses]) : rootInfo.itemClasses;
    const inline = rootInfo.forwardsStyle && item.callSiteInline?.length ? [...rootInfo.inline, ...item.callSiteInline] : rootInfo.inline;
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
    for (const file of otherFiles) {
      const ext = path.extname(file).toLowerCase();
      if (HTML_EXTS.has(ext) || !MARKUP_EXTS.has(ext)) continue;
      const src = fs.readFileSync(file, "utf8");
      if (isMinifiedSource(src)) {
        minifiedFiles.add(file);
        continue;
      }
      const navLinks = /<nav[\s>]/i.test(src) ? new Set() : null;
      const masked = maskSource(src, ext, navLinks);
      const imports = /\bimport\b/.test(src) ? extractRelativeImports(masked) : null;
      if (imports) importsByFile.set(file, imports);
      preByFile.set(file, { src, masked, navLinks, imports });
    }
    moduleGraph = buildModuleGraph(cssState, fileSet, importsByFile);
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
