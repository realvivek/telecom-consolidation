// Story mode for phones — one screen per chapter, no engine.
//
// The live city asks a lot of a phone: a WebGL scene, three.js, shadow maps,
// an orbit camera — all to show eight compositions that never change, because
// the camera is fixed and the labels are solved per chapter. So a phone gets
// exactly those compositions as pre-rendered stills (qa/stills.mjs renders
// them with the same engine desktops run live), one screen per chapter, with
// the chapter's words and every deal it covers underneath — deals a phone
// never had room to show next to the live scene. Back and Next, chapter
// chips, swipe, arrow keys, and ?s=<chapter> deep links.
//
// The whole cost of this path is this file and eight WebP images. Nothing
// here imports three.js; a phone never downloads it. ?mode=3d forces the
// live scene instead, ?mode=stills forces this one — see main.js.

import { CHAPTERS, DEALS, DEAL_KIND, money, yr } from './model.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Absolute, because the address bar carries /s/<chapter>.html while the
// stepper is open and relative paths would resolve under /s/.
const stillOf = (ch) => `/stills/story-${ch.id}.webp`;

/** The deals a chapter covers, in the order they happened. The breakup and
 *  the blocked bids belong here as much as the mergers — on a phone this
 *  list is the ledger the live scene's card never had room for. */
const dealsOf = (ch) => DEALS
  .filter((d) => !d.hideNode && d.year >= ch.yearFrom && d.year <= ch.yearTo)
  .sort((a, b) => a.year - b.year);

export function createStepper() {
  const root = document.createElement('div');
  root.className = 'stepper';
  root.id = 'stepper';
  root.hidden = true;
  root.innerHTML = `
    <header class="st-top">
      <span class="st-mark">The Consolidation<i>1983–2026</i></span>
      <span class="st-spacer"></span>
      <button class="st-btn" id="st-close" type="button">Close</button>
    </header>
    <nav class="st-chips" id="st-chips" aria-label="Chapters"></nav>
    <div class="st-screen" id="st-screen"></div>
    <footer class="st-nav">
      <button class="st-btn" id="st-back" type="button">Back</button>
      <div class="st-dots" id="st-dots" aria-hidden="true"></div>
      <button class="st-btn st-btn--pri" id="st-next" type="button">Next</button>
    </footer>`;
  document.body.appendChild(root);

  const chips = root.querySelector('#st-chips');
  const screen = root.querySelector('#st-screen');
  const dots = root.querySelector('#st-dots');
  const backBtn = root.querySelector('#st-back');
  const nextBtn = root.querySelector('#st-next');

  CHAPTERS.forEach((ch, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = ch.kicker;
    b.addEventListener('click', () => go(i));
    chips.appendChild(b);
  });
  dots.innerHTML = CHAPTERS.map(() => '<i></i>').join('');

  let cur = 0;

  function feedRows(ch) {
    const deals = dealsOf(ch);
    if (!deals.length) return '';
    // A row with a note expands on tap; the note is the record of what the
    // headline figure leaves out.
    return `<div class="st-deals"><span class="st-deals-label">The deals of this chapter</span><ol>`
      + deals.map((d) => {
        const cls = d.type === 'failed' ? 'is-failed' : d.type === 'pending' ? 'is-pending'
          : d.type === 'media' ? 'is-media' : '';
        const head = `<span class="st-deal-year">${yr(d.year)} · ${esc(DEAL_KIND[d.type].label)}</span>
          <span class="st-deal-title">${esc(d.title)}</span>
          ${d.valueB ? `<span class="st-deal-value">${money(d.valueB)}</span>` : ''}`;
        if (!d.note) return `<li class="${cls}">${head}</li>`;
        return `<li class="${cls}"><button type="button" class="st-deal" aria-expanded="false">${head}</button>
          <p class="st-deal-note" hidden>${esc(d.note)}</p></li>`;
      }).join('')
      + '</ol></div>';
  }

  screen.addEventListener('click', (e) => {
    const b = e.target.closest('.st-deal');
    if (!b) return;
    const note = b.nextElementSibling;
    const open = note.hidden;
    note.hidden = !open;
    b.setAttribute('aria-expanded', String(open));
  });

  function render() {
    const ch = CHAPTERS[cur];
    chips.querySelectorAll('button').forEach((b, i) => {
      b.classList.toggle('is-active', i === cur);
      if (i === cur) b.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
    dots.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i === cur));
    screen.innerHTML = `
      <figure class="st-figure">
        <img src="${stillOf(ch)}" alt="The city as it stands in ${esc(ch.kicker)}" decoding="async" />
        <span class="st-count">${cur + 1} / ${CHAPTERS.length}</span>
      </figure>
      <div class="st-copy">
        <span class="st-eyebrow">Chapter ${cur + 1} of ${CHAPTERS.length} · ${esc(ch.kicker)}</span>
        <h2>${esc(ch.title.replace(/\.$/, ''))}</h2>
        <p class="st-body">${esc(ch.body)}</p>
        ${feedRows(ch)}
      </div>`;
    backBtn.disabled = cur === 0;
    nextBtn.disabled = cur === CHAPTERS.length - 1;
    nextBtn.textContent = cur < CHAPTERS.length - 1 ? `Next · ${CHAPTERS[cur + 1].kicker}` : 'Next';
    // Preload the next still so paging never shows a blank figure.
    if (cur + 1 < CHAPTERS.length) { const pre = new Image(); pre.src = stillOf(CHAPTERS[cur + 1]); }
    screen.scrollTop = 0;
  }

  function setUrl(id) {
    // The address is the share page for the open chapter: /s/<id>.html
    // carries that chapter's own OG tags and redirects back to /?s=<id>,
    // so a copied URL both unfurls and reopens correctly.
    const url = new URL(location.href);
    url.searchParams.delete('s');
    url.searchParams.delete('mode');
    url.pathname = id === null ? '/' : `/s/${id}.html`;
    history.replaceState(null, '', url);
  }

  function go(i) {
    cur = Math.max(0, Math.min(CHAPTERS.length - 1, i));
    setUrl(CHAPTERS[cur].id);
    render();
  }

  const next = (dir) => go(cur + dir);

  function open(target = 0) {
    const i = typeof target === 'string'
      ? Math.max(0, CHAPTERS.findIndex((c) => c.id === target)) : target;
    root.hidden = false;
    document.body.style.overflow = 'hidden';
    go(i);
  }

  function close() {
    root.hidden = true;
    document.body.style.overflow = '';
    setUrl(null);
  }

  root.querySelector('#st-close').addEventListener('click', close);
  backBtn.addEventListener('click', () => next(-1));
  nextBtn.addEventListener('click', () => next(1));
  addEventListener('keydown', (e) => {
    if (root.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') next(1);
    else if (e.key === 'ArrowLeft') next(-1);
  });

  // A swipe is a page turn; a vertical drag is a scroll. Same thresholds the
  // Flock stepper settled on: 70px of travel, mostly horizontal.
  let tx = 0;
  let ty = 0;
  root.addEventListener('touchstart', (e) => {
    tx = e.touches[0].clientX;
    ty = e.touches[0].clientY;
  }, { passive: true });
  root.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - tx;
    const dy = e.changedTouches[0].clientY - ty;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) next(dx < 0 ? 1 : -1);
  }, { passive: true });

  return { open, close, go, get index() { return cur; }, get hidden() { return root.hidden; } };
}
