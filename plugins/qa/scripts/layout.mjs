import assert from 'node:assert/strict';

const ALIGN_SELECTOR = 'button, a, [role="button"], [role="tab"], [role="menuitem"]';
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
    const matchesIgnored = el => Boolean(ignoreSelector && (el.matches(ignoreSelector) || el.closest(ignoreSelector)));
    const hiddenCache = new WeakMap();
    const respectAriaAndSr = mode === 'textFit';

    const isSelfHidden = (el, style = styleOf(el)) => {
      if (el.hasAttribute('hidden')) return true;
      if (respectAriaAndSr && (el.matches('[aria-hidden="true"], .sr-only') || (ignoreSelector && el.matches(ignoreSelector)))) {
        return true;
      }
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return true;
      if (parseFloat(style.opacity) === 0) return true;
      return style.display !== 'contents' && isVisuallyHidden(style, el.getBoundingClientRect());
    };

    const isElementHidden = el => {
      if (!el || el.nodeType !== 1) return false;
      if (hiddenCache.has(el)) return hiddenCache.get(el);
      const hidden = isSelfHidden(el) || isElementHidden(el.parentElement);
      hiddenCache.set(el, hidden);
      return hidden;
    };

    const collectTargets = (rootSelector, selector) => {
      const targets = new Set();
      for (const scope of document.querySelectorAll(rootSelector)) {
        if (scope.matches(selector)) targets.add(scope);
        for (const match of scope.querySelectorAll(selector)) targets.add(match);
      }
      return targets;
    };

    if (mode === 'textFit') {
      await document.fonts?.ready;
      const {
        root, selector, allowEllipsisSelector, minEdgePx, maxOverflowPx, checkVertical,
        checkEllipsis, locale, interactiveSelector,
      } = options;
      const clips = value => value === 'hidden' || value === 'clip';
      const scrolls = value => value === 'auto' || value === 'scroll';
      const transparent = color => color === 'transparent' || /^rgba\(.*?, 0\)$/.test(color);
      const visibleShadow = shadow => shadow !== 'none' &&
        shadow.replace(/(?:rgba?|color)\([^)]*\)/g, color => transparent(color) ? '' : color)
          .split(/,(?![^()]*\))/).some(part => /(?:rgba?|color)\(/.test(part));

      const range = document.createRange();
      const targets = collectTargets(root, selector);
      const violations = [];
      let checked = 0;

      for (const target of targets) {
        if (matchesIgnored(target) || isElementHidden(target)) continue;
        const box = target.getBoundingClientRect();
        if (box.width <= 0 || box.height <= 0) continue;
        checked++;
        const interactive = target.matches(interactiveSelector);
        const label = [];
        const report = (kind, element, px) => {
          violations.push({
            kind,
            target: describeEl(element),
            label: label.join(' ').replace(/\s+/g, ' ').slice(0, 100),
            px: round1(px),
          });
        };
        const visit = (element, style = styleOf(element)) => {
          const elementBox = element.getBoundingClientRect();
          const textRects = [];
          for (const child of element.childNodes) {
            if (child.nodeType === Node.TEXT_NODE && child.textContent.trim()) {
              const text = child.textContent;
              range.setStart(child, text.search(/\S/));
              range.setEnd(child, text.trimEnd().length);
              const rects = [...range.getClientRects()].filter(rect => rect.width && rect.height);
              if (rects.length) label.push(text.trim());
              textRects.push(...rects);
            } else if (child.nodeType === Node.ELEMENT_NODE && child.namespaceURI === 'http://www.w3.org/1999/xhtml' && !targets.has(child)) {
              const childStyle = styleOf(child);
              if (childStyle.position === 'absolute' || childStyle.position === 'fixed') continue;
              if (isSelfHidden(child, childStyle)) continue;
              hiddenCache.set(child, false);
              textRects.push(...visit(child, childStyle));
            }
          }
          if (!textRects.length || !elementBox.width || !elementBox.height) return textRects;

          const left = elementBox.left + parseFloat(style.borderLeftWidth);
          const right = elementBox.right - parseFloat(style.borderRightWidth);
          const top = elementBox.top + parseFloat(style.borderTopWidth);
          const bottom = elementBox.bottom - parseFloat(style.borderBottomWidth);
          const leftGap = Math.min(...textRects.map(rect => rect.left - left));
          const rightGap = Math.min(...textRects.map(rect => right - rect.right));
          const topGap = Math.min(...textRects.map(rect => rect.top - top));
          const bottomGap = Math.min(...textRects.map(rect => bottom - rect.bottom));
          const scrollX = element.scrollWidth - element.clientWidth;
          const scrollY = element.scrollHeight - element.clientHeight;
          const ellipsis = style.textOverflow === 'ellipsis';
          const allowedEllipsis = ellipsis && (!checkEllipsis || (allowEllipsisSelector && element.closest(allowEllipsisSelector)));
          const multilineClamp = Number(style.webkitLineClamp) > 1 && !(interactive && /^(?:nowrap|pre)$/.test(styleOf(target).whiteSpace));
          const scrollableX = scrolls(style.overflowX);
          const scrollableY = scrolls(style.overflowY);
          if (element.clientWidth && scrollX > maxOverflowPx && !scrollableX && !allowedEllipsis &&
            (leftGap + maxOverflowPx < parseFloat(style.paddingLeft) || rightGap + maxOverflowPx < parseFloat(style.paddingRight))) {
            report(ellipsis ? 'truncated-ellipsis' : 'clipped-x', element, scrollX);
          }
          if (checkVertical && element.clientHeight && scrollY > maxOverflowPx && clips(style.overflowY) && !multilineClamp &&
            (topGap + maxOverflowPx < parseFloat(style.paddingTop) || bottomGap + maxOverflowPx < parseFloat(style.paddingBottom))) {
            report('clipped-y', element, scrollY);
          }
          if (allowedEllipsis && scrollX > maxOverflowPx) return [];
          const extrudedX = -Math.min(leftGap, rightGap);
          const extrudedY = -Math.min(topGap, bottomGap);
          if (element === target) {
            if (extrudedX > maxOverflowPx && !scrollableX && !clips(style.overflowX)) report('extruded-x', element, extrudedX);
            if (checkVertical && extrudedY > maxOverflowPx && !scrollableY && !clips(style.overflowY)) report('extruded-y', element, extrudedY);
            const parentBackground = element.parentElement && styleOf(element.parentElement).backgroundColor;
            const boxed = (!transparent(style.backgroundColor) && style.backgroundColor !== parentBackground) ||
              (parseFloat(style.borderLeftWidth) >= 1 && !transparent(style.borderLeftColor)) ||
              (parseFloat(style.borderRightWidth) >= 1 && !transparent(style.borderRightColor)) ||
              visibleShadow(style.boxShadow);
            if (interactive && boxed && !scrollableX && !allowedEllipsis && extrudedX <= maxOverflowPx && Math.min(leftGap, rightGap) < minEdgePx) {
              report('crowded-edge', element, minEdgePx - Math.min(leftGap, rightGap));
            }
          }
          const clipX = clips(style.overflowX) || scrollableX;
          const clipY = clips(style.overflowY) || scrollableY;
          if (!clipX && !clipY) return textRects;
          return textRects.map(rect => ({
            left: clipX ? Math.max(left, rect.left) : rect.left,
            right: clipX ? Math.min(right, rect.right) : rect.right,
            top: clipY ? Math.max(top, rect.top) : rect.top,
            bottom: clipY ? Math.min(bottom, rect.bottom) : rect.bottom,
          })).filter(rect => rect.left < rect.right && rect.top < rect.bottom);
        };
        visit(target);
      }
      return {locale: locale || document.documentElement.lang || '', viewport: `${innerWidth}x${innerHeight}`, checked, violations};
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
        if (cur.getAttribute('aria-hidden') === 'true' && coversControl(cur.getBoundingClientRect(), controlRect)) {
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

        let skip = false;
        for (let cur = node.parentElement; cur && cur !== row; cur = cur.parentElement) {
          const tag = cur.localName;
          if (tag === 'svg' || tag === 'style' || tag === 'script' || tag === 'noscript' || tag === 'template') {
            skip = true;
            break;
          }
          if (ignoreSelector && cur.matches(ignoreSelector)) {
            skip = true;
            break;
          }
          const style = styleOf(cur);
          if (
            style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.visibility === 'collapse' ||
            parseFloat(style.opacity) === 0 ||
            parseFloat(style.fontSize) === 0 ||
            style.position === 'absolute' ||
            style.position === 'fixed' ||
            (style.display !== 'contents' && isVisuallyHidden(style, cur.getBoundingClientRect()))
          ) {
            skip = true;
            break;
          }
        }
        if (skip) continue;

        const host = node.parentElement || row;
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
      if (matchesIgnored(control) || isElementHidden(control)) continue;
      const controlRect = control.getBoundingClientRect();
      if (controlRect.width <= 0 || controlRect.height <= 0) continue;

      for (const graphic of control.querySelectorAll('svg, img')) {
        if (checkedGraphics.has(graphic)) continue;
        checkedGraphics.add(graphic);

        if (graphic.parentElement?.closest('svg')) continue;
        if (matchesIgnored(graphic) || isElementHidden(graphic)) continue;

        const gStyle = styleOf(graphic);
        if (gStyle.position === 'absolute' || gStyle.position === 'fixed') continue;

        const graphicRect = graphic.getBoundingClientRect();
        if (graphicRect.width <= 0 || graphicRect.height <= 0) continue;
        if (isDecorativeBackdrop(graphic, graphicRect, control, controlRect)) continue;

        const found = findInlineRow(graphic, control);
        if (!found) continue;
        const {row, textData} = found;
        if (matchesIgnored(row)) continue;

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
            const wrapperRect = parent.getBoundingClientRect();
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

export async function assertLocaleFit(page, options = {}, check = assert) {
  const {locales = [], switchLocale, viewports = null, checkOverflow = true, checkInlineAlignment = false, ...fitOptions} = options;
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
        await switchLocale(locale, page);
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
        results.push({locale, viewport: textFit.viewport, overflow: overflowing, textFit, inlineAlignment});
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
