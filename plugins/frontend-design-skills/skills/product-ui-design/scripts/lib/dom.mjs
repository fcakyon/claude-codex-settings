// Lightweight HTML/JSX/Vue/Svelte/Astro element parsing and node inspection helpers.

import {
  EMBED_OPEN_RE,
  HTML_TEMPLATE_EXTS,
  HTML_VOID_TAGS,
  ICON_PKG_RE,
  JS_EXTS,
  JSX_TAG_PREFIX_KEYWORDS,
  STICKY_TAG_RE,
  TW_TOKEN_RE,
} from "./constants.mjs";
import { parseDeclarations, parseInlineStyleObject, stripVariantPrefix } from "./css.mjs";
import {
  findBalancedEnd,
  findTagEnd,
  isRegexStart,
  scanTemplateLiteral,
  skipQuoted,
  skipRegexLiteral,
  skipTemplateLiteral,
} from "./mask.mjs";

export function readAttrValue(tagText, start) {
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

export function hasSameTagOpen(snippet, tagLow) {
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
export function extractJsStringChunks(expr) {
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

export function tokenizeClassLiterals(chunks, tokenPattern = TW_TOKEN_RE) {
  const tokens = [];
  for (const chunk of chunks) {
    for (const tok of chunk.split(/\s+/)) {
      if (tok && tokenPattern.test(tok)) tokens.push(tok);
    }
  }
  return tokens;
}

export function extractTagClasses(tagText, tokenPattern = TW_TOKEN_RE, skipConditional = false) {
  const chunks = [];
  for (const m of tagText.matchAll(/(?<![\w-])(?:class|className)\s*=\s*/g)) {
    const val = readAttrValue(tagText, m.index + m[0].length);
    if (!val || (skipConditional && val.kind !== "quoted" && /\?|&&|\|\|/.test(val.body))) continue;
    if (val.kind === "quoted") chunks.push(val.body);
    else chunks.push(...extractJsStringChunks(val.body));
  }
  return tokenizeClassLiterals(chunks, tokenPattern);
}

export function extractIconSymbols(masked) {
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

function createElementNode(tagName, openOffset, openEnd, selfClosing, tagText, parent, inMap, branchPath = parent?.branchPath ?? []) {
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
    branchPath,
    tokens: null,
    baseSet: null,
    inlineDecls: null,
  };
}

function currentBranchPath(stack, parentNode) {
  const path = parentNode?.branchPath ? [...parentNode.branchPath] : [];
  let start = stack.length;
  while (start > 0 && stack[start - 1].kind === "expr") start--;
  for (let k = start; k < stack.length; k++) {
    for (const t of stack[k].ternaries) path.push([t.id, t.arm]);
  }
  return path;
}

export function areMutuallyExclusive(nodeA, nodeB) {
  const pathA = nodeA?.branchPath;
  const pathB = nodeB?.branchPath;
  if (!pathA?.length || !pathB?.length) return false;
  for (const [idA, armA] of pathA) {
    for (const [idB, armB] of pathB) {
      if (idA === idB && armA !== armB) return true;
    }
  }
  return false;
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

let nextTernaryId = 0;

export function parseMarkupElements(masked, ext) {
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
          stack.push({
            kind: "expr",
            parentNode: top?.kind === "tag" ? top.node : null,
            exprStart: i,
            nest: 1,
            ternaries: [],
            hadChildTag: false,
          });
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
    if (c === "{" || c === "(" || c === "[") {
      if (top?.kind === "expr") top.nest++;
      i++;
      continue;
    }
    if (c === ")" || c === "]") {
      if (top?.kind === "expr") {
        if (top.nest > 1) top.nest--;
        while (top.ternaries.length && top.ternaries.at(-1).nest > top.nest) top.ternaries.pop();
      }
      i++;
      continue;
    }
    if (c === "?" && top?.kind === "expr" && masked[i + 1] !== "." && masked[i + 1] !== "?" && masked[i - 1] !== "?") {
      top.ternaries.push({ id: ++nextTernaryId, arm: 0, nest: top.nest });
      i++;
      continue;
    }
    if (c === ":" && top?.kind === "expr") {
      for (let k = top.ternaries.length - 1; k >= 0; k--) {
        const entry = top.ternaries[k];
        if (entry.arm === 0 && entry.nest === top.nest) {
          top.ternaries.length = k + 1;
          entry.arm = 1;
          break;
        }
      }
      i++;
      continue;
    }
    if (c === "}") {
      if (top?.kind === "expr") {
        top.nest--;
        while (top.ternaries.length && top.ternaries.at(-1).nest > top.nest) top.ternaries.pop();
        if (top.nest === 0) {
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
        const branchPath = currentBranchPath(stack, parentNode);
        const inMap = top?.kind === "expr" && hasUnclosedMapCall(masked.slice(top.exprStart + 1, i));
        if (top?.kind === "expr") top.hadChildTag = true;
        const node = createElementNode("", i, i + 2, false, "<>", parentNode, inMap, branchPath);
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
            const branchPath = currentBranchPath(stack, parentNode);
            const inMap = top?.kind === "expr" && hasUnclosedMapCall(masked.slice(top.exprStart + 1, i));
            if (top?.kind === "expr") top.hadChildTag = true;
            const tagLow = tagName.toLowerCase();
            const isVoid = allowHtmlVoid && tagName === tagLow && HTML_VOID_TAGS.has(tagLow);
            const selfClosing = tagText.endsWith("/>") || isVoid;
            const node = createElementNode(tagName, i, gt + 1, selfClosing, tagText, parentNode, inMap, branchPath);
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

export function getNodeTokens(node) {
  if (!node.tokens) node.tokens = extractTagClasses(node.tagText);
  return node.tokens;
}

export function getNodeBaseSet(node) {
  if (!node.baseSet) node.baseSet = new Set(getNodeTokens(node).map(stripVariantPrefix));
  return node.baseSet;
}

export function getNodeInlineDecls(node) {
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

export function extractAttrValues(tagText, attrNames) {
  const values = [];
  const re = new RegExp(`(?<![\\w-])(?:${attrNames.join("|")})\\s*=\\s*`, "gi");
  for (const m of tagText.matchAll(re)) {
    const val = readAttrValue(tagText, m.index + m[0].length);
    if (val) values.push(val);
  }
  return values;
}

export function foldTurkish(text) {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0131/g, "i")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function getSubtreeText(node) {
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

export function getSubtreeExprs(node) {
  const exprs = [];
  const walk = (n) => {
    for (const e of n.ownExprs) exprs.push(e.expr);
    for (const ch of n.children) walk(ch);
  };
  walk(node);
  return exprs;
}

export function unwrapFragments(children) {
  const out = [];
  for (const ch of children) {
    if (ch.tagName === "") out.push(...unwrapFragments(ch.children));
    else out.push(ch);
  }
  return out;
}

export function hasSubtreeTag(node, predicate) {
  for (const ch of node.children) {
    if (predicate(ch) || hasSubtreeTag(ch, predicate)) return true;
  }
  return false;
}

export function isInteractiveElement(node) {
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
