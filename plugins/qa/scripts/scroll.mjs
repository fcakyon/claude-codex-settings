import assert from 'node:assert/strict';

// Playwright clicks can scroll a target into view. Check the undisturbed layout and wheel the pane itself.
export async function assertScrollReachable(page, {scroller, first, last, pinned, timeout = 3000}, check = assert) {
  const pane = page.locator(scroller);
  const reachable = async (selector, scope = page) => {
    const {visible, exposed} = await scope.locator(selector).evaluate(el => {
      const box = el.getBoundingClientRect();
      const hit = el.getRootNode().elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const visible = el.checkVisibility({opacityProperty: true}) && box.width > 0 && box.height > 0 &&
        box.top >= -1 && box.bottom <= innerHeight + 1 && box.left >= -1 && box.right <= innerWidth + 1;
      return {visible, exposed: el.contains(hit) && !el.closest('[inert]')};
    }, undefined, {timeout});
    check.ok(visible, `Expected ${selector} in the viewport`);
    check.ok(exposed, `Expected ${selector} to be unobstructed`);
  };
  if (pinned) await reachable(pinned);
  const {range, top} = await pane.evaluate(el => ({range: el.scrollHeight - el.clientHeight, top: el.scrollTop}), undefined, {timeout});
  check.ok(range > 1, `Expected overflowing content in ${scroller}`);
  for (const down of top < range / 2 ? [true, false] : [false, true]) {
    const box = await pane.boundingBox({timeout});
    check.ok(box && box.width && box.height, `Expected a visible scroll pane ${scroller}`);
    const {width, height} = await page.evaluate(() => ({width: innerWidth, height: innerHeight}));
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    check.ok(x >= 0 && x < width && y >= 0 && y < height, `Bring the center of ${scroller} into the viewport before testing wheel input`);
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
    await reachable(down ? last : first, pane);
    if (pinned) await reachable(pinned);
  }
}
