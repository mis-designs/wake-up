import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
test('browser Home has one clean footer row and sponsor below, not a header promotion', () => {
  const home = read('index.html').split('<div class="card hidden" id="home">')[1].split('<template id="offerPopupTemplate">')[0];
  assert.doesNotMatch(home, /member-offers-link|Offerte|↗/);
  assert.match(home, /class="member-products" href="\/join" data-public-route="join" aria-label="Our Products">\s*<img/);
  const png = readFileSync(new URL('../icons/new-product.png', import.meta.url));
  const icon = '/icons/new-product.png?v=' + createHash('sha256').update(png).digest('hex').slice(0,12);
  assert.ok(home.includes('src="' + icon + '" alt=""'));
  assert.ok(read('service-worker.js').includes('"' + icon + '"'));
  const dock = home.split('<nav class="member-utilities"')[1].split('</nav>')[0];
  assert.equal(('<nav' + dock).replace(/<[^>]*>/g, '').trim(), '');
  assert.ok(dock.includes('aria-label="ভিডিও টিউটোরিয়াল"'));
  assert.match(home, /member-profile-slot[^]*member-products[^]*member-whatsapp-slot[^]*member-sponsor/);
  assert.match(home, /member-sponsor[^]*facebook.com\/share\/14aaeMyWJGw/);
  assert.match(read('index.html'), /<button id="whatsappBtn"[^]*?aria-label="Contattaci su WhatsApp"/);
});
test('Home utility adapter reuses original nodes and leaves account/contact logic and native dock owned', () => {
  const owner = read('home-utilities.js');
  for (const id of ['profileBtn', 'profilePanel', 'whatsappBtn', 'adminEntryBtn']) assert.ok(owner.includes(`getElementById('${id}')`));
  assert.match(owner, /anchor.after\(node\)/);
  assert.match(owner, /android-webview/);
  assert.match(owner, /pagehide/);
  assert.match(owner, /visualViewport/);
  assert.match(owner, /event.key !== 'Escape'/);
  assert.doesNotMatch(owner, /cloneNode|innerHTML|fetch\(|localStorage|sessionStorage|setInterval|logout\(|openExternalUrl\(/);
  assert.match(read('script.js'), /profileVisible = isVisible\(profile\) && !profile.closest\('\.member-utilities'\)/);
  assert.match(read('script.js'), /adminVisible = isVisible\(adminEntry\) && !adminEntry.closest\('\.member-utilities'\)/);
  assert.match(read('script.js'), /if \(whatsappBtn.closest\('\.member-utilities'\)\) return/);
  assert.ok(read('home-offers.js').includes("'./home-utilities.js?v=2-admin'"));
  assert.ok(read('service-worker.js').includes('"/home-utilities.js?v=2-admin"'));
});
test('the icon-only footer keeps accessible names and one equal-width column per visible action', () => {
  const css = read('home-offers.css');
  assert.match(css, /--member-utility-ink: #000/);
  assert.match(css, /\.member-utilities \{[^}]*border-radius: 999px[^}]*background: var\(--welcome-surface\)/);
  assert.match(css, /\.member-profile-slot, \.member-whatsapp-slot \{ display: contents; \}/);
  assert.match(css, /\.member-products \{[^}]*background: var\(--welcome-paper\)/);
  assert.doesNotMatch(read('index.html'), /member-utility-label/);
  assert.match(css, /grid-auto-flow: column; grid-auto-columns: minmax\(44px, 1fr\)/);
  for (const id of ['profileBtn', 'adminEntryBtn', 'whatsappBtn']) {
    const markup = read('index.html').split('<button id="' + id + '"')[1].split('</button>')[0];
    assert.match(markup, /aria-label="[^"]+"/);
    assert.equal(('<button' + markup).replace(/<[^>]*>/g,'').trim(), '');
  }
  assert.match(css, /\.member-utilities #profileBtn, \.member-utilities #whatsappBtn, \.member-utilities #adminEntryBtn \{ position: static/);
  assert.match(css, /touch-action: manipulation/);
  assert.match(css, /focus-visible/);
  assert.match(css, /\.member-products \{ color: LinkText; \}/);
});
test('desktop Home gives the centered dock its full role width, including the tutorial', () => {
  const library = read('home-library-preview.css');
  const tutorial = read('video-tutorial.css');
  const home = read('home-offers.css');
  assert.match(library, /#home \.member-footer\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
  assert.doesNotMatch(library, /#home \.member-utilities\s*\{[^}]*grid-area:/);
  assert.match(home, /\.member-utilities \{[^}]*width: min\(100%, 328px\)/);
  assert.match(home, /\.member-utilities:has\([^{]+\{[^}]*width: min\(100%, 410px\)/);
  assert.doesNotMatch(tutorial, /#home \.member-utilities/);
  assert.doesNotMatch(tutorial, /@media [^{]*min-width: 821px[^{]*\{\s*#home \.member-utilities/);
  for (const url of ['/home-library-preview.css?v=16-book-taps&tools=3','/video-tutorial.css?v=3-icons','/home-offers.css?v=12-allquiz-deck&books=5&brand=2&dock=2']) {
    assert.ok(read('index.html').includes(url));
    assert.ok(read('service-worker.js').includes(url));
  }
});
test('Home distributes spare height without fixing or clipping the document', () => {
  const css = read('home-offers.css');
  assert.match(css, /min-height: calc\(100svh - var\(--member-header-height\)\)/);
  assert.match(css, /#home > \.member-home \{[^}]*flex-direction: column;[^}]*flex: 1/);
  assert.match(css, /\.member-study \{ margin-block: auto/);
  assert.match(css, /height: auto/);
  assert.match(css, /overflow: visible/);
  assert.match(css, /min-width: 741px\) and \(max-height: 800px/);
});
