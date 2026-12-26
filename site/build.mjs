// Writes the site to dist/. `--preview` also writes preview.html: every page in
// one file, with a bar that shows the site before and after there is a download.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { channels } from './channels.mjs';
import { address } from './site.mjs';
import en from './words/en.mjs';
import fr from './words/fr.mjs';
import pt from './words/pt.mjs';

const here = (f) => new URL(f, import.meta.url);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// French puts a space before : ; ? ! and it must not break there.
const french = (x) => (typeof x === 'string' ? x.replace(/ ([:;?!])/g, '\u00a0$1') : Array.isArray(x) ? x.map(french) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, french(v)])) : x);
const languages = [en, pt, french(fr)];
let on = channels;

const paths = (page, t) => (t.code === 'en' ? '/' : `/${t.code}/`) + (page === 'use' ? 'use/' : '');
let link = paths;
let part = (page, t, id) => `${paths(page, t)}#${t.code}-${page}-${id}`;

const lockup = readFileSync(here('volaro-lockup.svg'), 'utf8').replace('<svg ', '<svg class="volaro" ');
const mark = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" class="m-bg"/><rect x="6" y="8" width="20" height="13" rx="2.5" class="m-slide"/><path d="M9 25c4 3 10 3 14 0m-3-2 3 2-2 3" class="m-arc"/></svg>`;
const brand = (t) => `<a class="brand" href="${link('home', t)}">${mark}<span>DeckTap</span></a>`;
const langs = (t, page, full) => languages.map((l) => `<a href="${link(page, l)}" lang="${l.code}" hreflang="${l.code}"${l === t ? ' aria-current="true"' : ''}${full ? '' : ` aria-label="${l.language}"`}>${full ? l.language : l.code.toUpperCase()}</a>`).join('');
const pages = (t, page) => ['home', 'use'].map((p) => `<a href="${link(p, t)}"${p === page ? ' aria-current="page"' : ''}>${esc(t.nav[p])}</a>`).join('');
const top = (t, page) => `<header class="top">${brand(t)}<nav class="pages" aria-label="${esc(t.nav.label)}">${pages(t, page)}</nav><nav class="langs" aria-label="${esc(t.nav.languages)}">${langs(t, page)}</nav></header>`;
const foot = (t, page) => `<footer class="foot band"><div>${brand(t)}<p>${esc(t.footer.line)}</p></div><nav aria-label="${esc(t.nav.label)}">${pages(t, page)}</nav><nav aria-label="${esc(t.nav.languages)}">${langs(t, page, true)}</nav><a class="by" href="https://volaro.ai"><span>${esc(t.footer.by)}</span>${lockup}</a></footer>`;

const cueClass = (c) => ({ DEMO: 'demo', PAUSE: 'pause', CLICK: 'click', 'Q&A': 'qa', WARN: 'warn' })[c];
const chip = (c) => `<span class="cue ${cueClass(c)}">${esc(c)}</span>`;

// A decorative code: three finder squares and a fixed scatter. It encodes nothing.
const qr = () => {
  const n = 21, finder = (x, y) => [[0, 0], [14, 0], [0, 14]].some(([a, b]) => x >= a && x < a + 7 && y >= b && y < b + 7);
  let cells = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!finder(x, y) && (x * 7 + y * 13 + x * y * 3) % 5 < 2) cells += `M${x} ${y}h.85v.85h-.85z`;
  const eyes = [[0, 0], [14, 0], [0, 14]].map(([x, y]) => `<path d="M${x + 0.5} ${y + 0.5}h6v6h-6z" fill="none" stroke="currentColor"/><path d="M${x + 2} ${y + 2}h3v3h-3z"/>`).join('');
  return `<svg class="qr" viewBox="-1 -1 23 23" fill="currentColor" aria-hidden="true">${eyes}<path d="${cells}"/></svg>`;
};

const bars = `<svg class="bars" viewBox="0 0 120 50" preserveAspectRatio="none" aria-hidden="true">${[10, 14, 12, 20, 34, 46, 30].map((h, i) => `<rect x="${i * 17 + 2}" y="${50 - h}" width="12" height="${h}" rx="2"${i === 5 ? ' class="peak"' : ''}/>`).join('')}</svg>`;
const slide = (s, i) => `<div class="slide" data-n="${i}"${i === 2 ? '' : ' hidden'}><p class="kicker">${esc(s.kicker)}</p><p class="s-title">${esc(s.title)}</p>${s.bars ? bars : `<p class="s-sub">${esc(s.sub)}</p>`}</div>`;
const notes = (s, i) => `<ul class="notes" data-n="${i}"${i === 2 ? '' : ' hidden'}>${s.notes.map(([c, x]) => `<li>${c ? chip(c) + ' ' : ''}${esc(x)}</li>`).join('')}</ul>`;

// The picture at the top: the projected slide, and the phone that drives it.
const stage = (t) => `<div class="stage" aria-hidden="true"><div class="beam"></div><div class="screen">${slide(t.talk[2], 2)}<i class="dot"></i></div><div class="phone mini"><div class="p-bar"><b>3 / 5</b><span>12:40</span></div><p class="p-title">${esc(t.talk[2].title)}</p>${notes(t.talk[2], 2)}<div class="p-nav"><span>‹</span><span class="p-next">${esc(t.demo.next)} ›</span></div></div></div>`;

function demo(t) {
  const d = t.demo, total = t.talk.length;
  return `<section class="band demo" id="${t.code}-home-try" data-demo data-of="${esc(d.slideOf)}"><div class="lead"><h2>${esc(d.title)}</h2><p>${esc(d.text)}</p></div>
<div class="play"><figure class="wall"><figcaption>${esc(d.room)}</figcaption><div class="screen" data-screen data-mode="laser">${t.talk.map(slide).join('')}<i class="dot" hidden></i><i class="shade" hidden></i><div class="black" hidden><span>${esc(d.blacked)}</span></div></div></figure>
<div class="hand"><p class="cap">${esc(d.phone)}</p><div class="phone"><div class="p-bar"><b data-count aria-live="polite">3 / ${total}</b><span data-timer>00:00</span></div>${t.talk.map((s, i) => `<p class="p-title" data-n="${i}"${i === 2 ? '' : ' hidden'}>${esc(s.title)}</p>`).join('')}<div class="p-notes" aria-live="polite">${t.talk.map(notes).join('')}</div>
<div class="p-pad" tabindex="0" role="application" aria-label="${esc(d.pad)}. ${esc(d.padKeys)}"><span>${esc(d.pad)}</span></div>
<div class="p-tools"><button type="button" data-mode="laser" aria-pressed="true">${esc(d.laser)}</button><button type="button" data-mode="spot" aria-pressed="false">${esc(d.spot)}</button><button type="button" data-black aria-pressed="false">${esc(d.black)}</button></div>
<div class="p-nav"><button type="button" data-go="-1">‹ ${esc(d.prev)}</button><button type="button" data-go="1" class="p-next">${esc(d.next)} ›</button></div></div></div></div>
<p class="aside">${esc(d.macOnly)}</p></section>`;
}

const ready = () => Boolean(on.mac || on.windows);
function get(t) {
  const g = t.get;
  const body = ready()
    ? `<p>${esc(g.text)}</p><div class="ways">${on.mac ? `<a class="go" href="${on.mac}" data-channel>${esc(g.mac)}</a>` : ''}${on.windows ? `<a class="more" href="${on.windows}" data-channel>${esc(g.windows)}</a>` : ''}</div>${on.mac ? `<p class="small">${esc(g.macNote)}</p>` : ''}${on.source ? `<a class="source" href="${on.source}" data-channel>${esc(g.source)}</a>` : ''}`
    : `<p class="big">${esc(g.none)}</p><p>${esc(g.noneText)}</p>`;
  return `<section class="band get" id="${t.code}-home-get"><h2>${esc(g.title)}</h2>${body}</section>`;
}

function home(t) {
  const has = ready();
  return `<div class="hero">${top(t, 'home')}<div class="open band"><div><h1>${esc(t.h1)}</h1><p>${esc(t.intro)}</p>${has ? '' : `<p class="status">${esc(t.status)}</p>`}<div class="ways">${has ? `<a class="go" href="${part('home', t, 'get')}">${esc(t.getIt)}</a><a class="more" href="${part('home', t, 'try')}">${esc(t.tryIt)}</a>` : `<a class="go" href="${part('home', t, 'try')}">${esc(t.tryIt)}</a><a class="more" href="${link('use', t)}">${esc(t.howTo)}</a>`}</div></div>${stage(t)}</div></div>
<main id="main-${t.code}-home"><section class="why band"><ul>${t.why.map(([h, x]) => `<li><h3>${esc(h)}</h3><p>${esc(x)}</p></li>`).join('')}</ul></section>
${demo(t)}
<section class="band cues"><div class="lead"><h2>${esc(t.cues.title)}</h2><p>${esc(t.cues.text)}</p><p class="typed"><code>${esc(t.cues.example)}</code><span aria-hidden="true">↓</span><span class="shown">${chip('DEMO')} ${esc(t.cues.example.replace('[DEMO] ', ''))}</span></p></div><ul class="legend">${t.cues.items.map(([c, x]) => `<li>${chip(c)}<span>${esc(x)}</span></li>`).join('')}</ul></section>
<section class="band setup"><h2>${esc(t.setup.title)}</h2><ol class="three">${t.setup.steps.map(([h, x], i) => `<li><div class="pic" aria-hidden="true">${[`<div class="m-win">${qr()}<b>4729</b></div>`, `<div class="m-scan">${qr()}</div>`, `<div class="m-pin"><b>4</b><b>7</b><b>2</b><b>9</b></div>`][i]}</div><h3>${esc(h)}</h3><p>${esc(x)}</p></li>`).join('')}</ol><a class="more" href="${link('use', t)}">${esc(t.setup.more)}</a></section>
<section class="band safe"><div class="lead"><h2>${esc(t.safe.title)}</h2><p>${esc(t.safe.text)}</p></div><ol class="path">${t.safe.path.map(([h, x]) => `<li><h3>${esc(h)}</h3><p>${esc(x)}</p></li>`).join('')}</ol><p class="aside">${esc(t.safe.note)}</p></section>
${get(t)}
<section class="band honest"><div><h2>${esc(t.honest.needTitle)}</h2><ul>${t.honest.need.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div><div><h2>${esc(t.honest.notTitle)}</h2><ul>${t.honest.not.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></section></main>${foot(t, 'home')}`;
}

function use(t) {
  const u = t.use;
  return `<div class="hero short">${top(t, 'use')}<div class="band"><h1>${esc(u.title)}</h1><p>${esc(u.intro)}</p><nav class="contents" aria-label="${esc(u.title)}">${u.parts.map(([id, h]) => `<a href="${part('use', t, id)}">${esc(h)}</a>`).join('')}</nav></div></div>
<main id="main-${t.code}-use">${u.parts.map(([id, h, items]) => `<section class="band part" id="${t.code}-use-${id}"><h2>${esc(h)}</h2><ol>${items.map(([a, b]) => `<li><h3>${esc(a)}</h3><p>${esc(b)}</p></li>`).join('')}</ol></section>`).join('')}</main>${foot(t, 'use')}`;
}

const css = readFileSync(here('style.css'), 'utf8');
const js = readFileSync(here('talk.js'), 'utf8');
const views = languages.flatMap((t) => [[t, 'home', home], [t, 'use', use]]);

const html = (t, page, body) => {
  const about = page === 'use' ? t.use.title + ' – DeckTap' : t.title;
  const full = (p) => (address ? address.replace(/\/$/, '') : '') + p;
  const others = languages.map((l) => `<link rel="alternate" hreflang="${l.code}" href="${full(paths(page, l))}">`).join('') + `<link rel="alternate" hreflang="x-default" href="${full(paths(page, en))}">`;
  return `<!DOCTYPE html>
<html lang="${t.code}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(about)}</title><meta name="description" content="${esc(t.description)}">${address ? '' : '<meta name="robots" content="noindex">'}<meta name="theme-color" content="#0a0f1e">${others}<link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="preload" href="/font.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/style.css"></head>
<body><a class="skip" href="#main-${t.code}-${page}">${esc(t.nav.skip)}</a>${body}${page === 'home' ? '<script src="/talk.js"></script>' : ''}</body></html>\n`;
};

const dist = here('dist/');
rmSync(dist, { recursive: true, force: true });
for (const [t, page, body] of views) {
  const folder = new URL('.' + paths(page, t), dist);
  mkdirSync(folder, { recursive: true });
  writeFileSync(new URL('index.html', folder), html(t, page, body(t)));
}
writeFileSync(new URL('404.html', dist), html(en, '404', `<div class="hero short">${top(en, '')}<div class="band"><h1>${esc(en.notFound[0])}</h1><p><a href="/">${esc(en.notFound[1])}</a></p></div></div><main id="main-en-404"></main>${foot(en, '')}`));
for (const f of ['style.css', 'talk.js', 'font.woff2', 'font-licence.txt', 'icon.svg', '_headers']) cpSync(here(f), new URL(f, dist));

if (process.argv.includes('--preview')) {
  link = (page, t) => `#${t.code}-${page}`;
  part = (page, t, id) => `#${t.code}-${page}-${id}`;
  const font = readFileSync(here('font.woff2')).toString('base64');
  const states = [['Hoje: sem descarga', { mac: '', windows: '', source: '' }], ['Depois da mudança: com descarga', { mac: '#', windows: '#', source: '#' }]];
  const templates = states.map(([, state]) => {
    on = state;
    return views.map(([t, page, body]) => `<div class="view" id="${t.code}-${page}" lang="${t.code}" hidden>${body(t)}</div>`).join('');
  });
  writeFileSync(here('preview.html'), `<!DOCTYPE html>
<html lang="pt"><head><meta charset="utf-8"><title>DeckTap: design do site</title><meta name="claude:search" content="Design de um site de marketing para o DeckTap, que passa diapositivos e mostra as notas no telemóvel. Tem uma apresentação a fingir para experimentar, uma página de utilização, e versões em português, inglês e francês. Azul-noite e verde."><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css.replace('url(font.woff2)', `url(data:font/woff2;base64,${font})`)}
.view[hidden]{display:none}
.states{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:8px var(--gutter);background:#fff;color:#0a0f1e;font-size:15px}
.states button{min-height:40px;padding:0 12px;border:2px solid #0a0f1e;border-radius:10px;background:none;font-weight:600}
.states [aria-pressed=true]{background:#0a0f1e;color:#fff}</style></head><body><div class="states"><span>Pré-visualização:</span>${states.map(([label], i) => `<button type="button" aria-pressed="${!i}">${label}</button>`).join('')}</div><div id="site"></div>${templates.map((p) => `<template>${p}</template>`).join('')}
<script>
{ const talk = () => { ${js} };
  const site = document.getElementById('site'), buttons = document.querySelectorAll('.states button'), states = document.querySelectorAll('body > template');
  let here = 'pt-home';
  const show = (hash) => {
    const at = hash ? document.getElementById(hash) : null, view = at?.closest('.view') || document.getElementById(here);
    for (const v of document.querySelectorAll('.view')) v.hidden = v !== view;
    here = view.id; document.documentElement.lang = view.lang;
    if (at && at !== view) at.scrollIntoView(); else if (at) scrollTo({ top: 0, behavior: 'instant' });
  };
  const pick = (i) => { site.replaceChildren(states[i].content.cloneNode(true)); buttons.forEach((b, j) => b.setAttribute('aria-pressed', i === j)); talk(); show(); };
  buttons.forEach((b, i) => b.addEventListener('click', () => pick(i)));
  // Links move between the views in this one file; there is nothing behind the download buttons.
  document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"]'); if (!a) return; e.preventDefault(); const id = a.getAttribute('href').slice(1); if (id) show(id); });
  pick(0); }
</script></body></html>`);
}
console.log(`Built ${views.length + 1} pages.` + (address ? '' : ' Search engines are told to stay away until site.mjs has an address.'));
