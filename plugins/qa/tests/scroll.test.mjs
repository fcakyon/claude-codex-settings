import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright-core';
import {assertScrollStability} from '../scripts/scroll.mjs';

// A pane whose title pins in a sticky bar once its header has scrolled away, the way a detail page keeps its name in view.
const page = ({css = '', pin = "bar.classList.toggle('pinned', !entry.isIntersecting)", extra = ''} = {}) => `<!doctype html><style>
  body { margin: 0 } #pane { height: 500px; overflow-y: auto } header { height: 100px }
  #bar { position: sticky; top: 0; background: white } #title { display: none; height: 28px }
  .pinned #title { display: block } p { height: 40px; margin: 0 } ${css}</style>
  <section id="pane"><header>Header</header><div id="bar"><div id="title">Title</div><nav>Tabs</nav></div>
  <main>${'<p>Line</p>'.repeat(14)}</main></section>
  <script>new IntersectionObserver(([entry]) => { ${pin} }, {root: pane}).observe(document.querySelector('header')); ${extra}</script>`;
const floating = '#bar.pinned { top: 28px } #title { position: absolute; top: -28px }';

for (const [engine, launcher, options] of [
  ['chromium', chromium, {executablePath: process.env.QA_BROWSER_EXECUTABLE}],
  ['webkit', webkit, {}],
]) {
  const skip = engine === 'webkit' ? !process.env.QA_WEBKIT : !process.env.QA_BROWSER_EXECUTABLE;
  test(`${engine} catches a page that moves after the reader stops scrolling`, {skip, timeout: 60000}, async t => {
    const browser = await launcher.launch(options);
    t.after(() => browser.close());
    const run = async (html, opts) => {
      const tab = await browser.newPage({viewport: {width: 800, height: 600}});
      await tab.setContent(html);
      return assertScrollStability(tab, opts).finally(() => tab.close());
    };
    const unanchored = '#pane { overflow-anchor: none }';
    const long = extra => page({css: floating + unanchored + ' main { height: 1800px }', extra});
    await Promise.all([
      assert.rejects(run(page()), /section#pane at \d+px \(scroll 28px/, 'a title in the flow moves the page'),
      assert.rejects(run(page({css: unanchored})), /content 28px/, 'without anchoring the content jumps instead'),
      assert.rejects(run(page({css: unanchored + ' p { margin: 60px 0 }'}).replace('<header>', '<div><header>').replace('<main>', '').replace('</main>', '</div>')), /content 28px/, 'gaps between rows hide nothing'),
      assert.rejects(run(page({css: unanchored + ' body::before { content: ""; display: block; height: 900px }'})), /content 28px/, 'a pane below the fold is brought into view'),
      assert.rejects(run(page({css: 'html, body { height: 100%; overflow: hidden } body { overflow: auto } #pane { height: auto; overflow: visible }', pin: '', extra: "document.body.addEventListener('scroll', () => bar.classList.toggle('pinned', document.body.scrollTop > 30))"})), /body at \d+px/, 'a body that scrolls is a pane too'),
      assert.rejects(run(long("pane.onscroll = () => bar.style.marginBottom = pane.scrollTop + 500 > pane.scrollHeight - 100 ? '30px' : ''")), /section#pane at 1\d{3}px/, 'a page that changes only near its end is caught'),
      assert.rejects(run(page({css: '#pane { display: flex; flex-direction: column-reverse } main { flex: none }', pin: '', extra: "pane.onscroll = () => pane.scrollTop < -50 && pane.scrollTo(0, 0)"})), /section#pane at -\d+px/, 'a reversed pane scrolls the other way'),
      run(page({css: floating})).then(panes => assert.deepEqual(panes.map(({pane}) => pane), ['section#pane'])),
      run(page({css: floating}) + '<aside style="position: fixed; left: -300px; width: 200px; height: 200px; overflow: auto"><p style="height: 900px">Closed drawer</p></aside>').then(panes => assert.equal(panes.length, 1)),
      run(page({css: floating, extra: "pane.onscroll = () => { if (pane.scrollTop + 500 > pane.scrollHeight - 60 && pane.scrollHeight < 1500) document.querySelector('main').insertAdjacentHTML('beforeend', '<p>More</p>'.repeat(20)) }"})),
      assert.rejects(run(page(), {ignore: ['#pane']}), /Expected overflowing content/),
      assert.rejects(run(page(), {scroller: '#pane'}), /section#pane/),
    ]);
  });
}
