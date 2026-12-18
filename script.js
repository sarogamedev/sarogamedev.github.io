import { createBlocks } from './blocks.js';

const root = document.documentElement;
const canvas = document.getElementById('blocks');
const scenes = [...document.querySelectorAll('.scene')];
const stages = scenes.map((s) => s.querySelector('.stage-view'));
const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (v) => v * v * (3 - 2 * v);

/* ---------- section rail ---------- */

const rail = document.querySelector('.rail');
const railLinks = [...rail.querySelectorAll('a')];
const worlds = ['night', 'deep', 'day', 'red', 'yellow'];
let shown = null;

function markSection() {
  const scene = scenes.findLast((s) => s.getBoundingClientRect().top <= innerHeight / 2) || scenes[0];
  if (scene === shown) return;
  shown = scene;
  rail.classList.remove(...worlds);
  rail.classList.add(worlds.find((w) => scene.classList.contains(w)));
  // Some sections share a link: use the closest one above.
  const ids = scenes.slice(0, scenes.indexOf(scene) + 1).map((s) => `#${s.id}`);
  const current = railLinks.findLast((a) => ids.includes(a.hash));
  for (const a of railLinks) a === current ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
}
addEventListener('scroll', markSection, { passive: true });
addEventListener('resize', markSection);
markSection();

/* ---------- blocks ---------- */

root.classList.toggle('has-blocks', 'WebGL2RenderingContext' in window);
const blocks = await createBlocks(canvas, ['cloud', ...scenes.map((s) => s.dataset.shape)]);
if (blocks) run();
else root.classList.remove('has-blocks');

function run() {
  const maxDpr = Math.min(devicePixelRatio || 1, matchMedia('(pointer: coarse)').matches ? 1.5 : 2);
  let dpr = maxDpr, slow = 0;
  let width = 1, height = 1;
  let at = still.matches ? 1 : 0;       // which shape is showing; 1.5 is halfway from 1 to 2
  let frame = 0, last = 0, awakeUntil = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, force: 0, on: false };
  const tilt = [0, 0];
  const waves = [];
  const waveData = new Float32Array(12);
  let swap = null;                       // progress of a rebuilt shape

  const wake = (ms = 5000) => {
    awakeUntil = Math.max(awakeUntil, performance.now() + ms);
    if (!frame && !document.hidden) { last = 0; frame = requestAnimationFrame(tick); }
  };

  const measure = () => { width = canvas.clientWidth; height = canvas.clientHeight; wake(); };

  // Counts how many sections have arrived. Each one morphs in as it slides up.
  function target() {
    const vh = innerHeight;
    let t = 1;
    for (let i = 1; i < scenes.length; i++) t += clamp((vh * 0.92 - scenes[i].getBoundingClientRect().top) / (vh * 0.72));
    return t;
  }

  function centre(i) {
    const r = stages[Math.max(i - 1, 0)].getBoundingClientRect();
    return { v: [r.left + r.width / 2, height - (r.top + r.height / 2), Math.min(r.width, r.height) * 0.36], bottom: r.bottom };
  }

  function tick(now) {
    frame = 0;
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 1 / 60;
    if (last) watchSpeed(now - last);
    last = now;

    const goal = target();
    if (still.matches) at = Math.round(goal);
    else {
      at += (goal - at) * (1 - Math.exp(-dt * (at < 1 ? 2.6 : 7)));
      if (Math.abs(goal - at) < 0.0005) at = goal;
    }

    const from = Math.min(Math.floor(at), scenes.length);
    const to = Math.min(from + 1, scenes.length);
    let m = at - from;
    let a = from, b = to;
    if (swap !== null) {
      swap += dt / 1.1;
      if (swap >= 1 || Math.abs(at - Math.round(at)) > 0.02) swap = null;
      else { a = b = Math.round(at); m = ease(swap); }
    }

    const calm = ease(clamp((awakeUntil - now) / 1500));
    pointer.x += (pointer.tx - pointer.x) * (1 - Math.exp(-dt * 14));
    pointer.y += (pointer.ty - pointer.y) * (1 - Math.exp(-dt * 14));
    pointer.force += ((pointer.on && !still.matches ? 1 : 0) - pointer.force) * (1 - Math.exp(-dt * 8));
    const wantY = still.matches ? 0 : (pointer.x / width - 0.5) * 0.3 * pointer.force + Math.sin(now / 1900) * 0.07 * calm;
    const wantX = still.matches ? 0 : (pointer.y / height - 0.5) * 0.2 * pointer.force + Math.cos(now / 2300) * 0.04 * calm;
    const k = 1 - Math.exp(-dt * 5);
    tilt[0] += (wantX - tilt[0]) * k;
    tilt[1] += (wantY - tilt[1]) * k;

    for (let i = waves.length - 1; i >= 0; i--) { waves[i].age += dt; if (waves[i].age > 1.3) waves.splice(i, 1); }
    waveData.fill(0);
    waves.forEach((w, i) => waveData.set([w.x, height - w.y, w.age * 900, Math.pow(1 - w.age / 1.3, 1.5)], i * 4));

    const ca = centre(a), cb = centre(b);
    // On phones the old picture may already have scrolled away. Then the new one
    // gathers out of thin air instead of flying through the words.
    const ghost = a === b || a === 0 ? 0 : 1 - ease(clamp(ca.bottom / (innerHeight * 0.3)));
    const origin = ca.v.map((v, i) => v + (cb.v[i] - v) * ghost);
    blocks.draw({
      from: a, to: b, m, ghost, centreA: origin, centreB: cb.v, tilt, fly: still.matches ? 0 : 1,
      pointer: [pointer.x, height - pointer.y, pointer.force], waves: waveData, width, height, dpr,
    });

    if (at === goal && swap === null) canvas.dataset.at = at;
    const busy = at !== goal || swap !== null || waves.length || now < awakeUntil;
    if (busy && !document.hidden) frame = requestAnimationFrame(tick);
  }

  // Drops sharpness when frames keep arriving late.
  function watchSpeed(ms) {
    if (ms > 100) return;
    slow = clamp(slow + (ms > 21 ? 1 : -0.5), 0, 60);
    if (slow > 45 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); slow = 0; }
  }

  const aim = (e) => { pointer.tx = e.clientX; pointer.ty = e.clientY; };
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') { aim(e); pointer.on = true; wake(); }
  }, { passive: true });
  addEventListener('touchmove', (e) => { aim(e.touches[0]); pointer.on = true; wake(); }, { passive: true });
  for (const type of ['touchend', 'touchcancel']) addEventListener(type, () => { pointer.on = false; wake(); }, { passive: true });
  root.addEventListener('pointerleave', () => { pointer.on = false; wake(); });
  // "click", not "pointerdown": starting a scroll should not set off a wave.
  addEventListener('click', (e) => {
    if (still.matches || e.target.closest('a, button')) return;
    if (waves.length === 3) waves.shift();
    waves.push({ x: e.clientX, y: e.clientY, age: 0 });
    wake();
  });

  const rebuild = (name, option) => {
    blocks.rebuild(scenes.findIndex((s) => s.dataset.shape === name) + 1, option);
    if (!still.matches) swap = 0;
    wake();
  };
  document.getElementById('new-maze').addEventListener('click', () => rebuild('maze'));
  const light = document.getElementById('light');
  light.addEventListener('click', () => {
    const off = light.closest('.scene').classList.toggle('light-off');
    light.textContent = off ? 'Turn the light on' : 'Turn the light off';
    rebuild('torch', off);
  });

  addEventListener('scroll', () => wake(), { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  canvas.addEventListener('blocksready', () => wake());
  still.addEventListener('change', () => wake());
  new ResizeObserver(measure).observe(canvas);
  measure();

  // Builds the remaining shapes one by one, whenever the browser has a spare moment.
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 120));
  const prepare = () => { if (blocks.prepare()) idle(prepare); };
  idle(prepare);
}
