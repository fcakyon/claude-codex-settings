import assert from 'node:assert/strict';
import {gestures, touchGesture} from './touch.mjs';

// Playwright clicks can scroll a target into view. Check the undisturbed layout and scroll the pane itself.
export async function assertScrollReachable(page, {scroller, first, last, pinned, input = 'wheel', timeout = 3000}, check = assert) {
  const pane = page.locator(scroller);
  const reachable = async (selector, scope = page) => {
    const {visible, exposed} = await scope.locator(selector).evaluate(el => {
      const box = el.getBoundingClientRect();
      const hit = el.getRootNode().elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const {offsetTop, offsetLeft, width, height} = window.visualViewport ??
        {offsetTop: 0, offsetLeft: 0, width: innerWidth, height: innerHeight};
      const visible = el.checkVisibility({opacityProperty: true}) && box.width > 0 && box.height > 0 &&
        box.top >= offsetTop - 1 && box.bottom <= offsetTop + height + 1 &&
        box.left >= offsetLeft - 1 && box.right <= offsetLeft + width + 1;
      return {visible, exposed: el.contains(hit) && !el.closest('[inert]')};
    }, undefined, {timeout});
    check.ok(visible, `Expected ${selector} in the viewport`);
    check.ok(exposed, `Expected ${selector} to be unobstructed`);
  };
  const center = async () => {
    const box = await pane.boundingBox({timeout});
    check.ok(box && box.width && box.height, `Expected a visible scroll pane ${scroller}`);
    const {left, top, right, bottom} = await page.evaluate(() => {
      const {offsetLeft, offsetTop, width, height} = window.visualViewport ??
        {offsetLeft: 0, offsetTop: 0, width: innerWidth, height: innerHeight};
      return {left: offsetLeft, top: offsetTop, right: offsetLeft + width, bottom: offsetTop + height};
    });
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    check.ok(x >= left && x < right && y >= top && y < bottom,
      `Bring the center of ${scroller} into the viewport before testing ${input} input`);
    return {x, y, top, bottom, paneHeight: box.height};
  };
  if (pinned) await reachable(pinned);
  const {range, top} = await pane.evaluate(el => ({range: el.scrollHeight - el.clientHeight, top: el.scrollTop}), undefined, {timeout});
  check.ok(range > 1, `Expected overflowing content in ${scroller}`);
  for (const down of top < range / 2 ? [true, false] : [false, true]) {
    const remaining = () => pane.evaluate((el, down) =>
      down ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop, down, {timeout});
    const edge = down ? 'bottom' : 'top';
    if (input === 'touch') {
      const deadline = Date.now() + timeout;
      let distance = await remaining();
      while (distance > 1) {
        const {y, top, bottom, paneHeight} = await center();
        const room = Math.min(paneHeight / 2, down ? y - top : bottom - y) - 1;
        check.ok(room >= 24, `Expected room to swipe inside ${scroller}`);
        check.ok(Date.now() < deadline, `Touch input did not reach the ${edge} of ${scroller}`);
        const steps = (down ? gestures.swipeUp : gestures.swipeDown).map(([dx, dy, wait]) =>
          [dx, dy * Math.min(room, 180) / 100, wait]);
        await touchGesture(page, scroller, steps, {scrollIntoView: false, timeout});
        const next = await remaining();
        check.ok(next < distance, `Touch input stopped ${Math.round(next)}px from the ${edge} of ${scroller}`);
        distance = next;
      }
    } else {
      const {x, y} = await center();
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, (down ? 1 : -1) * (range + 1));
      const el = await pane.elementHandle({timeout});
      try {
        await page.waitForFunction(({el, down}) =>
          down ? el.scrollHeight - el.clientHeight - el.scrollTop <= 1 : el.scrollTop <= 1, {el, down}, {timeout});
      } catch (error) {
        if (error.name !== 'TimeoutError') throw error;
        check.fail(`Wheel input did not reach the ${down ? 'bottom' : 'top'} of ${scroller}`);
      } finally {
        await el.dispose();
      }
    }
    await reachable(down ? last : first, pane);
    if (pinned) await reachable(pinned);
  }
}

// A header that resizes the page mid-scroll moves it under the reader, and WebKit can keep painting it away from its clicks.
export async function assertScrollStability(page, {scroller, ignore = []} = {}, check = assert) {
  const panes = await page.locator(scroller ?? 'html').evaluateAll(async (roots, {all, ignore}) => {
    const step = 24;
    const root = document.scrollingElement;
    const name = el => el === root ? 'page' : el.localName + (el.id ? '#' + el.id : '') + [...el.classList].slice(0, 3).map(c => '.' + c).join('');
    const boxOf = pane => pane === root ? {left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight} : pane.getBoundingClientRect();
    const scrollTo = (pane, top) => pane.scrollTo({top, behavior: 'instant'});
    const pinned = (el, pane) => {
      for (let node = el; node && node !== pane; node = node.parentElement) {
        if (/sticky|fixed/.test(getComputedStyle(node).position)) return true;
      }
      return false;
    };
    // A wrapper around the whole content keeps its top while the content inside it moves, so follow the nearest item in it
    const markAt = (pane, box, y) => {
      let el = pane.getRootNode().elementFromPoint(box.left + box.width / 2, y);
      if (!el || !pane.contains(el)) return null;
      const distance = child => { const {top, bottom} = child.getBoundingClientRect(); return Math.max(top - y, y - bottom, 0); };
      while (el.children.length && (el === pane || el.getBoundingClientRect().height >= box.height)) {
        el = [...el.children].reduce((best, child) => distance(child) < distance(best) ? child : best);
      }
      return el === pane ? null : el;
    };
    const found = (all ? [root, ...[...document.querySelectorAll('body, body *')].filter(el => el !== root && /auto|scroll/.test(getComputedStyle(el).overflowY))] : roots)
      .filter(el => el.scrollHeight - el.clientHeight > 1 && el.clientHeight > 0 && el.checkVisibility({visibilityProperty: true}) && !ignore.some(selector => el.matches(selector)));
    const originals = found.map(pane => [pane, pane.scrollTop]);
    const results = [];
    for (const pane of found) {
      if (pane !== root) pane.scrollIntoView({block: 'nearest', behavior: 'instant'});
      const place = boxOf(pane);
      if (place.right <= 0 || place.left >= innerWidth || place.bottom <= 0 || place.top >= innerHeight) continue; // a closed drawer
      // A reversed pane, common in chats, scrolls from 0 to a negative end. A pane the browser will not scroll does neither
      const direction = [1, -1].find(sign => { scrollTo(pane, 0); scrollTo(pane, sign * step); return pane.scrollTop * sign > 0; });
      scrollTo(pane, 0);
      if (!direction) continue;
      const max = pane.scrollHeight - pane.clientHeight;
      // Headers change near the start, and a page that shrinks gives itself away at the end
      const near = Array.from({length: 30}, (_, i) => (i + 1) * step).filter(top => top < max);
      const far = Array.from({length: 10}, (_, i) => max - i * step).filter(top => top > (near.at(-1) ?? 0)).reverse();
      const away = [...near, ...far];
      const moves = [];
      for (const target of [...away, ...away.slice(0, -1).reverse(), 0]) {
        if (!pane.isConnected) break;
        scrollTo(pane, target * direction);
        const top = pane.scrollTop;
        const box = boxOf(pane);
        const marks = [...new Set([0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map(at => markAt(pane, box, box.top + box.height * at)))]
          .filter(el => el && !pinned(el, pane)).map(el => [el, el.getBoundingClientRect().top]);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 40))));
        const moved = Math.round(pane.scrollTop - top);
        const shifts = marks.filter(([el]) => el.isConnected).map(([el, y]) => Math.round(el.getBoundingClientRect().top - y)).sort((a, b) => a - b);
        // One element that animates is not the page moving, so most marks have to shift by the same amount
        const middle = shifts[shifts.length >> 1] ?? 0;
        const shifted = shifts.filter(shift => Math.abs(shift - middle) <= 1).length * 2 > shifts.length ? middle : 0;
        if (Math.abs(moved) > 1 || Math.abs(shifted) > 1) moves.push({at: Math.round(top), moved, shifted});
      }
      results.push({pane: name(pane), range: Math.round(max), moves});
    }
    for (const [pane, top] of originals) scrollTo(pane, top);
    return results;
  }, {all: !scroller, ignore});
  check.ok(panes.length, `Expected overflowing content in ${scroller ?? 'the page'}`);
  const failures = panes.filter(({moves}) => moves.length).map(({pane, moves}) =>
    `${pane} at ${moves.slice(0, 3).map(({at, moved, shifted}) => `${at}px (scroll ${moved}px, content ${shifted}px)`).join(', ')}`);
  check.equal(failures.length, 0, `The page moved by itself after scrolling stopped: ${failures.join(' | ')}`);
  return panes;
}
