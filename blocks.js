// Every picture on the site is made of the same COUNT cubes, drawn in one
// instanced call. A shape is a list of blocks; the vertex shader moves each
// block from its place in shape A to its place in shape B.

const COUNT = 640;

const INK = 0x1a1614, CREAM = 0xf4eee2, RED = 0xe8222c, YELLOW = 0xffc81f;
const BLUE = 0x2f7bf6, GREEN = 0x35b558, PURPLE = 0xa54be0, ORANGE = 0xff8a2b, GREY = 0xcfc8bc;

/* ---------- shapes ---------- */

// Collects blocks in any unit, then centres and scales them into a -1..1 box.
function shape(rx, ry, build, fill = 1) {
  const list = [];
  const add = (x, y, z, size, color) => list.push([x, y, z, size, color]);
  build(add);
  if (list.length > COUNT) console.warn(`shape has ${list.length} blocks, only ${COUNT} are drawn`);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y, , s] of list) {
    x0 = Math.min(x0, x - s / 2); x1 = Math.max(x1, x + s / 2);
    y0 = Math.min(y0, y - s / 2); y1 = Math.max(y1, y + s / 2);
  }
  const k = 2 * fill / Math.max(x1 - x0, y1 - y0);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  // Sorting by rough position keeps neighbours together while they fly.
  list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const pos = new Float32Array(COUNT * 4), col = new Uint8Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    // Spread the spares through the list: they sit, at size 0, inside a real block.
    const j = Math.floor(i * list.length / COUNT);
    const spare = i > 0 && Math.floor((i - 1) * list.length / COUNT) === j;
    const [x, y, z, s, c] = list[j];
    pos.set([(x - cx) * k, (y - cy) * k, z * k, spare ? 0 : s * k], i * 4);
    col.set([c >> 16, (c >> 8) & 255, c & 255, 255], i * 4);
  }
  return { pos, col, rot: [rx, ry] };
}

// Splits one cell into 2x2 smaller blocks.
function quad(add, x, y, z, color) {
  for (const dx of [-0.25, 0.25]) for (const dy of [-0.25, 0.25]) add(x + dx, y + dy, z, 0.47, color);
}

// The pixel S from the logo. r/y: coloured edges, d: d-pad, 1-4: buttons, g: gradient foot.
export const LOGO = [
  '...#....#...',
  '....#..#....',
  '..########..',
  '.##########.',
  'r##d####1##y',
  'r#ddd##2#3#y',
  'r##d####4##y',
  '.##########.',
  '.#########..',
  '..########..',
  '........###y',
  'r###....###y',
  'r##########y',
  '..########..',
  '..gggggggg..',
];
const LOGO_COLORS = { '#': GREY, r: RED, y: YELLOW, d: INK, 1: YELLOW, 2: YELLOW, 3: RED, 4: RED };
const logoColor = (c, x) => (c === 'g' ? (x < 6 ? RED : YELLOW) : LOGO_COLORS[c]);

const logo = () => shape(0.12, -0.42, (add) => {
  LOGO.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '.') return;
    const z = '1234'.includes(c) ? 0.45 : c === 'd' ? -0.2 : 'ryg'.includes(c) ? -0.25 : 0;
    quad(add, x, -y, z, logoColor(c, x));
  }));
});

const board = () => shape(0.28, -0.5, (add) => {
  const rows = [
    '........',
    '........',
    '......GG',
    '.PP...GG',
    'PP..O...',
    'RRR.OOYY',
    'BBRYO.YY',
    'BBYYYPPP',
  ];
  const colors = { G: GREEN, P: PURPLE, O: ORANGE, R: RED, B: BLUE, Y: YELLOW };
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    add(x, -y, -0.75, 0.3, 0x6b625b);
    if (c !== '.') quad(add, x, -y, 0, colors[c]);
  }));
  for (let i = -1; i <= 8; i++) {
    quad(add, i, -8, 0, CREAM);
    if (i < 8) { quad(add, -1, -i, 0, CREAM); quad(add, 8, -i, 0, CREAM); }
  }
  // The piece about to drop.
  for (const [x, y] of [[3, 0], [2, 1], [3, 1], [4, 1]]) quad(add, x, -y, 1.6, RED);
});

// Recursive backtracking, written with a stack. Returns walls plus the way out.
function carve(n) {
  const size = n * 2 + 1;
  const open = Array.from({ length: size }, () => new Array(size).fill(false));
  const from = new Map();
  const stack = [[0, 0]];
  open[1][1] = true;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const next = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => [x + dx, y + dy])
      .filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n && !open[b * 2 + 1][a * 2 + 1]);
    if (!next.length) { stack.pop(); continue; }
    const [a, b] = next[Math.floor(Math.random() * next.length)];
    open[b * 2 + 1][a * 2 + 1] = true;
    open[y + b + 1][x + a + 1] = true;
    from.set(`${a},${b}`, [x, y]);
    stack.push([a, b]);
  }
  open[0][1] = open[size - 1][size - 2] = true;
  const path = [[size - 2, size - 1]];
  for (let at = [n - 1, n - 1]; at;) {
    path.push([at[0] * 2 + 1, at[1] * 2 + 1]);
    const prev = from.get(at.join());
    if (prev) path.push([at[0] + prev[0] + 1, at[1] + prev[1] + 1]);
    at = prev;
  }
  path.push([1, 0]);
  return { size, open, path };
}

const maze = () => shape(0.8, -0.42, (add) => {
  const { size, open, path } = carve(10);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!open[y][x]) add(x, -y, 0.15, 0.96, YELLOW);
  for (const [x, y] of path) add(x, -y, -0.2, 0.4, RED);
});

// Someone with a flashlight, seen from above. Switch it off and they come closer.
const torch = (off) => shape(0.42, -0.28, (add) => {
  const DARK = 0x3a4d57, EYE = 0xff3b30;
  for (let x = -14; x <= 14; x++) for (let y = 1; y <= 22; y++) {
    const r = Math.hypot(x, y), edge = Math.abs(Math.atan2(x, y)) / 0.56;
    if (r < 2.6 || r > 21.5 || edge > 1) continue;
    const heat = Math.min(1, (r / 22) ** 1.3 + edge ** 3 * 0.35);   // bright by the torch, lost in the dark far away
    const mix = (a, b) => Math.round(a + (b - a) * heat);
    if (off) { if ((x + y) % 2) add(x, y, -1, 0.16, DARK); }
    else add(x, y, -1, 0.96 - heat * 0.5, (mix(255, 96) << 16) | (mix(244, 66) << 8) | mix(212, 38));
  }
  for (const x of [-1, 0, 1]) add(x, -0.6, 0, 0.95, off ? DARK : GREY);
  for (const z of [0, 1]) add(0, 0, z, 0.95, off ? 0x54686f : CREAM);
  add(0.9, 1, 0.2, 0.6, off ? DARK : YELLOW);
  const creature = (cx, cy, turn) => {
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) add(cx + x * 0.9, cy + y * 0.9, 0.4, 0.95, DARK);
    for (let leg = 0; leg < 8; leg++) {
      const a = turn + leg * Math.PI / 4 + 0.39;
      for (let k = 1; k <= 4; k++) add(cx + Math.cos(a) * (1 + k * 0.6), cy + Math.sin(a) * (1 + k * 0.6), k < 3 ? 0.4 + k * 0.4 : 2 - k * 0.55, 0.66, DARK);
    }
    const look = Math.atan2(-cy, -cx);
    for (const s of [-0.35, 0.35]) add(cx + Math.cos(look + s) * 1.25, cy + Math.sin(look + s) * 1.25, 1.05, 0.5, EYE);
  };
  const spots = off ? [[-6, 6], [5.5, 8], [-7, -1.5], [7.5, 0.5]] : [[-12, 8], [12.5, 13], [-12, 18], [10.5, 2.5]];
  spots.forEach(([x, y], i) => creature(x, y, i * 0.5));
  // Corner markers keep both versions the same size.
  for (const [x, y] of [[-15.5, -2], [15.5, 22]]) add(x, y, -1, 0.05, DARK);
}, 1.22);

const mesh = () => shape(0.2, -0.5, (add) => {
  const nodes = [[0, 0, 0, 2.2], [-8, 6, 2, 1.6], [7, 8, -3, 1.6], [10, -1, 3, 1.6], [4, -9, -2, 1.6], [-7, -7, 3, 1.6], [-11, -1, -3, 1.2], [-1, 11, 1, 1.2], [11, -9, 0, 1.2]];
  const links = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 6], [5, 6], [1, 7], [2, 7], [2, 3], [4, 8], [3, 8], [4, 5]];
  const tones = [RED, INK, INK, BLUE, INK, YELLOW, INK, INK, INK];
  nodes.forEach(([x, y, z, r], i) => {
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) {
      const d = Math.hypot(a, b, c);
      if (d <= r && d > r - 1.1) add(x + a, y + b, z + c, 0.94, tones[i]);
    }
  });
  for (const [i, j] of links) {
    const a = nodes[i], b = nodes[j], len = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const steps = Math.round(len / 0.95);
    for (let s = 1; s < steps; s++) {
      const u = s / steps;
      if (u * len < a[3] + 0.6 || (1 - u) * len < b[3] + 0.6) continue;
      add(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, 0.36, 0x8a7f73);
    }
  }
});

// A comic page, lifting at the corner.
const page = () => shape(0.2, 0.5, (add) => {
  const W = 20, H = 27;
  const panels = [[1, 1, 11, 9, RED], [13, 1, 18, 9, YELLOW], [1, 11, 6, 17, BLUE], [8, 11, 18, 17, INK], [1, 19, 18, 25, YELLOW]];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = panels.find(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d);
    let color = p ? p[4] : 0xffffff;
    if (p) {
      if (p[4] === RED && Math.hypot(x - 6, y - 5) < 2.6) color = YELLOW;
      if (p[0] === 8 && Math.abs(x - 13) + Math.abs(y - 14) < 3) color = CREAM;
      if (p[1] === 19 && (x - y * 2 + 60) % 7 < 2) color = RED;
    }
    // Past the crease, the sheet wraps around a roll that runs across the corner.
    const past = Math.max(0, (x * 0.8 + y * 0.6) - 19), R = 5, a = Math.min(past / R, 2.6);
    const shift = past - R * Math.sin(a);
    add(x - shift * 0.8, -y + shift * 0.6, R * (1 - Math.cos(a)), 0.95, color);
  }
});

const columns = () => shape(0.18, -0.45, (add) => {
  const cols = [
    [[4, CREAM], [3, YELLOW], [5, CREAM]],
    [[3, CREAM], [5, INK]],
    [[5, YELLOW], [3, CREAM], [3, CREAM]],
  ];
  cols.forEach((cards, c) => {
    const left = c * 8;
    for (let x = 0; x < 6; x++) if (x < 4 - (c % 2)) add(left + x, 0, 0, 0.7, CREAM);
    let y = -2;
    cards.forEach(([h, color], n) => {
      const z = c === 1 && n === 1 ? 3 : 0;
      for (let r = 0; r < h; r++) for (let x = 0; x < 6; x++) {
        const line = r % 2 === 1 && r < h - 1 && x > 0 && x < (r === 1 ? 5 : 3);
        add(left + x, y - r, z, 0.95, line ? (color === INK ? YELLOW : 0x9d948a) : color);
      }
      y -= h + 1;
    });
  });
});

const chip = () => shape(0.78, -0.5, (add) => {
  const n = 15, mid = (n - 1) / 2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = Math.abs(x - mid), dy = Math.abs(y - mid), die = dx <= 3 && dy <= 3;
    const dot = x === 1 && y === 1;
    add(x, -y, die ? 0.7 : 0, 0.96, die ? (dx + dy <= 2 ? YELLOW : RED) : dot ? CREAM : INK);
    if (dx === mid || dy === mid) add(x, -y, -1, 0.96, INK);
  }
  for (let i = 1; i < n; i += 2) for (let s = 1; s <= 3; s++) {
    const z = s === 1 ? -0.4 : -1.1;
    add(-s, -i, z, 0.62, CREAM); add(n - 1 + s, -i, z, 0.62, CREAM);
    add(i, s, z, 0.62, CREAM); add(i, -(n - 1 + s), z, 0.62, CREAM);
  }
});

const hi = () => shape(0.08, -0.45, (add) => {
  const rows = ['#.....o', '#......', '#.##..o', '##..#.o', '#...#.o', '#...#.o', '#...#.o'];
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '.') return;
    for (const z of [0, -0.5, -1]) quad(add, x, -y, z, z ? (c === 'o' ? 0xb8141d : 0xd79f00) : c === 'o' ? RED : YELLOW);
  }));
}, 0.84);

// Where the blocks start before the page has been scrolled.
const cloud = () => {
  const s = logo();
  for (let i = 0; i < COUNT; i++) {
    const a = Math.random() * 6.283, r = 1.2 + Math.random() * 1.6;
    s.pos.set([Math.cos(a) * r, Math.sin(a) * r, (Math.random() - 0.5) * 2, 0], i * 4);
  }
  return s;
};

const BUILD = { cloud, logo, board, maze, torch, mesh, page, columns, chip, hi };

/* ---------- renderer ---------- */

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aCorner;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aA;
layout(location=3) in vec4 aB;
layout(location=4) in vec3 aColA;
layout(location=5) in vec3 aColB;
layout(location=6) in vec4 aRnd;
uniform vec2 uRes;
uniform vec3 uCA, uCB;      // centre x, y and half size, in CSS pixels, y up
uniform vec2 uRotA, uRotB, uTilt;
uniform float uM, uGhost, uFly;
uniform vec3 uPtr;          // x, y, strength
uniform vec4 uWave[3];      // x, y, radius, strength
out vec3 vCol; out vec2 vUv;

mat3 turn(vec2 r) {
  float a = cos(r.x), b = sin(r.x), c = cos(r.y), d = sin(r.y);
  return mat3(1.,0.,0., 0.,a,-b, 0.,b,a) * mat3(c,0.,-d, 0.,1.,0., d,0.,c);
}
mat3 spin(vec3 k, float a) {
  float c = cos(a), s = sin(a), t = 1. - c;
  return mat3(t*k.x*k.x+c, t*k.x*k.y+s*k.z, t*k.x*k.z-s*k.y,
              t*k.x*k.y-s*k.z, t*k.y*k.y+c, t*k.y*k.z+s*k.x,
              t*k.x*k.z+s*k.y, t*k.y*k.z-s*k.x, t*k.z*k.z+c);
}
void main() {
  // Blocks leave one after another, not all at once.
  float e = clamp(uM * 1.5 - aRnd.w * .5, 0., 1.);
  e = e * e * (3. - 2. * e);
  float arc = sin(e * 3.14159) * uFly;

  vec3 a = turn(uRotA + uTilt) * (aA.xyz * (1. + uGhost * 1.6));
  vec3 b = turn(uRotB + uTilt) * aB.xyz;
  vec3 dir = normalize(aRnd.xyz - .5 + 1e-4);
  float px = mix(uCA.z, uCB.z, e);
  vec3 p = mix(a * uCA.z, b * uCB.z, e) + dir * arc * px * .55;
  vec2 centre = mix(uCA.xy, uCB.xy, e);
  float size = mix(aA.w * uCA.z * (1. - uGhost), aB.w * uCB.z, e) * (1. - arc * .25);

  float hit = 0.;
  vec2 d = centre + p.xy - uPtr.xy;
  float near = exp(-dot(d, d) / (px * px * .09)) * uPtr.z;
  p.xy += normalize(d + 1e-3) * near * px * .22;
  p.z += near * px * .3;
  hit += near;
  for (int i = 0; i < 3; i++) {
    vec2 w = centre + p.xy - uWave[i].xy;
    float g = (length(w) - uWave[i].z) / (px * .22);
    float k = exp(-g * g) * uWave[i].w;
    p.xy += normalize(w + 1e-3) * k * px * .16;
    p.z += k * px * .45;
    hit += k;
  }

  mat3 r = turn(mix(uRotA, uRotB, e) + uTilt) * spin(dir, arc * 3.5 * uFly + hit * (aRnd.x * 2. + .6));
  vec3 n = r * aNormal;
  vec3 v = p + r * aCorner * size;
  float w = 1. - v.z / (px * 7.);
  vec2 ndc = centre / uRes * 2. - 1.;
  gl_Position = vec4(ndc * w + v.xy * 2. / uRes, -v.z / (px * 8.) * w, w);

  float light = .62 + .38 * max(dot(n, normalize(vec3(-.35, .6, .75))), 0.) + .12 * max(n.y, 0.);
  vCol = mix(aColA, aColB, e) * light;
  vUv = abs(aNormal.x) > .5 ? aCorner.yz : abs(aNormal.y) > .5 ? aCorner.xz : aCorner.xy;
}`;

const FRAG = `#version 300 es
precision mediump float;
in vec3 vCol; in vec2 vUv; out vec4 o;
void main() {
  vec2 e = abs(vUv) * 2.;
  float rim = smoothstep(.8, 1., max(e.x, e.y));
  o = vec4(vCol * (1. - rim * .14), 1.);
}`;

function cube() {
  const out = [];
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const n = [0, 0, 0]; n[axis] = side;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      const c = [0, 0, 0];
      c[axis] = side / 2; c[(axis + 1) % 3] = u / 2; c[(axis + 2) % 3] = v / 2;
      out.push(...c, ...n);
    }
  }
  return new Float32Array(out);
}

const nextFrame = () => new Promise((done) => requestAnimationFrame(done));

// Gives null when WebGL2 is missing; the page then keeps its still picture.
export async function createBlocks(canvas, names) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!gl) return null;

  let prog, uniforms, buffers, vao, pair = '';
  // Shapes are built when first needed, so opening the page stays quick.
  const shapes = [];
  const get = (i) => (shapes[i] ||= BUILD[names[i]]());
  const rnd = new Float32Array(COUNT * 4).map(() => Math.random());

  async function setup() {
    prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    // Asking for the result too early would freeze the page until the compiler is done.
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    while (parallel && !gl.isContextLost() && !gl.getProgramParameter(prog, parallel.COMPLETION_STATUS_KHR)) await nextFrame();
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) console.error(gl.getProgramInfoLog(prog));
      return false;
    }
    gl.useProgram(prog);
    uniforms = {};
    for (const u of ['uRes', 'uCA', 'uCB', 'uRotA', 'uRotB', 'uTilt', 'uM', 'uGhost', 'uFly', 'uPtr', 'uWave']) uniforms[u] = gl.getUniformLocation(prog, u);

    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const attr = (data, specs, perBlock) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, perBlock === 'live' ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      for (const [loc, size, type, norm, stride, off] of specs) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, type, norm, stride, off);
        if (perBlock) gl.vertexAttribDivisor(loc, 1);
      }
      return buf;
    };
    attr(cube(), [[0, 3, gl.FLOAT, false, 24, 0], [1, 3, gl.FLOAT, false, 24, 12]]);
    buffers = {
      posA: attr(get(0).pos, [[2, 4, gl.FLOAT, false, 0, 0]], 'live'),
      posB: attr(get(0).pos, [[3, 4, gl.FLOAT, false, 0, 0]], 'live'),
      colA: attr(get(0).col, [[4, 3, gl.UNSIGNED_BYTE, true, 4, 0]], 'live'),
      colB: attr(get(0).col, [[5, 3, gl.UNSIGNED_BYTE, true, 4, 0]], 'live'),
    };
    attr(rnd, [[6, 4, gl.FLOAT, false, 0, 0]], 'fixed');
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    pair = '';
    return true;
  }
  if (!await setup()) return null;

  let lost = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', async () => {
    lost = !await setup();
    canvas.dispatchEvent(new Event('blocksready'));
  });

  let rebuilt = 0, previous = null;
  const upload = (key, a, b) => {
    if (key === pair) return;
    pair = key;
    for (const [buf, data] of [['posA', a.pos], ['posB', b.pos], ['colA', a.col], ['colB', b.col]]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[buf]);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    }
  };

  return {
    // Makes a new version of one shape (another maze, the light off) and keeps the old one to morph from.
    rebuild(i, option) { previous = get(i); shapes[i] = BUILD[names[i]](option); rebuilt++; },

    // Builds one shape that isn't ready yet. Says whether there was one.
    prepare() {
      const i = names.findIndex((_, n) => !shapes[n]);
      if (i >= 0) get(i);
      return i >= 0;
    },

    // f: { from, to, m, ghost, centreA, centreB, tilt, fly, pointer, waves, width, height, dpr }
    draw(f) {
      if (lost) return;
      const w = Math.round(f.width * f.dpr), h = Math.round(f.height * f.dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const b = get(f.to), a = f.from === f.to && previous ? previous : get(f.from);
      upload(`${f.from}>${f.to}#${rebuilt}`, a, b);
      gl.uniform2f(uniforms.uRes, f.width, f.height);
      gl.uniform3fv(uniforms.uCA, f.centreA);
      gl.uniform3fv(uniforms.uCB, f.centreB);
      gl.uniform2fv(uniforms.uRotA, a.rot);
      gl.uniform2fv(uniforms.uRotB, b.rot);
      gl.uniform2fv(uniforms.uTilt, f.tilt);
      gl.uniform1f(uniforms.uM, f.m);
      gl.uniform1f(uniforms.uGhost, f.ghost);
      gl.uniform1f(uniforms.uFly, f.fly);
      gl.uniform3fv(uniforms.uPtr, f.pointer);
      gl.uniform4fv(uniforms.uWave, f.waves);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, COUNT);
    },
  };
}
