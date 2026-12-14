import assert from 'node:assert/strict';

const ALIGN_SELECTOR = 'button, a, [role="button"], [role="tab"], [role="menuitem"]';
const CONTROL_FIT_SELECTOR = 'button, a, [role="button"], [role="tab"]';
const INTERACTIVE_TEXT_FIT_SELECTOR = 'button, a, [role="tab"], [role="menuitem"], [role="option"], [role="button"], summary';
const DEFAULT_TEXT_FIT_SELECTOR = `${INTERACTIVE_TEXT_FIT_SELECTOR}, label, th, h1, h2, h3`;

export const overflow = page => page.evaluate(() => {
  if (document.documentElement.scrollWidth <= innerWidth + 1) return [];
  const elements = [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 5)
    .map(el => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${[...el.classList].map(name => '.' + name).join('')} right=${Math.round(el.getBoundingClientRect().right)}`);
  return elements.length ? elements : [`html scrollWidth=${document.documentElement.scrollWidth}`];
});

// Run inline alignment or text-fit checks inside one CSP-safe browser evaluation with shared style and visibility caches.
async function evaluateLayout(page, mode, options) {
  return page.evaluate(async ({mode, options}) => {
    const round1 = value => Math.round(value * 10) / 10;
    const styleCache = new WeakMap();
    const styleOf = el => {
      let cached = styleCache.get(el);
      if (!cached) {
        cached = getComputedStyle(el);
        styleCache.set(el, cached);
      }
      return cached;
    };

    const rectCache = new WeakMap();
    const rectOf = el => {
      if (!rectCache.has(el)) rectCache.set(el, el.getBoundingClientRect());
      return rectCache.get(el);
    };

    const describeEl = el => {
      const tag = el.localName || el.tagName.toLowerCase();
      const id = el.id ? `#${el.id}` : '';
      const classes = [...el.classList].slice(0, 3).map(name => `.${name}`).join('');
      return `${tag}${id}${classes}`;
    };

    const isVisuallyHidden = (style, rect) =>
      style.clipPath === 'inset(50%)' ||
      style.clip === 'rect(0px, 0px, 0px, 0px)' ||
      style.clip === 'rect(0px 0px 0px 0px)' ||
      (rect.width <= 1 &&
        rect.height <= 1 &&
        (style.overflow === 'hidden' || style.overflowX === 'hidden' || style.overflowY === 'hidden'));

    const ignoreSelector = options.ignoreSelector || '';
    const hiddenCache = new WeakMap();
    const isSubtreeHidden = (el, style = styleOf(el)) => {
      if (!hiddenCache.has(el)) {
        const hidden = (ignoreSelector && el.matches(ignoreSelector)) || style.display === 'none' ||
          parseFloat(style.opacity) === 0 || (style.display !== 'contents' && isVisuallyHidden(style, rectOf(el))) ||
          (el.parentElement && isSubtreeHidden(el.parentElement));
        hiddenCache.set(el, Boolean(hidden));
      }
      return hiddenCache.get(el);
    };
    const isElementHidden = (el, style = styleOf(el)) =>
      style.visibility === 'hidden' || style.visibility === 'collapse' || isSubtreeHidden(el, style);

    const collectTargets = (rootSelector, selector) => {
      const targets = new Set();
      for (const scope of document.querySelectorAll(rootSelector)) {
        if (scope.matches(selector)) targets.add(scope);
        for (const match of scope.querySelectorAll(selector)) targets.add(match);
      }
      return targets;
    };

    const clips = value => value === 'hidden' || value === 'clip';
    const scrolls = value => value === 'auto' || value === 'scroll';
    const transparent = color =>
      !color ||
      color === 'transparent' ||
      /^rgba?\(.*?,\s*0(?:\.0+)?\)$/.test(color) ||
      /\/\s*0(?:\.0+)?\s*\)$/.test(color);
    const visibleShadow = shadow => shadow !== 'none' &&
      shadow.replace(/(?:rgba?|color)\([^)]*\)/g, color => transparent(color) ? '' : color)
        .split(/,(?![^()]*\))/).some(part => /(?:rgba?|color)\(/.test(part));
    const hasHorizontalBorder = style =>
      (parseFloat(style.borderLeftWidth) >= 1 && !transparent(style.borderLeftColor)) ||
      (parseFloat(style.borderRightWidth) >= 1 && !transparent(style.borderRightColor));
    const hasVisibleBorder = style =>
      hasHorizontalBorder(style) ||
      (parseFloat(style.borderTopWidth) >= 1 && !transparent(style.borderTopColor)) ||
      (parseFloat(style.borderBottomWidth) >= 1 && !transparent(style.borderBottomColor));

    const waitForFonts = async context => {
      void document.documentElement.offsetWidth;
      if (document.fonts?.status !== 'loading') return;
      let timeout;
      try {
        await Promise.race([
          document.fonts.ready,
          new Promise((_, reject) => {
            timeout = setTimeout(() => reject(new Error(
              `Fonts did not load within 3000ms at ${location.href} [${context.locale || 'default'} ${context.viewport}]`,
            )), 3000);
          }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
    };

    if (mode === 'textFit') {
      const {
        root, selector, allowEllipsisSelector, minEdgePx, maxOverflowPx, checkVertical,
        checkEllipsis, locale, interactiveSelector,
      } = options;
      const context = {locale: locale || document.documentElement.lang || '', viewport: `${innerWidth}x${innerHeight}`};
      await waitForFonts(context);

      const range = document.createRange();
      const targets = collectTargets(root, selector);
      const violations = [];
      let checked = 0;

      const paths = new Set();
      for (const target of targets) {
        for (let element = target; element && !paths.has(element); element = element.parentElement) paths.add(element);
      }

      const visit = (element, inTarget = false, style = styleOf(element), out = []) => {
        if (isSubtreeHidden(element, style)) return;
        const box = rectOf(element);
        const visible = !isElementHidden(element, style);
        const target = targets.has(element) && visible && box.width > 0 && box.height > 0;
        if (target) checked++;
        const start = out.length;
        for (const child of element.childNodes) {
          if (child.nodeType === Node.TEXT_NODE && visible && (inTarget || target)) {
            const text = child.textContent.trim();
            if (!text) continue;
            range.setStart(child, child.textContent.search(/\S/));
            range.setEnd(child, child.textContent.trimEnd().length);
            for (const rect of range.getClientRects()) {
              if (rect.width && rect.height) {
                const {left, right, top, bottom} = rect;
                out.push({left, right, top, bottom, child, text});
              }
            }
          } else if (child.nodeType === Node.ELEMENT_NODE && child.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
            (inTarget || target || paths.has(child))) {
            const childStyle = styleOf(child);
            const positioned = childStyle.position === 'absolute' || childStyle.position === 'fixed';
            if (positioned && !paths.has(child)) continue;
            visit(child, !positioned && (inTarget || target), childStyle, positioned ? [] : out);
          }
        }

        if (out.length === start || !box.width || !box.height) return;
        const clipX = clips(style.overflowX);
        const clipY = clips(style.overflowY);
        const scrollableX = scrolls(style.overflowX);
        const scrollableY = scrolls(style.overflowY);
        if (!target && !clipX && !clipY && !scrollableX && !scrollableY) return;

        const left = box.left + parseFloat(style.borderLeftWidth);
        const right = box.right - parseFloat(style.borderRightWidth);
        const top = box.top + parseFloat(style.borderTopWidth);
        const bottom = box.bottom - parseFloat(style.borderBottomWidth);
        let leftGap = Infinity;
        let rightGap = Infinity;
        let topGap = Infinity;
        let bottomGap = Infinity;
        let edgeGap = Infinity;
        for (let i = start; i < out.length; i++) {
          const rect = out[i];
          leftGap = Math.min(leftGap, rect.left - left);
          rightGap = Math.min(rightGap, right - rect.right);
          topGap = Math.min(topGap, rect.top - top);
          bottomGap = Math.min(bottomGap, bottom - rect.bottom);
          if (!rect.allowedEllipsis) edgeGap = Math.min(edgeGap, rect.left - left, right - rect.right);
        }
        const extrudedX = -Math.min(leftGap, rightGap);
        const extrudedY = -Math.min(topGap, bottomGap);
        const overflowX = Math.max(extrudedX, Math.min(element.scrollWidth - element.clientWidth,
          Math.max(parseFloat(style.paddingLeft) - leftGap, parseFloat(style.paddingRight) - rightGap)));
        const overflowY = Math.max(extrudedY, Math.min(element.scrollHeight - element.clientHeight,
          Math.max(parseFloat(style.paddingTop) - topGap, parseFloat(style.paddingBottom) - bottomGap)));
        const ellipsis = style.textOverflow === 'ellipsis';
        const allowedEllipsis = clipX && ellipsis && (!checkEllipsis || (allowEllipsisSelector && element.closest(allowEllipsisSelector)));
        const multilineClamp = Number(style.webkitLineClamp) > 1 && !/^(?:nowrap|pre)$/.test(style.whiteSpace);
        const report = (kind, px) => {
          const seen = new Map();
          for (let i = start; i < out.length; i++) seen.set(out[i].child, out[i].text);
          const label = [...seen.values()].join(' ').replace(/\s+/g, ' ');
          violations.push({kind, target: describeEl(element), label: label.slice(0, 100), px: round1(px)});
        };
        if (clipX && overflowX > maxOverflowPx && !allowedEllipsis) report(ellipsis ? 'truncated-ellipsis' : 'clipped-x', overflowX);
        if (checkVertical && clipY && overflowY > maxOverflowPx && !multilineClamp) report('clipped-y', overflowY);
        if (target) {
          if (extrudedX > maxOverflowPx && !scrollableX && !clipX) report('extruded-x', extrudedX);
          if (checkVertical && extrudedY > maxOverflowPx && !scrollableY && !clipY &&
            (element.scrollHeight - element.clientHeight > maxOverflowPx || extrudedY > parseFloat(style.fontSize) * 0.25)) {
            report('extruded-y', extrudedY);
          }
          const parentBackground = element.parentElement && styleOf(element.parentElement).backgroundColor;
          const boxed = (!transparent(style.backgroundColor) && style.backgroundColor !== parentBackground) ||
            hasHorizontalBorder(style) ||
            visibleShadow(style.boxShadow);
          if (element.matches(interactiveSelector) && boxed && !scrollableX && !allowedEllipsis &&
            extrudedX <= maxOverflowPx && edgeGap < minEdgePx) report('crowded-edge', minEdgePx - edgeGap);
        }
        if (!clipX && !clipY && !scrollableX && !scrollableY) return;
        let write = start;
        for (let i = start; i < out.length; i++) {
          const rect = out[i];
          if (clipX || scrollableX) {
            rect.left = Math.max(left, rect.left);
            rect.right = Math.min(right, rect.right);
          }
          if (clipY || scrollableY) {
            rect.top = Math.max(top, rect.top);
            rect.bottom = Math.min(bottom, rect.bottom);
          }
          if (rect.left < rect.right && rect.top < rect.bottom) {
            rect.allowedEllipsis = Boolean(rect.allowedEllipsis || (allowedEllipsis && overflowX > maxOverflowPx));
            out[write++] = rect;
          }
        }
        out.length = write;
      };
      if (paths.size) visit(document.documentElement);
      return {...context, checked, violations};
    }

    if (mode === 'controlFit') {
      const {root, selector, maxOverflowPx, maxOverlapPx, locale} = options;
      const context = {locale: locale || document.documentElement.lang || '', viewport: `${innerWidth}x${innerHeight}`};
      await waitForFonts(context);

      const rootScopes = new Set(document.querySelectorAll(root));
      const scopeCache = new WeakMap();
      const inRootScope = el => {
        if (!el) return false;
        if (!scopeCache.has(el)) scopeCache.set(el, rootScopes.has(el) || inRootScope(el.parentElement));
        return scopeCache.get(el);
      };
      const controlLabel = el => (el.getAttribute('aria-label') || el.innerText || el.textContent || '')
        .replace(/\s+/g, ' ').trim().slice(0, 80);

      const controls = [];
      for (const control of collectTargets(root, selector)) {
        if (isElementHidden(control)) continue;
        const style = styleOf(control);
        if (style.position === 'absolute' || style.position === 'fixed') continue;
        const rect = rectOf(control);
        if (rect.width <= 0 || rect.height <= 0) continue;
        controls.push({el: control, style, rect, label: controlLabel(control)});
      }

      const violations = [];

      for (const {el, rect, label} of controls) {
        let clippedOnly = false;
        for (let anc = el.parentElement; anc && inRootScope(anc); anc = anc.parentElement) {
          const ancStyle = styleOf(anc);
          if (ancStyle.display !== 'contents' && ancStyle.display !== 'inline') {
            if (scrolls(ancStyle.overflowX)) break;
            const boxed = !clippedOnly && (!transparent(ancStyle.backgroundColor) || hasVisibleBorder(ancStyle));
            if (clips(ancStyle.overflowX) || boxed) {
              const cRect = rectOf(anc);
              const contentLeft = cRect.left + (parseFloat(ancStyle.borderLeftWidth) || 0);
              const contentRight = cRect.right - (parseFloat(ancStyle.borderRightWidth) || 0);
              const overflowPx = Math.max(contentLeft - rect.left, rect.right - contentRight);
              if (overflowPx > maxOverflowPx) {
                violations.push({
                  kind: 'container-overflow',
                  target: describeEl(el),
                  container: describeEl(anc),
                  label,
                  px: round1(overflowPx),
                });
                break;
              }
            }
          }
          if (ancStyle.position === 'fixed') break;
          if (ancStyle.position === 'absolute') clippedOnly = true;
        }
      }

      const byParent = new Map();
      for (const control of controls) {
        const parent = control.el.parentElement;
        if (!parent) continue;
        let group = byParent.get(parent);
        if (!group) byParent.set(parent, group = []);
        group.push(control);
      }

      const boxRectsOf = ({el, style, rect}) => {
        if (style.display !== 'inline') return [rect];
        const lineRects = Array.from(el.getClientRects()).filter(r => r.width > 0 && r.height > 0);
        if (lineRects.length <= 1) return [rect];
        const inlineOnly = ![...el.children].some(child => !styleOf(child).display.startsWith('inline'));
        return inlineOnly ? lineRects : [rect];
      };

      for (const group of byParent.values()) {
        if (group.length < 2) continue;
        const boxes = group.map(boxRectsOf);
        for (let i = 0; i < group.length; i++) {
          for (let j = i + 1; j < group.length; j++) {
            let best = null;
            for (const a of boxes[i]) {
              for (const b of boxes[j]) {
                const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                if (ox > maxOverlapPx && oy > maxOverlapPx) {
                  const px = Math.min(ox, oy);
                  if (!best || px >= best.px) best = {ox, oy, px};
                }
              }
            }
            if (best) {
              violations.push({
                kind: 'sibling-overlap',
                target: describeEl(group[i].el),
                other: describeEl(group[j].el),
                label: group[i].label,
                otherLabel: group[j].label,
                overlapX: round1(best.ox),
                overlapY: round1(best.oy),
                px: round1(best.px),
              });
            }
          }
        }
      }

      return {...context, checked: controls.length, violations};
    }

    const {root, selector, maxDeltaPx} = options;
    const coversControl = (rect, controlRect) =>
      rect.width >= controlRect.width - 2 &&
      rect.height >= controlRect.height - 2 &&
      rect.left <= controlRect.left + 2 &&
      rect.right >= controlRect.right - 2 &&
      rect.top <= controlRect.top + 2 &&
      rect.bottom >= controlRect.bottom - 2;

    const isDecorativeBackdrop = (graphic, graphicRect, control, controlRect) => {
      if (graphic.getAttribute('aria-hidden') === 'true' && coversControl(graphicRect, controlRect)) return true;
      for (let cur = graphic.parentElement; cur && cur !== control; cur = cur.parentElement) {
        if (cur.getAttribute('aria-hidden') === 'true' && coversControl(rectOf(cur), controlRect)) {
          return true;
        }
      }
      return false;
    };

    const collectVisibleTextData = row => {
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      const textRange = document.createRange();
      const rects = [];
      const texts = [];
      let maxFontSize = 0;

      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const raw = node.textContent || '';
        const trimmed = raw.trim();
        if (!trimmed) continue;

        const host = node.parentElement || row;
        if (isElementHidden(host) || parseFloat(styleOf(host).fontSize) === 0) continue;
        let skip = false;
        for (let cur = host; cur && cur !== row; cur = cur.parentElement) {
          const {position} = styleOf(cur);
          if (/^(?:svg|style|script|noscript|template)$/.test(cur.localName) || position === 'absolute' || position === 'fixed') {
            skip = true;
            break;
          }
        }
        if (skip) continue;

        const startOffset = raw.length - raw.trimStart().length;
        const endOffset = raw.trimEnd().length;
        if (endOffset <= startOffset) continue;
        textRange.setStart(node, startOffset);
        textRange.setEnd(node, endOffset);
        const nodeRects = Array.from(textRange.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0);
        if (!nodeRects.length) continue;

        rects.push(...nodeRects);
        texts.push(trimmed);
        const fontSize = parseFloat(styleOf(host).fontSize);
        if (Number.isFinite(fontSize) && fontSize > maxFontSize) maxFontSize = fontSize;
      }

      if (!rects.length) return null;
      const textTop = Math.min(...rects.map(rect => rect.top));
      const textBottom = Math.max(...rects.map(rect => rect.bottom));
      const fallbackFontSize = parseFloat(styleOf(row).fontSize) || 16;
      return {
        textTop,
        textBottom,
        textHeight: textBottom - textTop,
        textCenterY: (textTop + textBottom) / 2,
        fontSize: maxFontSize || fallbackFontSize,
        label: texts.join(' ').replace(/\s+/g, ' ').trim(),
      };
    };

    const findInlineRow = (graphic, control) => {
      for (let cur = graphic.parentElement; cur; cur = cur.parentElement) {
        if (!control.contains(cur)) return null;
        const textData = collectVisibleTextData(cur);
        if (textData) return {row: cur, textData};
        if (cur === control) return null;
        const style = styleOf(cur);
        if (style.position === 'absolute' || style.position === 'fixed') return null;
      }
      return null;
    };

    const diagnoseViolation = ({graphic, gStyle, rowStyle, wrapper, wrapperOverflow, wrapperAsymmetric}) => {
      const tag = graphic.localName;
      const marginTop = parseFloat(gStyle.marginTop) || 0;
      const marginBottom = parseFloat(gStyle.marginBottom) || 0;
      const hasVerticalMargin = Math.abs(marginTop - marginBottom) > 0.5 || marginTop > 1 || marginBottom > 1;

      if (wrapper && (wrapperOverflow || wrapperAsymmetric || hasVerticalMargin)) {
        if (hasVerticalMargin || wrapperAsymmetric) {
          return `descendant <${tag}> has asymmetric/block margin inside wrapper`;
        }
        return `descendant <${tag}> overflows wrapper vertically`;
      }
      if (rowStyle.display === 'flex' || rowStyle.display === 'inline-flex') {
        if (rowStyle.alignItems !== 'center') {
          return `flex row missing align-items: center (computed align-items: ${rowStyle.alignItems})`;
        }
        if (gStyle.alignSelf !== 'auto' && gStyle.alignSelf !== 'center') {
          return `graphic overrides flex alignment with align-self: ${gStyle.alignSelf}`;
        }
        if (hasVerticalMargin) {
          return `graphic has unbalanced vertical margin (top=${round1(marginTop)}px, bottom=${round1(marginBottom)}px)`;
        }
        return 'flex row vertical alignment offset exceeds threshold';
      }
      if (rowStyle.display === 'grid' || rowStyle.display === 'inline-grid') {
        if (rowStyle.alignItems !== 'center') {
          return `grid row missing align-items: center (computed align-items: ${rowStyle.alignItems})`;
        }
        return 'grid row vertical alignment offset exceeds threshold';
      }
      if ((gStyle.display === 'inline' || gStyle.display === 'inline-block') && gStyle.verticalAlign === 'baseline') {
        return 'inline graphic sitting on text baseline (use flex align-items: center or vertical-align: middle)';
      }
      return `inline graphic misaligned with text (vertical-align: ${gStyle.verticalAlign})`;
    };

    let checked = 0;
    const violations = [];
    const checkedGraphics = new Set();

    for (const control of collectTargets(root, selector)) {
      if (isElementHidden(control)) continue;
      const controlRect = rectOf(control);
      if (controlRect.width <= 0 || controlRect.height <= 0) continue;

      for (const graphic of control.querySelectorAll('svg, img')) {
        if (checkedGraphics.has(graphic)) continue;
        checkedGraphics.add(graphic);

        if (graphic.parentElement?.closest('svg')) continue;
        if (isElementHidden(graphic)) continue;

        const gStyle = styleOf(graphic);
        if (gStyle.position === 'absolute' || gStyle.position === 'fixed') continue;

        const graphicRect = rectOf(graphic);
        if (graphicRect.width <= 0 || graphicRect.height <= 0) continue;
        if (isDecorativeBackdrop(graphic, graphicRect, control, controlRect)) continue;

        const found = findInlineRow(graphic, control);
        if (!found) continue;
        const {row, textData} = found;

        const rowStyle = styleOf(row);
        if (rowStyle.flexDirection === 'column' || rowStyle.flexDirection === 'column-reverse') continue;

        const {textTop, textBottom, textHeight, textCenterY, fontSize, label} = textData;
        if (textHeight > fontSize * 1.9) continue;
        if (graphicRect.bottom <= textTop + 2 || textBottom <= graphicRect.top + 2) continue;

        checked++;

        const graphicCenterY = (graphicRect.top + graphicRect.bottom) / 2;
        const deltaY = graphicCenterY - textCenterY;

        const parent = graphic.parentElement;
        let wrapper = null;
        let wrapperOverflow = false;
        let wrapperAsymmetric = false;
        if (parent && parent !== row) {
          const parentStyle = styleOf(parent);
          if (parentStyle.display !== 'inline' && parentStyle.display !== 'contents') {
            wrapper = parent;
            const wrapperRect = rectOf(parent);
            const marginTop = parseFloat(gStyle.marginTop) || 0;
            const marginBottom = parseFloat(gStyle.marginBottom) || 0;
            const nonCollapsing =
              parentStyle.display === 'flex' ||
              parentStyle.display === 'inline-flex' ||
              parentStyle.display === 'grid' ||
              parentStyle.display === 'inline-grid' ||
              parentStyle.display === 'inline-block';
            const marginOverflow =
              nonCollapsing &&
              (marginTop > 0 || marginBottom > 0) &&
              (graphicRect.top - marginTop < wrapperRect.top - 1.5 ||
                graphicRect.bottom + marginBottom > wrapperRect.bottom + 1.5);
            wrapperOverflow =
              graphicRect.top < wrapperRect.top - 1.5 ||
              graphicRect.bottom > wrapperRect.bottom + 1.5 ||
              marginOverflow;
            const topGap = graphicRect.top - wrapperRect.top;
            const bottomGap = wrapperRect.bottom - graphicRect.bottom;
            wrapperAsymmetric = Math.abs(topGap - bottomGap) > 1.5;
          }
        }

        if (Math.abs(deltaY) > maxDeltaPx || wrapperOverflow) {
          const diagnosis = diagnoseViolation({
            graphic,
            gStyle,
            rowStyle,
            wrapper,
            wrapperOverflow,
            wrapperAsymmetric,
          });
          const displayLabel = (label || control.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 50);
          const targetParts = [describeEl(control)];
          if (wrapper) targetParts.push(describeEl(wrapper));
          targetParts.push(describeEl(graphic));

          violations.push({
            label: displayLabel,
            target: targetParts.join(' > '),
            graphicCenterY: round1(graphicCenterY),
            textCenterY: round1(textCenterY),
            deltaY: round1(deltaY),
            wrapperOverflow,
            diagnosis,
          });
        }
      }
    }

    return {checked, violations};
  }, {mode, options});
}

/**
 * Verify that inline graphics (`svg`, `img`) inside interactive controls align vertically
 * with their adjacent single-line label text and do not overflow icon wrappers.
 */
export async function assertInlineAlignment(page, options = {}, check = assert) {
  const {
    root = 'body',
    selector = ALIGN_SELECTOR,
    maxDeltaPx = 1.5,
    ignoreSelector = null,
  } = options ?? {};

  const result = await evaluateLayout(page, 'inlineAlignment', {root, selector, maxDeltaPx, ignoreSelector});

  const formatViolation = v =>
    `${v.target} "${v.label}" deltaY=${v.deltaY > 0 ? `+${v.deltaY}` : v.deltaY}px (graphicCenterY=${v.graphicCenterY}, textCenterY=${v.textCenterY}, ${v.diagnosis})`;

  const message = result.violations.length
    ? `Inline icon alignment failed (${result.violations.length}/${result.checked}): ` +
      result.violations.slice(0, 5).map(formatViolation).join(' | ') +
      (result.violations.length > 5 ? ` (+${result.violations.length - 5} more)` : '')
    : '';

  check.equal(result.violations.length, 0, message);
  return result;
}

/**
 * Verify that rendered text inside controls, headings, and labels fits without
 * clipping, unexpected ellipsis truncation, extrusion, or crowded box edges.
 */
export async function assertTextFit(page, options = {}, check = assert) {
  const {
    root = 'body', selector = DEFAULT_TEXT_FIT_SELECTOR, extraSelector = '', ignoreSelector = '',
    allowEllipsisSelector = '', minEdgePx = 2, maxOverflowPx = 1, checkVertical = true,
    checkEllipsis = true, locale = '',
  } = options ?? {};
  const result = await evaluateLayout(page, 'textFit', {
    root, selector: [selector, extraSelector].filter(Boolean).join(', '), ignoreSelector, allowEllipsisSelector,
    minEdgePx, maxOverflowPx, checkVertical, checkEllipsis, locale, interactiveSelector: INTERACTIVE_TEXT_FIT_SELECTOR,
  });
  const details = result.violations.map(({kind, target, label, px}) => `${kind} ${target} "${label}" (${px}px)`);
  check.equal(details.length, 0, `Text fit failed [${result.locale || 'default'} ${result.viewport}] ${details.join(' | ')}`);
  return result;
}

/**
 * Verify that visible non-positioned interactive controls stay within enclosing containers
 * and do not overlap sibling interactive controls.
 */
export async function assertControlFit(page, options = {}, check = assert) {
  const {
    root = 'body', selector = CONTROL_FIT_SELECTOR, extraSelector = '', ignoreSelector = '',
    maxOverflowPx = 1, maxOverlapPx = 1, locale = '',
  } = options ?? {};
  const result = await evaluateLayout(page, 'controlFit', {
    root, selector: [selector, extraSelector].filter(Boolean).join(', '), ignoreSelector,
    maxOverflowPx, maxOverlapPx, locale,
  });
  const details = result.violations.map(v => v.kind === 'sibling-overlap'
    ? `${v.kind} ${v.target} "${v.label}" overlaps ${v.other} "${v.otherLabel}" (${v.overlapX}x${v.overlapY}px)`
    : `${v.kind} ${v.target} "${v.label}" inside ${v.container} (${v.px}px)`);
  const summary = details.slice(0, 5).join(' | ') + (details.length > 5 ? ` (+${details.length - 5} more)` : '');
  check.equal(
    result.violations.length,
    0,
    `Control fit failed [${result.locale || 'default'} ${result.viewport}] ${summary}`,
  );
  return result;
}

export async function assertLocaleFit(page, options = {}, check = assert) {
  const {
    locales = [], switchLocale, viewports = null, checkOverflow = true,
    checkInlineAlignment = false, checkControlFit = false, ...fitOptions
  } = options;
  assert.ok(Array.isArray(locales) && locales.length, 'Provide at least one locale');
  assert.equal(typeof switchLocale, 'function', 'Provide a switchLocale function');
  const originalViewport = page.viewportSize();
  assert.ok(!viewports?.length || originalViewport, 'Set a Playwright viewport before testing multiple sizes');
  const results = [];
  const failures = [];
  const sizes = viewports?.length ? viewports : [null];
  try {
    for (const locale of locales) {
      for (const viewport of sizes) {
        if (viewport) await page.setViewportSize(viewport);
        const size = page.viewportSize();
        const activeViewport = size ? `${size.width}x${size.height}` : await page.evaluate(() => `${innerWidth}x${innerHeight}`);
        try {
          await switchLocale(locale, page);
        } catch (err) {
          const earlier = failures.length ? ` | Earlier fit failures ${failures.join(' | ')}` : '';
          throw new Error(`Locale switch failed [${locale} ${activeViewport}] ${err?.message ?? err}${earlier}`, {cause: err});
        }
        const messages = [];
        const collect = {equal(actual, expected, message) {
          if (actual !== expected) messages.push(message);
        }};
        const textFit = await assertTextFit(page, {...fitOptions, locale}, collect);
        const overflowing = checkOverflow ? await overflow(page) : [];
        if (overflowing.length) messages.push(`Viewport overflow: ${overflowing.join(', ')}`);
        const inlineAlignment = checkInlineAlignment ? await assertInlineAlignment(page, {
          root: fitOptions.root, selector: fitOptions.selector, ignoreSelector: fitOptions.ignoreSelector,
        }, collect) : null;
        const controlFit = checkControlFit ? await assertControlFit(page, {
          root: fitOptions.root,
          ignoreSelector: fitOptions.ignoreSelector,
          ...(fitOptions.maxOverflowPx !== undefined && {maxOverflowPx: fitOptions.maxOverflowPx}),
          ...(fitOptions.maxOverlapPx !== undefined && {maxOverlapPx: fitOptions.maxOverlapPx}),
          locale,
        }, collect) : null;
        results.push({locale, viewport: textFit.viewport, overflow: overflowing, textFit, inlineAlignment, controlFit});
        if (messages.length) failures.push(`[${locale} ${textFit.viewport}] ${messages.join(' | ')}`);
      }
    }
  } finally {
    const currentViewport = page.viewportSize();
    if (originalViewport && (originalViewport.width !== currentViewport?.width || originalViewport.height !== currentViewport?.height)) {
      await page.setViewportSize(originalViewport);
    }
  }
  check.equal(failures.length, 0, `Locale fit failed ${failures.join(' | ')}`);
  return {locales: results};
}
