// Lexical scanning and comment-masking helpers that preserve newlines and offsets.

import {
  EMBED_OPEN_RE,
  HTML_COMMENT_EXTS,
  HTML_TEMPLATE_EXTS,
  JS_EXTS,
  REGEX_PREFIX_KEYWORDS,
  SLASH_COMMENT_EXTS,
  STICKY_TAG_RE,
  TAG_SCAN_LIMIT,
} from "./constants.mjs";

/** Skip past a single- or double-quoted literal starting at `start`. */
export function skipQuoted(text, start, { stopOnNewline = false, requireCloseOnLine = false } = {}) {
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

export function isRegexStart(text, slashIdx) {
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

export function skipRegexLiteral(text, start) {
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

export function scanTemplateLiteral(text, start, { limit = text.length, onStatic, onInterp } = {}) {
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

export function skipTemplateLiteral(text, start, limit = text.length) {
  return scanTemplateLiteral(text, start, { limit });
}

/** Return the index past a string, template or regex literal starting at `i`, or `i` when none starts there. */
export function skipJsLiteral(text, i, limit = text.length) {
  const c = text[i];
  if (c === '"' || c === "'") return skipQuoted(text, i, { stopOnNewline: true });
  if (c === "`") return skipTemplateLiteral(text, i, limit);
  return c === "/" && isRegexStart(text, i) ? skipRegexLiteral(text, i) : i;
}

/** Find matching closing delimiter starting at `openIdx` (respecting strings/templates/regexes), or -1 if unclosed. */
export function findBalancedEnd(text, openIdx, openCh, closeCh, maxLen = Infinity) {
  let depth = 0;
  const limit = Math.min(text.length, openIdx + maxLen);
  let i = openIdx;
  while (i < limit) {
    const next = skipJsLiteral(text, i, limit);
    if (next !== i) {
      i = next;
      continue;
    }
    const c = text[i];
    if (c === openCh) depth++;
    else if (c === closeCh) {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

/** Find matching `>` for an HTML/JSX opening tag, bounded by `TAG_SCAN_LIMIT`. */
export function findTagEnd(src, start) {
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

export function replaceSliceKeepingNewlines(text, from, to, fill = " ") {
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

const isTagSpace = (c) => c === 32 || c === 9 || c === 10 || c === 13 || c === 12;
const isTagNameStart = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 58;
const isTagNameChar = (c) => isTagNameStart(c) || (c >= 48 && c <= 57) || c === 46 || c === 45;

/** Iterate attributes and JSX spreads in an HTML/JSX opening tag via `onEntry(entry)`. */
export function scanTagAttrs(tagText, onEntry) {
  let i = 1;
  while (i < tagText.length && isTagNameChar(tagText.charCodeAt(i))) i++;
  while (i < tagText.length) {
    while (i < tagText.length && isTagSpace(tagText.charCodeAt(i))) i++;
    if (i >= tagText.length) break;
    const ch = tagText[i];
    if (ch === ">" || (ch === "/" && tagText[i + 1] === ">")) break;
    if (ch === "{") {
      const end = findBalancedEnd(tagText, i, "{", "}");
      if (end === -1) break;
      onEntry({ kind: "spread", expr: tagText.slice(i + 1, end).trim() });
      i = end + 1;
      continue;
    }
    const start = i;
    if (!isTagNameStart(tagText.charCodeAt(i))) {
      i++;
      continue;
    }
    i++;
    while (i < tagText.length && isTagNameChar(tagText.charCodeAt(i))) i++;
    const name = tagText.slice(start, i);
    while (i < tagText.length && isTagSpace(tagText.charCodeAt(i))) i++;
    let valKind = "bool";
    let value = "";
    if (tagText[i] === "=") {
      i++;
      while (i < tagText.length && isTagSpace(tagText.charCodeAt(i))) i++;
      const vch = tagText[i];
      if (vch === '"' || vch === "'") {
        const end = skipQuoted(tagText, i);
        valKind = "quoted";
        value = tagText.slice(i + 1, tagText[end - 1] === vch ? end - 1 : end);
        i = end;
      } else if (vch === "{") {
        const end = findBalancedEnd(tagText, i, "{", "}");
        if (end === -1) break;
        valKind = "expr";
        value = tagText.slice(i + 1, end).trim();
        i = end + 1;
      } else {
        const vStart = i;
        while (i < tagText.length) {
          const code = tagText.charCodeAt(i);
          if (isTagSpace(code) || code === 62 || (code === 47 && tagText.charCodeAt(i + 1) === 62)) break;
          i++;
        }
        valKind = "quoted";
        value = tagText.slice(vStart, i);
      }
    }
    onEntry({ kind: "attr", name, valKind, value });
  }
}

/** Parse literal attributes from an HTML/JSX opening tag, keeping the first occurrence and optionally filtering keys. */
export function readHtmlTagAttrs(tagText, wanted = null) {
  const attrs = new Map();
  scanTagAttrs(tagText, (entry) => {
    if (entry.kind !== "attr" || entry.valKind === "expr") return;
    const key = entry.name.toLowerCase();
    if ((wanted && !wanted.has(key)) || attrs.has(key)) return;
    attrs.set(key, entry.value);
  });
  return attrs;
}
