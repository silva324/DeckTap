// The pretend talk. Without this script the page shows slide 3 and its notes.
for (const demo of document.querySelectorAll('[data-demo]')) {
  const q = (s) => demo.querySelector(s), all = (s) => demo.querySelectorAll(s);
  const screen = q('[data-screen]'), pad = q('.p-pad'), dot = screen.querySelector('.dot'), shade = screen.querySelector('.shade');
  const total = screen.querySelectorAll('.slide').length;
  let n = 2, x = 0.72, y = 0.45, mode = 'laser', pointing = false, black = false, started = 0;
  const draw = () => {
    for (const el of all('[data-n]')) el.hidden = +el.dataset.n !== n;
    const count = q('[data-count]');
    count.textContent = `${n + 1} / ${total}`;
    count.setAttribute('aria-label', demo.dataset.of.replace('{n}', n + 1).replace('{total}', total));
    screen.style.setProperty('--x', `${x * 100}%`);
    screen.style.setProperty('--y', `${y * 100}%`);
    pad.style.setProperty('--x', `${x * 100}%`);
    pad.style.setProperty('--y', `${y * 100}%`);
    pad.classList.toggle('on', pointing);
    dot.hidden = !pointing || mode !== 'laser';
    shade.hidden = !pointing || mode !== 'spot';
    q('.black').hidden = !black;
  };
  const clock = () => {
    if (!started) {
      started = Date.now();
      setInterval(() => {
        const s = Math.floor((Date.now() - started) / 1000);
        q('[data-timer]').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
      }, 500);
    }
  };
  const aim = (px, py) => {
    x = Math.min(1, Math.max(0, px));
    y = Math.min(1, Math.max(0, py));
    pointing = true;
    clock();
    draw();
  };
  const from = (e) => {
    const r = pad.getBoundingClientRect();
    aim((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };
  pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); from(e); });
  pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) from(e); });
  pad.addEventListener('keydown', (e) => {
    const move = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] }[e.key];
    if (move) { e.preventDefault(); aim(x + move[0], y + move[1]); }
  });
  for (const b of all('[data-go]')) b.addEventListener('click', () => { n = Math.min(total - 1, Math.max(0, n + +b.dataset.go)); clock(); draw(); });
  for (const b of all('button[data-mode]')) b.addEventListener('click', () => {
    mode = screen.dataset.mode = b.dataset.mode;
    pointing = true;
    for (const o of all('button[data-mode]')) o.setAttribute('aria-pressed', o === b);
    draw();
  });
  q('[data-black]').addEventListener('click', (e) => { black = !black; e.currentTarget.setAttribute('aria-pressed', black); clock(); draw(); });
  draw();
}
