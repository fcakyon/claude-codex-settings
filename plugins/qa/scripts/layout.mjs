import assert from 'node:assert/strict';

const DEFAULT_SELECTOR = 'button, a, [role="button"], [role="tab"], [role="menuitem"]';

/**
 * Verify that inline graphics (`svg`, `img`) inside interactive controls align vertically
 * with their adjacent single-line label text and do not overflow icon wrappers.
 */
export async function assertInlineAlignment(page, options = {}, check = assert) {
  const {
    root = 'body',
    selector = DEFAULT_SELECTOR,
    maxDeltaPx = 1.5,
    ignoreSelector = null,
  } = options ?? {};

  const result = await page.evaluate(({root, selector, maxDeltaPx, ignoreSelector}) => {
    const round1 = value => Math.round(value * 10) / 10;

    const describeEl = el => {
      const tag = el.tagName.toLowerCase();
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

    const isElementHidden = el => {
      for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) {
        const style = getComputedStyle(cur);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return true;
        if (parseFloat(style.opacity) === 0) return true;
        if (style.display !== 'contents' && isVisuallyHidden(style, cur.getBoundingClientRect())) return true;
      }
      const rect = el.getBoundingClientRect();
      return rect.width <= 0 || rect.height <= 0;
    };

    const matchesIgnored = el => Boolean(ignoreSelector && (el.matches(ignoreSelector) || el.closest(ignoreSelector)));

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
      const range = document.createRange();
      const rects = [];
      const texts = [];
      let maxFontSize = 0;

      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const raw = node.textContent || '';
        const trimmed = raw.trim();
        if (!trimmed) continue;

        let skip = false;
        for (let cur = node.parentElement; cur && cur !== row; cur = cur.parentElement) {
          const tag = cur.tagName.toLowerCase();
          if (tag === 'svg' || tag === 'style' || tag === 'script' || tag === 'noscript' || tag === 'template') {
            skip = true;
            break;
          }
          if (ignoreSelector && cur.matches(ignoreSelector)) {
            skip = true;
            break;
          }
          const style = getComputedStyle(cur);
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
        range.setStart(node, startOffset);
        range.setEnd(node, endOffset);
        const nodeRects = Array.from(range.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0);
        if (!nodeRects.length) continue;

        rects.push(...nodeRects);
        texts.push(trimmed);
        const fontSize = parseFloat(getComputedStyle(host).fontSize);
        if (Number.isFinite(fontSize) && fontSize > maxFontSize) maxFontSize = fontSize;
      }

      if (!rects.length) return null;
      const textTop = Math.min(...rects.map(rect => rect.top));
      const textBottom = Math.max(...rects.map(rect => rect.bottom));
      const fallbackFontSize = parseFloat(getComputedStyle(row).fontSize) || 16;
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
        const style = getComputedStyle(cur);
        if (style.position === 'absolute' || style.position === 'fixed') return null;
      }
      return null;
    };

    const diagnoseViolation = ({graphic, gStyle, rowStyle, wrapper, wrapperOverflow, wrapperAsymmetric}) => {
      const tag = graphic.tagName.toLowerCase();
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

    const rootNodes = [...document.querySelectorAll(root)];
    const controls = [];
    const seenControls = new Set();
    for (const rootEl of rootNodes) {
      if (rootEl.matches(selector) && !seenControls.has(rootEl)) {
        seenControls.add(rootEl);
        controls.push(rootEl);
      }
      for (const match of rootEl.querySelectorAll(selector)) {
        if (!seenControls.has(match)) {
          seenControls.add(match);
          controls.push(match);
        }
      }
    }

    let checked = 0;
    const violations = [];
    const checkedGraphics = new Set();

    for (const control of controls) {
      if (matchesIgnored(control) || isElementHidden(control)) continue;
      const controlRect = control.getBoundingClientRect();

      for (const graphic of control.querySelectorAll('svg, img')) {
        if (checkedGraphics.has(graphic)) continue;
        checkedGraphics.add(graphic);

        if (graphic.parentElement?.closest('svg')) continue;
        if (matchesIgnored(graphic) || isElementHidden(graphic)) continue;

        const gStyle = getComputedStyle(graphic);
        if (gStyle.position === 'absolute' || gStyle.position === 'fixed') continue;

        const graphicRect = graphic.getBoundingClientRect();
        if (graphicRect.width <= 0 || graphicRect.height <= 0) continue;
        if (isDecorativeBackdrop(graphic, graphicRect, control, controlRect)) continue;

        const found = findInlineRow(graphic, control);
        if (!found) continue;
        const {row, textData} = found;
        if (matchesIgnored(row)) continue;

        const rowStyle = getComputedStyle(row);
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
          const parentStyle = getComputedStyle(parent);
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
  }, {root, selector, maxDeltaPx, ignoreSelector});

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
