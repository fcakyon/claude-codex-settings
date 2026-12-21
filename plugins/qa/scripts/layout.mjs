import assert from 'node:assert/strict';

const ALIGN_SELECTOR = 'button, a, [role="button"], [role="combobox"], [role="tab"], [role="menuitem"], summary';
const CONTROL_FIT_SELECTOR = 'button, a, [role="button"], [role="tab"], input:not([type="hidden"]), select, textarea';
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
  return page.evaluate(async ({mode, options, alignSelector}) => {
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

    const innerBoxCache = new WeakMap();
    const innerBoxOf = el => {
      if (!innerBoxCache.has(el)) {
        const box = rectOf(el);
        const st = styleOf(el);
        innerBoxCache.set(el, {
          left: box.left + (parseFloat(st.borderLeftWidth) || 0),
          right: box.right - (parseFloat(st.borderRightWidth) || 0),
          top: box.top + (parseFloat(st.borderTopWidth) || 0),
          bottom: box.bottom - (parseFloat(st.borderBottomWidth) || 0),
        });
      }
      return innerBoxCache.get(el);
    };
    const intersectRect = (a, b) => {
      const left = Math.max(a.left, b.left);
      const right = Math.min(a.right, b.right);
      const top = Math.max(a.top, b.top);
      const bottom = Math.min(a.bottom, b.bottom);
      return right > left && bottom > top ? {left, right, top, bottom} : null;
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

    const collectTargets = (rootSelector, selector, also) => {
      const targets = new Set();
      for (const scope of document.querySelectorAll(rootSelector)) {
        if (scope.matches(selector) || also?.(scope)) targets.add(scope);
        for (const el of scope.querySelectorAll(also ? '*' : selector)) {
          if (!also || el.matches(selector) || also(el)) targets.add(el);
        }
      }
      return targets;
    };

    const clips = value => value === 'hidden' || value === 'clip';
    const scrolls = value => value === 'auto' || value === 'scroll';
    const transparent = color =>
      !color ||
      color === 'transparent' ||
      /^rgba\(.*?,\s*0(?:\.0+)?\)$/.test(color) ||
      /\/\s*0(?:\.0+)?\s*\)$/.test(color);
    const visibleShadow = shadow => shadow !== 'none' &&
      shadow.replace(/(?:rgba?|color)\([^)]*\)/g, color => transparent(color) ? '' : color)
        .split(/,(?![^()]*\))/).some(part => /(?:rgba?|color)\(/.test(part));
    const isOutOfFlow = style => style.position === 'absolute' || style.position === 'fixed';
    const hasHorizontalBorder = style =>
      (parseFloat(style.borderLeftWidth) >= 1 && !transparent(style.borderLeftColor)) ||
      (parseFloat(style.borderRightWidth) >= 1 && !transparent(style.borderRightColor));
    const hasVerticalBorder = style =>
      parseFloat(style.borderTopWidth) >= 1 &&
      !transparent(style.borderTopColor) &&
      parseFloat(style.borderBottomWidth) >= 1 &&
      !transparent(style.borderBottomColor);
    const hasVisibleBorder = style =>
      hasHorizontalBorder(style) ||
      (parseFloat(style.borderTopWidth) >= 1 && !transparent(style.borderTopColor)) ||
      (parseFloat(style.borderBottomWidth) >= 1 && !transparent(style.borderBottomColor));
    const hasDistinctBackground = (el, style) =>
      !transparent(style.backgroundColor) &&
      style.backgroundColor !== (el.parentElement ? styleOf(el.parentElement).backgroundColor : '');
    const formatLabel = (raw, control) => (raw || control.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 50);

    const context = {locale: options.locale || document.documentElement.lang || '', viewport: `${innerWidth}x${innerHeight}`};
    const waitForFonts = async () => {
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
    await waitForFonts();

    if (mode === 'textFit') {
      const {
        root, selector, allowEllipsisSelector, minEdgePx, maxOverflowPx, checkVertical,
        checkEllipsis, interactiveSelector,
      } = options;

      const range = document.createRange();
      // A badge can spill past its own edge while its label still fits inside the surrounding control.
      const boxedLabel = el => {
        if (!el.firstChild || !(el instanceof HTMLElement) || !el.matches('body *')) return false;
        const style = styleOf(el);
        return hasVisibleBorder(style) || hasDistinctBackground(el, style);
      };
      const targets = collectTargets(root, selector, options.boxedLabels ? boxedLabel : undefined);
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
            const positioned = isOutOfFlow(childStyle);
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

        const {left, right, top, bottom} = innerBoxOf(element);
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
          const boxed = hasDistinctBackground(element, style) ||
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
      const {root, selector, maxOverflowPx, maxOverlapPx, checkHitTarget = false} = options;

      const CONTAIN_TRAP_RE = /\b(?:layout|paint|strict|content)\b/i;
      const rootScopes = new Set(document.querySelectorAll(root));
      const scopeCache = new WeakMap();
      const flatParentOf = node => {
        if (node.assignedSlot) return node.assignedSlot;
        const parent = node.parentNode;
        if (!parent) return null;
        if (parent.nodeType === 11) return parent.host || null;
        return parent.nodeType === 1 ? parent : null;
      };
      const inRootScope = el => {
        if (!el) return false;
        if (!scopeCache.has(el)) scopeCache.set(el, rootScopes.has(el) || inRootScope(flatParentOf(el)));
        return scopeCache.get(el);
      };
      const textByIds = (el, attr) => {
        const ids = (el.getAttribute(attr) || '').trim();
        return ids ? ids.split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ') : '';
      };
      const controlLabel = el => {
        let raw = el.getAttribute('aria-label') || textByIds(el, 'aria-labelledby');
        if (!raw && (el.localName === 'input' || el.localName === 'select' || el.localName === 'textarea')) {
          const labelsText = el.labels ? [...el.labels].map(label => label.textContent || '').join(' ') : '';
          raw = labelsText || el.getAttribute('placeholder') || el.getAttribute('name') || el.getAttribute('type') || el.localName;
        }
        if (!raw) raw = el.innerText || el.textContent || el.getAttribute('title') || '';
        return raw.replace(/\s+/g, ' ').trim().slice(0, 80);
      };

      const EMPTY_CLIP = {left: 0, right: 0, top: 0, bottom: 0};
      const fixedAncCache = new WeakMap();
      const PAINT_CONTAIN_RE = /\b(?:paint|strict|content)\b/i;
      const isTopLayer = el => {
        try {
          return Boolean(el.matches?.(':modal'));
        } catch {
          return false;
        }
      };
      const boxEffectsCache = new WeakMap();
      const boxEffectsOf = el => {
        if (!boxEffectsCache.has(el)) {
          const st = styleOf(el);
          const hasBox = st.display !== 'contents' && st.display !== 'inline';
          const trapsFixed = hasBox && CONTAIN_TRAP_RE.test(st.contain);
          const clipsPaint = hasBox && PAINT_CONTAIN_RE.test(st.contain);
          const isFixedCB = hasBox && (
            trapsFixed || st.transform !== 'none' ||
            (st.translate && st.translate !== 'none') ||
            (st.rotate && st.rotate !== 'none') ||
            (st.scale && st.scale !== 'none') ||
            st.perspective !== 'none' || st.filter !== 'none' ||
            Boolean(st.backdropFilter && st.backdropFilter !== 'none')
          );
          boxEffectsCache.set(el, {st, hasBox, trapsFixed, clipsPaint, isFixedCB});
        }
        return boxEffectsCache.get(el);
      };
      const fixedCBCache = new WeakMap();
      const absCBCache = new WeakMap();
      const nearestCBFromAnc = (anc, forFixed) => {
        if (!anc) return null;
        const cache = forFixed ? fixedCBCache : absCBCache;
        if (cache.has(anc)) return cache.get(anc);
        const fx = boxEffectsOf(anc);
        const modal = isTopLayer(anc);
        const matches = forFixed
          ? fx.isFixedCB
          : modal || (fx.st.display !== 'contents' && (fx.st.position !== 'static' || fx.isFixedCB));
        const res = matches ? anc : (modal ? null : nearestCBFromAnc(flatParentOf(anc), forFixed));
        cache.set(anc, res);
        return res;
      };
      const containingParentOf = el => {
        if (isTopLayer(el)) return null;
        const pos = styleOf(el).position;
        if (pos !== 'fixed' && pos !== 'absolute') return flatParentOf(el);
        const cb = nearestCBFromAnc(flatParentOf(el), pos === 'fixed');
        return pos === 'absolute' ? (cb || document.documentElement) : cb;
      };
      const fixedAncOf = el => {
        const parent = flatParentOf(el);
        if (!parent || isTopLayer(parent)) return null;
        if (!fixedAncCache.has(parent)) {
          fixedAncCache.set(parent, styleOf(parent).position === 'fixed' ? parent : fixedAncOf(parent));
        }
        return fixedAncCache.get(parent);
      };
      const containAncCache = new WeakMap();
      const containAncOf = el => {
        const parent = flatParentOf(el);
        if (!parent) return null;
        if (!containAncCache.has(parent)) {
          const trapped = boxEffectsOf(parent).trapsFixed;
          containAncCache.set(parent, trapped ? parent : (isTopLayer(parent) ? null : containAncOf(parent)));
        }
        return containAncCache.get(parent);
      };
      const violations = [];
      const checkedFixed = new Set();
      const checkFixedInContain = fixedEl => {
        if (isTopLayer(fixedEl) || checkedFixed.has(fixedEl)) return;
        checkedFixed.add(fixedEl);
        const trap = containAncOf(fixedEl);
        if (trap) {
          violations.push({
            kind: 'fixed-in-contain',
            target: describeEl(fixedEl),
            container: describeEl(trap),
            contain: styleOf(trap).contain,
            px: 0,
          });
        }
      };

      const controls = [];
      const hitCandidates = [];
      const isDisabledControl = el => {
        try {
          if (el.disabled || el.matches?.(':disabled')) return true;
        } catch {}
        return el.getAttribute('aria-disabled') === 'true';
      };
      for (const control of collectTargets(root, selector)) {
        if (isElementHidden(control)) continue;
        const style = styleOf(control);
        const rect = rectOf(control);
        if (rect.width <= 0 || rect.height <= 0) continue;
        const fixedEl = style.position === 'fixed' ? control : fixedAncOf(control);
        if (fixedEl) checkFixedInContain(fixedEl);
        const label = controlLabel(control);
        if (checkHitTarget && !isDisabledControl(control) && style.pointerEvents !== 'none') {
          hitCandidates.push({el: control, style, rect, label});
        }
        if (isOutOfFlow(style)) continue;
        controls.push({el: control, style, rect, label});
      }

      for (const {el, rect, label} of controls) {
        let clippedOnly = false;
        for (let anc = flatParentOf(el); anc && inRootScope(anc); anc = flatParentOf(anc)) {
          if (isTopLayer(anc)) break;
          const ancStyle = styleOf(anc);
          if (ancStyle.display !== 'contents' && ancStyle.display !== 'inline') {
            if (scrolls(ancStyle.overflowX)) break;
            const boxed = !clippedOnly && (!transparent(ancStyle.backgroundColor) || hasVisibleBorder(ancStyle));
            if (clips(ancStyle.overflowX) || boxed) {
              const {left: contentLeft, right: contentRight} = innerBoxOf(anc);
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

      const layerCache = new WeakMap();
      const layerOf = el => {
        const parent = flatParentOf(el);
        if (!parent || !inRootScope(parent)) return null;
        if (!layerCache.has(parent)) {
          const pos = styleOf(parent).position;
          layerCache.set(parent, pos === 'fixed' || pos === 'absolute' ? parent : layerOf(parent));
        }
        return layerCache.get(parent);
      };
      const clipCache = new WeakMap();
      const clipBoxOf = (el, stopAt, scopedOnly = true) => {
        const parent = containingParentOf(el);
        if (!parent || parent === document.documentElement) return null;
        if (scopedOnly && !inRootScope(parent)) return null;
        const key = scopedOnly ? (stopAt || document) : document.documentElement;
        let cache = clipCache.get(key);
        if (!cache) clipCache.set(key, cache = new WeakMap());
        if (cache.has(parent)) return cache.get(parent);
        const {st, hasBox, clipsPaint} = boxEffectsOf(parent);
        const stopWalk = scopedOnly ? parent === stopAt : (st.position === 'fixed' && !containAncOf(parent));
        let box = stopWalk ? null : clipBoxOf(parent, stopAt, scopedOnly);
        if (hasBox) {
          const clipX = clips(st.overflowX) || scrolls(st.overflowX) || clipsPaint;
          const clipY = clips(st.overflowY) || scrolls(st.overflowY) || clipsPaint;
          if (clipX || clipY) {
            const inner = innerBoxOf(parent);
            const cur = {
              left: clipX ? inner.left : -Infinity,
              right: clipX ? inner.right : Infinity,
              top: clipY ? inner.top : -Infinity,
              bottom: clipY ? inner.bottom : Infinity,
            };
            box = box ? (intersectRect(box, cur) || EMPTY_CLIP) : cur;
          }
        }
        cache.set(parent, box);
        return box;
      };
      const boxRectsOf = ({el, style, rect}) => {
        if (style.display !== 'inline') return [rect];
        const lineRects = Array.from(el.getClientRects()).filter(r => r.width > 0 && r.height > 0);
        if (lineRects.length <= 1) return [rect];
        const inlineOnly = ![...el.children].some(child => !styleOf(child).display.startsWith('inline'));
        return inlineOnly ? lineRects : [rect];
      };
      const clipBoxes = (boxes, clipBox) => {
        if (!clipBox) return boxes;
        const clipped = [];
        for (const r of boxes) {
          const hit = intersectRect(r, clipBox);
          if (hit) clipped.push(hit);
        }
        return clipped;
      };
      const outerBoundsOf = boxes => {
        let left = Infinity;
        let right = -Infinity;
        let top = Infinity;
        let bottom = -Infinity;
        for (const b of boxes) {
          if (b.left < left) left = b.left;
          if (b.right > right) right = b.right;
          if (b.top < top) top = b.top;
          if (b.bottom > bottom) bottom = b.bottom;
        }
        return {left, right, top, bottom};
      };

      const byLayer = new Map();
      for (const control of controls) {
        const layer = layerOf(control.el);
        const clipped = clipBoxes(boxRectsOf(control), clipBoxOf(control.el, layer, true));
        if (!clipped.length) continue;
        let group = byLayer.get(layer);
        if (!group) byLayer.set(layer, group = []);
        group.push({...control, boxes: clipped, bounds: outerBoundsOf(clipped)});
      }

      const MAX_OVERLAP_VIOLATIONS = 100;
      let overlapCount = 0;
      for (const group of byLayer.values()) {
        if (group.length < 2) continue;
        let sumW = 0;
        let sumH = 0;
        let minLeft = Infinity;
        let maxRight = -Infinity;
        let minTop = Infinity;
        let maxBottom = -Infinity;
        for (const item of group) {
          const {left, right, top, bottom} = item.bounds;
          sumW += right - left;
          sumH += bottom - top;
          if (left < minLeft) minLeft = left;
          if (right > maxRight) maxRight = right;
          if (top < minTop) minTop = top;
          if (bottom > maxBottom) maxBottom = bottom;
        }
        const sweepY = sumH / Math.max(maxBottom - minTop, 1) < sumW / Math.max(maxRight - minLeft, 1);
        group.sort((a, b) => sweepY
          ? a.bounds.top - b.bounds.top || a.bounds.left - b.bounds.left
          : a.bounds.left - b.bounds.left || a.bounds.top - b.bounds.top);
        for (let i = 0; i < group.length; i++) {
          const first = group[i];
          for (let j = i + 1; j < group.length; j++) {
            const second = group[j];
            if (sweepY) {
              if (second.bounds.top >= first.bounds.bottom - maxOverlapPx) break;
              if (Math.min(first.bounds.right, second.bounds.right) - Math.max(first.bounds.left, second.bounds.left) <= maxOverlapPx) continue;
            } else {
              if (second.bounds.left >= first.bounds.right - maxOverlapPx) break;
              if (Math.min(first.bounds.bottom, second.bounds.bottom) - Math.max(first.bounds.top, second.bounds.top) <= maxOverlapPx) continue;
            }
            if (first.el.contains(second.el) || second.el.contains(first.el)) continue;
            const capped = overlapCount >= MAX_OVERLAP_VIOLATIONS;
            let best = null;
            pair: for (const a of first.boxes) {
              for (const b of second.boxes) {
                const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                if (ox > maxOverlapPx && oy > maxOverlapPx) {
                  if (capped) {
                    best = true;
                    break pair;
                  }
                  const px = Math.min(ox, oy);
                  if (!best || px >= best.px) best = {ox, oy, px};
                }
              }
            }
            if (best) {
              overlapCount++;
              if (!capped) {
                violations.push({
                  kind: first.el.parentElement === second.el.parentElement ? 'sibling-overlap' : 'control-overlap',
                  target: describeEl(first.el),
                  other: describeEl(second.el),
                  label: first.label,
                  otherLabel: second.label,
                  overlapX: round1(best.ox),
                  overlapY: round1(best.oy),
                  px: round1(best.px),
                });
              }
            }
          }
        }
      }

      let hitChecked = 0;
      if (checkHitTarget) {
        const viewport = {left: 0, right: innerWidth, top: 0, bottom: innerHeight};
        const hitAt = (x, y) => {
          let hit = document.elementFromPoint(x, y);
          if (!hit?.shadowRoot) return hit;
          const seen = new Set();
          while (hit?.shadowRoot && !seen.has(hit)) {
            seen.add(hit);
            const inner = hit.shadowRoot.elementFromPoint(x, y);
            if (!inner || inner === hit) break;
            hit = inner;
          }
          return hit;
        };
        const isComposedDescendant = (ancestor, node) => {
          for (let cur = node; cur; cur = flatParentOf(cur)) {
            if (cur === ancestor) return true;
          }
          return false;
        };
        const closestLabelComposed = node => {
          for (let cur = node; cur; cur = flatParentOf(cur)) {
            if (cur.localName === 'label') return cur;
          }
          return null;
        };
        for (const candidate of hitCandidates) {
          const clipped = clipBoxes(boxRectsOf(candidate), clipBoxOf(candidate.el, null, false));
          let visible = null;
          for (const box of clipped) {
            const v = intersectRect(box, viewport);
            if (v && v.right - v.left >= 2 && v.bottom - v.top >= 2) {
              visible = v;
              break;
            }
          }
          if (!visible) continue;
          const cx = (visible.left + visible.right) / 2;
          const cy = (visible.top + visible.bottom) / 2;
          hitChecked++;
          const hit = hitAt(cx, cy);
          const directHit = Boolean(hit && isComposedDescendant(candidate.el, hit));
          const labelHit = !directHit ? closestLabelComposed(hit) : null;
          if (!directHit && (!labelHit || labelHit.control !== candidate.el)) {
            violations.push({
              kind: 'occluded',
              target: describeEl(candidate.el),
              blocker: hit ? describeEl(hit) : 'none',
              label: candidate.label,
              px: 0,
            });
          }
        }
      }

      return {
        ...context,
        checked: controls.length,
        ...(checkHitTarget ? {hitChecked} : {}),
        ...(overlapCount > MAX_OVERLAP_VIOLATIONS ? {omittedOverlaps: overlapCount - MAX_OVERLAP_VIOLATIONS} : {}),
        violations,
      };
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

    const textDataCache = new WeakMap();
    const collectVisibleTextData = row => {
      if (textDataCache.has(row)) return textDataCache.get(row);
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
          if (/^(?:svg|style|script|noscript|template)$/.test(cur.localName) || isOutOfFlow(styleOf(cur))) {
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

      if (!rects.length) {
        textDataCache.set(row, null);
        return null;
      }
      const textLeft = Math.min(...rects.map(rect => rect.left));
      const textRight = Math.max(...rects.map(rect => rect.right));
      const textTop = Math.min(...rects.map(rect => rect.top));
      const textBottom = Math.max(...rects.map(rect => rect.bottom));
      const fallbackFontSize = parseFloat(styleOf(row).fontSize) || 16;
      const textData = {
        textLeft,
        textRight,
        textTop,
        textBottom,
        textHeight: textBottom - textTop,
        textCenterY: (textTop + textBottom) / 2,
        fontSize: maxFontSize || fallbackFontSize,
        label: texts.join(' ').replace(/\s+/g, ' ').trim(),
      };
      textDataCache.set(row, textData);
      return textData;
    };

    const isPositionedInControl = (node, control) => {
      for (let cur = node; cur && cur !== control; cur = cur.parentElement) {
        if (isOutOfFlow(styleOf(cur))) return true;
      }
      return false;
    };

    const findInlineRow = (graphic, control, positioned) => {
      let start = graphic.parentElement;
      if (positioned) {
        let topPositioned = graphic;
        for (let cur = graphic; cur && cur !== control; cur = cur.parentElement) {
          if (isOutOfFlow(styleOf(cur))) topPositioned = cur;
        }
        start = topPositioned.parentElement;
      }
      for (let cur = start; cur && control.contains(cur); cur = cur.parentElement) {
        const textData = collectVisibleTextData(cur);
        if (textData) return {row: cur, textData};
        if (cur === control) return null;
        if (!positioned && isOutOfFlow(styleOf(cur))) return null;
      }
      return null;
    };

    const diagnoseViolation = ({graphic, gStyle, rowStyle, wrapper, wrapperOverflow, wrapperAsymmetric, positioned}) => {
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
        return positioned ? 'positioned indicator misaligned with single-line text' : 'flex row vertical alignment offset exceeds threshold';
      }
      if (rowStyle.display === 'grid' || rowStyle.display === 'inline-grid') {
        if (rowStyle.alignItems !== 'center') {
          return `grid row missing align-items: center (computed align-items: ${rowStyle.alignItems})`;
        }
        return 'grid row vertical alignment offset exceeds threshold';
      }
      if (positioned) return 'positioned indicator misaligned with single-line text';
      if ((gStyle.display === 'inline' || gStyle.display === 'inline-block') && gStyle.verticalAlign === 'baseline') {
        return 'inline graphic sitting on text baseline (use flex align-items: center or vertical-align: middle)';
      }
      return `inline graphic misaligned with text (vertical-align: ${gStyle.verticalAlign || 'normal'})`;
    };

    let checked = 0;
    const violations = [];
    const checkedGraphics = new Set();

    const checkBoxedLabel = (control, controlRect, graphics, checkedBefore) => {
      if (controlRect.height < 22 || controlRect.height > 80) return;
      if (!control.matches(alignSelector)) return;
      const controlStyle = styleOf(control);
      if (controlStyle.flexDirection === 'column' || controlStyle.flexDirection === 'column-reverse') return;
      const controlInner = innerBoxOf(control);
      const controlBoxHeight = controlInner.bottom - controlInner.top;
      if (controlBoxHeight < 22) return;

      const role = control.getAttribute('role');
      const isBoxed =
        hasDistinctBackground(control, controlStyle) ||
        hasVerticalBorder(controlStyle) ||
        visibleShadow(controlStyle.boxShadow) ||
        role === 'combobox' ||
        control.getAttribute('aria-haspopup') === 'listbox';
      if (!isBoxed) return;

      const textData = collectVisibleTextData(control);
      if (!textData || textData.textHeight > textData.fontSize * 1.9) return;
      const hasStackedGraphic = graphics.some(g => {
        if (g.parentElement?.closest('svg') || isElementHidden(g) || isPositionedInControl(g, control)) return false;
        const gr = rectOf(g);
        return gr.width > 0 && gr.height > 0 && (gr.bottom <= textData.textTop + 1 || textData.textBottom <= gr.top + 1);
      });
      if (hasStackedGraphic) return;

      if (checked === checkedBefore) checked++;
      const boxCenterY = (controlInner.top + controlInner.bottom) / 2;
      const deltaY = boxCenterY - textData.textCenterY;
      if (Math.abs(deltaY) <= maxDeltaPx) return;

      const topGap = round1(textData.textTop - controlInner.top);
      const bottomGap = round1(controlInner.bottom - textData.textBottom);
      const diagnosis =
        (controlStyle.display === 'flex' || controlStyle.display === 'inline-flex') && controlStyle.alignItems !== 'center'
          ? `flex row missing align-items: center (computed align-items: ${controlStyle.alignItems}, topGap=${topGap}px, bottomGap=${bottomGap}px)`
          : `label not vertically centered in box (topGap=${topGap}px, bottomGap=${bottomGap}px)`;
      violations.push({
        kind: 'label-off-center',
        label: formatLabel(textData.label, control),
        target: describeEl(control),
        boxCenterY: round1(boxCenterY),
        textCenterY: round1(textData.textCenterY),
        deltaY: round1(deltaY),
        wrapperOverflow: false,
        diagnosis,
      });
    };

    for (const control of collectTargets(root, selector)) {
      if (isElementHidden(control)) continue;
      const controlRect = rectOf(control);
      if (controlRect.width <= 0 || controlRect.height <= 0) continue;
      const graphics = [...control.querySelectorAll('svg, img')];
      const checkedBefore = checked;
      const violationsBefore = violations.length;

      for (const graphic of graphics) {
        if (checkedGraphics.has(graphic)) continue;
        checkedGraphics.add(graphic);

        if (graphic.parentElement?.closest('svg')) continue;
        if (isElementHidden(graphic)) continue;

        const gStyle = styleOf(graphic);
        const positioned = isPositionedInControl(graphic, control);

        const graphicRect = rectOf(graphic);
        if (graphicRect.width <= 0 || graphicRect.height <= 0) continue;
        if (isDecorativeBackdrop(graphic, graphicRect, control, controlRect)) continue;

        const found = findInlineRow(graphic, control, positioned);
        if (!found) continue;
        const {row, textData} = found;

        const rowStyle = styleOf(row);
        if (rowStyle.flexDirection === 'column' || rowStyle.flexDirection === 'column-reverse') continue;

        const {textLeft, textRight, textTop, textBottom, textHeight, textCenterY, fontSize, label} = textData;
        if (textHeight > fontSize * 1.9) continue;
        if (graphicRect.bottom <= textTop + 2 || textBottom <= graphicRect.top + 2) continue;

        const graphicCenterY = (graphicRect.top + graphicRect.bottom) / 2;
        if (positioned) {
          const rowInner = innerBoxOf(row);
          if (graphicRect.top < rowInner.top - 1 || graphicRect.bottom > rowInner.bottom + 1) continue;
          if (graphicRect.left < textRight - 2 && graphicRect.right > textLeft + 2) continue;
          const rowCenterY = (rowInner.top + rowInner.bottom) / 2;
          if (Math.abs(graphicCenterY - rowCenterY) > Math.max(2, maxDeltaPx)) continue;
        }

        checked++;

        const deltaY = graphicCenterY - textCenterY;

        const parent = graphic.parentElement;
        let wrapper = null;
        let wrapperOverflow = false;
        let wrapperAsymmetric = false;
        if (!positioned && parent && parent !== row) {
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
            positioned,
          });
          const targetParts = [describeEl(control)];
          if (wrapper) targetParts.push(describeEl(wrapper));
          targetParts.push(describeEl(graphic));

          violations.push({
            kind: positioned ? 'positioned-indicator' : 'inline-icon',
            label: formatLabel(label, control),
            target: targetParts.join(' > '),
            graphicCenterY: round1(graphicCenterY),
            textCenterY: round1(textCenterY),
            deltaY: round1(deltaY),
            wrapperOverflow,
            diagnosis,
          });
        }
      }

      if (violations.length === violationsBefore) checkBoxedLabel(control, controlRect, graphics, checkedBefore);
    }

    return {checked, violations};
  }, {mode, options, alignSelector: ALIGN_SELECTOR});
}

/**
 * Verify that inline graphics (`svg`, `img`), positioned trigger indicators, and single-line labels
 * inside boxed interactive controls align vertically without wrapper overflow.
 */
export async function assertInlineAlignment(page, options = {}, check = assert) {
  const {
    root = 'body',
    selector = ALIGN_SELECTOR,
    maxDeltaPx = 1.5,
    ignoreSelector = null,
  } = options ?? {};

  const result = await evaluateLayout(page, 'inlineAlignment', {root, selector, maxDeltaPx, ignoreSelector});

  const formatViolation = v => {
    const anchor = v.kind === 'label-off-center' ? `boxCenterY=${v.boxCenterY}` : `graphicCenterY=${v.graphicCenterY}`;
    return `${v.target} "${v.label}" deltaY=${v.deltaY > 0 ? `+${v.deltaY}` : v.deltaY}px (${anchor}, textCenterY=${v.textCenterY}, ${v.diagnosis})`;
  };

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
    boxedLabels: selector === DEFAULT_TEXT_FIT_SELECTOR,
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
    maxOverflowPx = 1, maxOverlapPx = 1, checkHitTarget = false, locale = '',
  } = options ?? {};
  const result = await evaluateLayout(page, 'controlFit', {
    root, selector: [selector, extraSelector].filter(Boolean).join(', '), ignoreSelector,
    maxOverflowPx, maxOverlapPx, checkHitTarget, locale,
  });
  const formatViolation = v => {
    if (v.kind === 'sibling-overlap' || v.kind === 'control-overlap') {
      return `${v.kind} ${v.target} "${v.label}" overlaps ${v.other} "${v.otherLabel}" (${v.overlapX}x${v.overlapY}px)`;
    }
    if (v.kind === 'fixed-in-contain') {
      return `${v.kind} ${v.target} inside ${v.container} (contain: ${v.contain})`;
    }
    if (v.kind === 'occluded') {
      return `${v.kind} ${v.target} "${v.label}" blocked by ${v.blocker}`;
    }
    return `${v.kind} ${v.target} "${v.label}" inside ${v.container} (${v.px}px)`;
  };
  const totalViolations = result.violations.length + (result.omittedOverlaps ?? 0);
  const details = result.violations.slice(0, 5).map(formatViolation);
  const summary = details.join(' | ') + (totalViolations > 5 ? ` (+${totalViolations - 5} more)` : '');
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
          ...(fitOptions.checkHitTarget !== undefined && {checkHitTarget: fitOptions.checkHitTarget}),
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
