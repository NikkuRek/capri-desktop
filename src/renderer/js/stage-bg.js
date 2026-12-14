// Escenario 100% vectorial inspirado en bg-full-experience.jpg:
// - 3 planos de rocas/armadura cel-shaded en SVG acelerados por GPU (parallax 3D real)
// - 22 rayos vectoriales individuales (magenta+violeta, carmesí y cian) que crepitan,
//   ramifican, re-impactan e iluminan los bordes de las rocas
// - HUD táctico cyberpunk de alta densidad (pre-cache estático + instrumentos vivos a 15 fps)
// Optimizado para bajo consumo de CPU (<0.6ms/frame a 15 fps, 0% fuera de Full Experience).

import { rand, pick, reducedMotion } from './util.js';

const FRAME_MS = 1000 / 15; // 15 fps cel-timing estilo Studio Trigger
const SHARD_COLORS = ['#ff1b6b', '#ff1b6b', '#ff163c', '#00e5ff', '#39ff6a', '#9c2eff'];
const HEX_OPS = ['SYNC', 'LINK', 'FLUX', 'CORE', 'VECT', 'NRL0', 'GATE', 'LOCK'];

// ---------------------------------------------------------------------------
// 1. Capas SVG de rocas/armadura cel-shaded (recreadas de bg-full-experience.jpg)
// ---------------------------------------------------------------------------

const SVG_ROCKS_BACK = `
<svg viewBox="0 0 1600 900" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
  <!-- Pared cavernosa izquierda -->
  <polygon fill="#16080d" points="0,0 430,0 335,105 385,255 235,345 190,515 295,660 445,900 0,900"/>
  <polygon fill="#200d14" points="0,0 390,0 295,92 215,65 130,175 0,145"/>
  <polygon fill="#1c0b11" points="0,280 235,345 170,455 195,535 0,585"/>
  <polygon fill="#230f17" points="0,685 255,635 355,775 445,900 0,900"/>
  <!-- Pared cavernosa derecha -->
  <polygon fill="#16080d" points="1600,0 1110,0 1235,112 1195,255 1375,355 1415,525 1315,670 1145,900 1600,900"/>
  <polygon fill="#200d14" points="1600,0 1165,0 1265,98 1385,70 1475,180 1600,140"/>
  <polygon fill="#1c0b11" points="1600,275 1375,355 1435,465 1405,545 1600,595"/>
  <polygon fill="#230f17" points="1600,675 1345,635 1245,780 1145,900 1600,900"/>
</svg>`;

const SVG_ROCKS_MID = `
<svg viewBox="0 0 1600 900" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
  <!-- Esquina superior izquierda: placas angulares y biseles iluminados -->
  <polygon fill="#28121a" points="0,55 245,155 365,288 210,255 155,395 0,325"/>
  <polygon fill="#3a1a26" points="95,94 245,155 365,288 275,235 165,178"/>
  <polygon fill="#321620" points="140,0 375,0 305,108 188,82"/>
  <polygon fill="#46202e" points="245,0 375,0 305,108 278,86"/>
  <polygon fill="#2c131d" points="0,295 162,348 112,520 0,485"/>
  <polygon fill="#411d2a" points="92,325 162,348 112,520 86,472"/>

  <!-- Esquina inferior izquierda -->
  <polygon fill="#28121a" points="0,585 168,555 125,668 382,645 332,795 510,900 0,900"/>
  <polygon fill="#3c1b27" points="135,666 382,645 348,735 215,708"/>
  <polygon fill="#331722" points="180,900 382,645 352,795 455,900"/>
  <polygon fill="#47202f" points="255,795 382,645 346,742 292,818"/>
  <!-- Esquirlas flotantes izquierdas (fieles al JPG) -->
  <polygon fill="#351823" points="225,575 292,550 262,602 212,596"/>
  <polygon fill="#381925" points="488,842 548,868 588,900 465,900"/>

  <!-- Esquina superior derecha -->
  <polygon fill="#28121a" points="1600,38 1335,165 1218,288 1385,252 1445,405 1600,332"/>
  <polygon fill="#3d1b28" points="1495,88 1335,165 1218,288 1315,236 1425,176"/>
  <polygon fill="#311620" points="1465,0 1215,0 1292,114 1412,86"/>
  <polygon fill="#46202e" points="1345,0 1215,0 1292,114 1322,90"/>
  <polygon fill="#2c131d" points="1600,305 1442,355 1488,525 1600,492"/>
  <polygon fill="#401d2a" points="1505,335 1442,355 1488,525 1516,476"/>

  <!-- Esquina inferior derecha -->
  <polygon fill="#28121a" points="1600,575 1435,535 1478,662 1228,655 1282,802 1085,900 1600,900"/>
  <polygon fill="#3c1b27" points="1468,660 1228,655 1264,742 1392,708"/>
  <polygon fill="#331722" points="1425,900 1228,655 1262,802 1145,900"/>
  <polygon fill="#47202f" points="1348,795 1228,655 1265,745 1315,820"/>
  <!-- Esquirlas flotantes derechas -->
  <polygon fill="#351823" points="1365,482 1315,505 1345,522 1382,498"/>
  <polygon fill="#351823" points="1002,742 1022,786 1008,805 992,768"/>
</svg>`;

const SVG_ROCKS_FORE = `
<svg viewBox="0 0 1600 900" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
  <!-- Siluetas oscuras de primer plano en los 4 extremos -->
  <polygon fill="#0f0508" points="0,0 165,0 92,85 0,135"/>
  <polygon fill="#2b131c" points="135,0 165,0 92,85 78,74"/>
  <polygon fill="#0f0508" points="1600,0 1435,0 1508,88 1600,142"/>
  <polygon fill="#2b131c" points="1465,0 1435,0 1508,88 1522,76"/>
  <polygon fill="#0f0508" points="0,900 0,745 96,812 185,900"/>
  <polygon fill="#2b131c" points="0,745 18,758 96,812 155,900 132,900 82,824"/>
  <polygon fill="#0f0508" points="1600,900 1600,742 1502,815 1412,900"/>
  <polygon fill="#2b131c" points="1600,742 1582,756 1502,815 1445,900 1468,900 1516,826"/>
  <!-- Cuñas laterales medias -->
  <polygon fill="#110609" points="0,385 68,432 52,515 0,552"/>
  <polygon fill="#110609" points="1600,382 1532,428 1548,512 1600,548"/>
</svg>`;

// Facetas de rebote lumínico sobre las rocas (se encienden en Canvas cuando cada esquina descarga)
const ROCK_RIM_FLASHES = [
  // 0: Top-Left
  [
    [[0.06, 0.105], [0.153, 0.172], [0.228, 0.32], [0.172, 0.262]],
    [[0.153, 0.0], [0.234, 0.0], [0.19, 0.12], [0.174, 0.096]],
  ],
  // 1: Top-Right
  [
    [[0.934, 0.098], [0.834, 0.183], [0.761, 0.32], [0.822, 0.262]],
    [[0.84, 0.0], [0.76, 0.0], [0.807, 0.126], [0.826, 0.10]],
  ],
  // 2: Bottom-Left
  [
    [[0.084, 0.74], [0.238, 0.716], [0.217, 0.816], [0.134, 0.786]],
    [[0.16, 0.883], [0.238, 0.716], [0.216, 0.824], [0.182, 0.908]],
  ],
  // 3: Bottom-Right
  [
    [[0.918, 0.733], [0.768, 0.728], [0.79, 0.824], [0.87, 0.786]],
    [[0.842, 0.883], [0.768, 0.728], [0.79, 0.828], [0.822, 0.911]],
  ],
];

// ---------------------------------------------------------------------------
// 2. Definición vectorial de TODOS los rayos del perímetro (basados en el JPG)
// spine: [nx, ny, grosorBasePx, jitterNorm]
// ---------------------------------------------------------------------------

const BOLT_BLUEPRINTS = [
  // === 4 MEGA-RAYOS PRINCIPALES + RAMAS GRANDES (Magenta + sombra cel violeta) ===
  {
    kind: 'mega',
    corner: 0,
    offset: [-4, 5],
    spine: [
      [-0.01, 0.125, 34, 0],
      [0.038, 0.192, 24, 0.010],
      [0.066, 0.258, 19, 0.013],
      [0.108, 0.236, 13, 0.012],
      [0.138, 0.228, 11, 0.011],
      [0.168, 0.318, 6.5, 0.010],
      [0.212, 0.348, 3.5, 0.009],
      [0.252, 0.382, 0, 0.007],
    ],
    branchFrom: 3,
    branch: [
      [0.158, 0.268, 4.5, 0.010],
      [0.196, 0.275, 2.2, 0.010],
      [0.228, 0.305, 0, 0.008],
    ],
  },
  {
    kind: 'mega',
    corner: 0,
    offset: [-3, 4],
    spine: [
      [0.192, -0.01, 22, 0],
      [0.226, 0.045, 14, 0.009],
      [0.248, 0.096, 9, 0.010],
      [0.282, 0.104, 6, 0.010],
      [0.308, 0.152, 2.8, 0.008],
      [0.334, 0.196, 0, 0.006],
    ],
  },
  {
    kind: 'mega',
    corner: 1,
    offset: [4, 5],
    spine: [
      [0.985, -0.01, 36, 0],
      [0.928, 0.082, 24, 0.010],
      [0.886, 0.168, 18, 0.012],
      [0.842, 0.184, 13, 0.012],
      [0.808, 0.204, 10, 0.011],
      [0.775, 0.262, 5.5, 0.010],
      [0.722, 0.315, 0, 0.008],
    ],
    branchFrom: 2,
    branch: [
      [0.912, 0.00, 10, 0],
      [0.885, 0.068, 6, 0.008],
      [0.886, 0.168, 3, 0.006],
    ],
  },
  {
    kind: 'mega',
    corner: 2,
    offset: [4, 4],
    spine: [
      [0.082, 1.01, 34, 0],
      [0.126, 0.912, 21, 0.010],
      [0.158, 0.804, 14, 0.012],
      [0.198, 0.742, 9.5, 0.011],
      [0.236, 0.706, 4.8, 0.009],
      [0.274, 0.672, 0, 0.007],
    ],
    branchFrom: 2,
    branch: [
      [-0.01, 0.875, 13, 0],
      [0.052, 0.818, 8, 0.010],
      [0.092, 0.785, 6, 0.010],
      [0.158, 0.804, 4, 0.006],
    ],
  },
  {
    kind: 'mega',
    corner: 3,
    offset: [-4, 4],
    spine: [
      [1.01, 0.868, 34, 0],
      [0.942, 0.818, 22, 0.010],
      [0.874, 0.836, 16, 0.012],
      [0.842, 0.772, 10.5, 0.011],
      [0.804, 0.735, 5.5, 0.009],
      [0.758, 0.694, 0, 0.007],
    ],
    branchFrom: 2,
    branch: [
      [0.958, 0.955, 8, 0.008],
      [0.912, 0.892, 5, 0.009],
      [0.874, 0.836, 3, 0.006],
    ],
  },

  // === 9 RAYOS CARMESÍ / ROJOS AFILADOS EN TODO EL PERÍMETRO ===
  {
    kind: 'crimson',
    corner: 0,
    spine: [
      [-0.01, 0.342, 6, 0],
      [0.048, 0.368, 3.6, 0.008],
      [0.104, 0.398, 0, 0.007],
    ],
  },
  {
    kind: 'crimson',
    corner: 2,
    spine: [
      [-0.01, 0.585, 11, 0],
      [0.042, 0.576, 7.5, 0.009],
      [0.066, 0.594, 5.5, 0.010],
      [0.104, 0.575, 2.8, 0.008],
      [0.142, 0.560, 0, 0.007],
    ],
  },
  {
    kind: 'crimson',
    corner: 0,
    spine: [
      [0.346, 0.025, 4.2, 0],
      [0.358, 0.068, 2.5, 0.006],
      [0.372, 0.112, 0, 0.006],
    ],
  },
  {
    kind: 'crimson',
    corner: 1,
    spine: [
      [0.722, -0.01, 7.5, 0],
      [0.692, 0.056, 4.5, 0.008],
      [0.674, 0.088, 2.6, 0.008],
      [0.648, 0.136, 0, 0.007],
    ],
  },
  {
    kind: 'crimson',
    corner: 1,
    spine: [
      [1.01, 0.368, 12, 0],
      [0.952, 0.394, 7, 0.008],
      [0.902, 0.424, 0, 0.007],
    ],
  },
  {
    kind: 'crimson',
    corner: 3,
    spine: [
      [1.01, 0.598, 10, 0],
      [0.942, 0.584, 6.5, 0.009],
      [0.924, 0.556, 4.5, 0.010],
      [0.868, 0.550, 0, 0.008],
    ],
  },
  {
    kind: 'crimson',
    corner: 3,
    spine: [
      [0.962, 0.682, 6.5, 0],
      [0.892, 0.668, 4.2, 0.009],
      [0.874, 0.652, 2.8, 0.008],
      [0.816, 0.626, 0, 0.007],
    ],
  },
  {
    kind: 'crimson',
    corner: 2,
    spine: [
      [0.274, 1.01, 13, 0],
      [0.302, 0.935, 7.5, 0.009],
      [0.318, 0.892, 4, 0.008],
      [0.342, 0.846, 0, 0.007],
    ],
  },
  {
    kind: 'crimson',
    corner: 3,
    spine: [
      [0.822, 0.938, 10.5, 0],
      [0.786, 0.868, 6.2, 0.009],
      [0.752, 0.812, 3.0, 0.008],
      [0.720, 0.760, 0, 0.007],
    ],
  },

  // === 8 RAYOS CIAN ELÉCTRICOS EN LAS 4 ESQUINAS Y BORDES ===
  {
    kind: 'cyan',
    corner: 0,
    spine: [
      [0.140, -0.01, 6, 0],
      [0.165, 0.036, 3.5, 0.007],
      [0.190, 0.076, 0, 0.006],
    ],
  },
  {
    kind: 'cyan',
    corner: 1,
    spine: [
      [0.832, -0.01, 12, 0],
      [0.794, 0.048, 8, 0.009],
      [0.768, 0.088, 6, 0.009],
      [0.764, 0.116, 4.5, 0.009],
      [0.726, 0.178, 0, 0.007],
    ],
  },
  {
    kind: 'cyan',
    corner: 1,
    spine: [
      [0.985, 0.182, 5.5, 0],
      [0.938, 0.218, 3.2, 0.007],
      [0.892, 0.258, 0, 0.006],
    ],
  },
  {
    kind: 'cyan',
    corner: 1,
    spine: [
      [1.01, 0.326, 7.5, 0],
      [0.972, 0.340, 4.2, 0.006],
      [0.938, 0.354, 0, 0.006],
    ],
  },
  {
    kind: 'cyan',
    corner: 2,
    spine: [
      [0.018, 0.710, 5.5, 0],
      [0.056, 0.688, 6.5, 0.009],
      [0.082, 0.670, 5.5, 0.009],
      [0.096, 0.684, 4.2, 0.008],
      [0.148, 0.660, 0, 0.007],
    ],
  },
  {
    kind: 'cyan',
    corner: 2,
    spine: [
      [0.108, 1.01, 9, 0],
      [0.132, 0.915, 5.5, 0.008],
      [0.156, 0.818, 0, 0.007],
    ],
  },
  {
    kind: 'cyan',
    corner: 2,
    spine: [
      [0.204, 0.965, 5, 0],
      [0.228, 0.904, 3.8, 0.008],
      [0.270, 0.832, 0, 0.007],
    ],
  },
  {
    kind: 'cyan',
    corner: 3,
    spine: [
      [0.736, 1.01, 10, 0],
      [0.706, 0.938, 6.8, 0.008],
      [0.692, 0.900, 5.5, 0.009],
      [0.688, 0.876, 4.0, 0.008],
      [0.656, 0.816, 0, 0.007],
    ],
  },
];

// Construye un polígono cerrado de grosor variable a partir de nodos [x, y, width]
function buildTaperedPolygon(nodes) {
  const n = nodes.length;
  if (n < 2) return null;
  const left = [];
  const right = [];

  for (let i = 0; i < n; i++) {
    const [x, y, w] = nodes[i];
    if (w <= 0.2) {
      left.push([x, y]);
      right.push([x, y]);
      continue;
    }
    const prev = nodes[Math.max(0, i - 1)];
    const next = nodes[Math.min(n - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const nx = -dy;
    const ny = dx;
    const hw = w * 0.5;
    left.push([x + nx * hw, y + ny * hw]);
    right.push([x - nx * hw, y - ny * hw]);
  }

  const poly = left.slice();
  for (let i = right.length - 1; i >= 0; i--) {
    poly.push(right[i]);
  }
  return poly;
}

function fillPolygon(ctx, poly, ox = 0, oy = 0) {
  if (!poly || poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0][0] + ox, poly[0][1] + oy);
  for (let i = 1; i < poly.length; i++) {
    ctx.lineTo(poly[i][0] + ox, poly[i][1] + oy);
  }
  ctx.closePath();
  ctx.fill();
}

export class StageBackground {
  constructor({ root, getMode, getState }) {
    this.root = root;
    this.rocksBack = root?.querySelector('.stage-bg__rocks--back') || null;
    this.rocksMid = root?.querySelector('.stage-bg__rocks--mid') || null;
    this.rocksFore = root?.querySelector('.stage-bg__rocks--fore') || null;
    this.canvas = root?.querySelector('.stage-bg__canvas') || null;
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

    this.getMode = getMode || (() => 'idle');
    this.getState = getState || (() => ({
      mode: this.getMode(),
      speaking: false,
      x: this.w * 0.5,
      y: this.h * 0.5,
    }));

    this.active = false;
    this.svgMounted = false;
    this.raf = 0;
    this.lastFrame = 0;
    this.bootTime = performance.now();
    this.w = innerWidth;
    this.h = innerHeight;

    // Offscreen cache para la retícula estática del HUD (150+ trazos en 0.05ms)
    this.hudStatic = document.createElement('canvas');
    this.hudStaticCtx = this.hudStatic.getContext('2d');

    this.pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    this.shards = [];
    this.liveArcs = [];
    this.cornerEnergy = [0, 0, 0, 0];

    // Estado vivo de cada rayo vectorial
    this.bolts = BOLT_BLUEPRINTS.map((bp, idx) => ({
      ...bp,
      id: idx,
      phase: rand(0, Math.PI * 2),
      speed: rand(2.2, 4.4),
      surge: rand(0, 1),
      surgeCooldown: Math.floor(rand(4, 28)),
      flickerOff: 0,
      jitterCache: bp.spine.map(() => [0, 0]),
      branchJitter: (bp.branch || []).map(() => [0, 0]),
    }));

    // Estado vivo de los instrumentos del HUD
    this.hudTick = 0;
    this.bars = Array.from({ length: 14 }, () => rand(0.22, 0.88));
    this.barPeaks = this.bars.slice();
    this.wave = Array.from({ length: 28 }, (_, i) => Math.sin(i * 0.45) * 0.35);
    this.hexRows = [
      'SYS.SYNC // 0x8F4A [OK]',
      'NRL.LINK // 99.4%  LOCK',
      'VECT.BUS // 01.4ms CEL',
    ];
    this.nodeGrid = Array.from({ length: 36 }, () => Math.random() < 0.58);
    this.pktCount = 4096;
    this.radarBlips = [
      { a: 0.65, r: 0.48 },
      { a: 2.15, r: 0.74 },
      { a: 3.85, r: 0.62 },
      { a: 5.10, r: 0.36 },
    ];

    this.mountRockLayers();
    this.tick = this.tick.bind(this);
  }

  mountRockLayers() {
    if (this.svgMounted) return;
    if (this.rocksBack) this.rocksBack.innerHTML = SVG_ROCKS_BACK;
    if (this.rocksMid) this.rocksMid.innerHTML = SVG_ROCKS_MID;
    if (this.rocksFore) this.rocksFore.innerHTML = SVG_ROCKS_FORE;
    this.svgMounted = true;
  }

  setActive(on) {
    const wantsStage = Boolean(on);
    if (!wantsStage) {
      if (this.active) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.active = false;
      }
      this.clearCanvas();
      this.resetTransforms();
      return;
    }

    this.mountRockLayers();
    this.resize(innerWidth, innerHeight);

    // Si el usuario tiene movimiento reducido, renderizamos 1 fotograma vectorial estático nítido
    if (reducedMotion.matches) {
      if (this.active) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.active = false;
      }
      this.resetTransforms();
      this.renderFrame(performance.now(), 0.066, true);
      return;
    }

    if (this.active) return;
    this.active = true;
    this.seedShards();
    this.lastFrame = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  resetTransforms() {
    if (this.rocksBack) this.rocksBack.style.transform = '';
    if (this.rocksMid) this.rocksMid.style.transform = '';
    if (this.rocksFore) this.rocksFore.style.transform = '';
  }

  clearCanvas() {
    if (this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  resize(w, h) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    if (!this.canvas) return;
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.hudStatic.width = this.w;
    this.hudStatic.height = this.h;
    this.buildStaticHud();
    if (!this.active && reducedMotion.matches) {
      this.renderFrame(performance.now(), 0.066, true);
    }
  }

  onPointer(x, y) {
    if (!this.active) return;
    this.pointer.tx = ((x / this.w) - 0.5) * 2;
    this.pointer.ty = ((y / this.h) - 0.5) * 2;
  }

  seedShards() {
    this.shards = Array.from({ length: 28 }, () => this.makeShard(true));
    this.liveArcs = [];
  }

  makeShard(initial = false) {
    const fromLeft = Math.random() < 0.5;
    const edgeBand = rand(0.02, 0.30);
    const x = (fromLeft ? edgeBand : 1 - edgeBand) * this.w;
    const y = initial ? rand(0.06, 0.94) * this.h : rand(0.12, 0.94) * this.h;
    const inward = fromLeft ? 1 : -1;
    return {
      x,
      y,
      vx: inward * rand(12, 38),
      vy: rand(-34, 16),
      size: rand(3, 9),
      angle: rand(0, Math.PI * 2),
      spin: rand(-2.4, 2.4),
      alpha: rand(0.45, 0.92),
      life: initial ? rand(0.05, 0.95) : 0,
      maxLife: rand(1.8, 4.4),
      color: pick(SHARD_COLORS),
      kind: Math.random() < 0.42 ? 'diamond' : 'tri',
    };
  }

  spawnForkArc(x0, y0, corner, hot) {
    if (this.liveArcs.length >= 10) return;
    const dirX = corner === 0 || corner === 2 ? 1 : -1;
    const dirY = corner === 0 || corner === 1 ? 1 : -1;
    const lenX = dirX * rand(0.04, 0.11) * this.w;
    const lenY = dirY * rand(-0.04, 0.09) * this.h;
    const steps = hot ? 6 : 5;
    const pts = [[x0, y0]];
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const spread = (1 - Math.abs(t - 0.5)) * (hot ? 28 : 19);
      pts.push([
        x0 + lenX * t + rand(-spread, spread),
        y0 + lenY * t + rand(-spread, spread),
      ]);
    }
    pts.push([x0 + lenX, y0 + lenY]);
    this.liveArcs.push({
      pts,
      color: pick(hot ? ['#00e5ff', '#ff1b6b', '#ffffff'] : ['#ff1b6b', '#00e5ff', '#ff163c']),
      framesLeft: hot ? 3 : 2,
      width: hot ? 2.4 : 1.7,
    });
  }

  // -------------------------------------------------------------------------
  // 3. Pre-cache del marco HUD estático (alta densidad, 0 costo por frame)
  // -------------------------------------------------------------------------
  buildStaticHud() {
    const ctx = this.hudStaticCtx;
    if (!ctx) return;
    const w = this.w;
    const h = this.h;
    const s = Math.min(w, h) / 900; // factor de escala respecto a 1600x900

    ctx.clearRect(0, 0, w, h);

    const GREEN = '#3ee646';
    const GREEN_DIM = 'rgba(62, 230, 70, 0.34)';
    const GREEN_FAINT = 'rgba(62, 230, 70, 0.14)';
    const GREEN_PANEL = 'rgba(18, 48, 22, 0.22)';

    const drawCornerL = (x, y, dx, dy, len, thick = 2) => {
      ctx.strokeStyle = GREEN;
      ctx.lineWidth = thick;
      ctx.beginPath();
      ctx.moveTo(x, y + dy * len);
      ctx.lineTo(x, y);
      ctx.lineTo(x + dx * len, y);
      ctx.stroke();
    };

    const drawCross = (x, y, r, alpha = 0.7) => {
      ctx.save();
      ctx.strokeStyle = GREEN;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      ctx.moveTo(x, y - r);
      ctx.lineTo(x, y + r);
      ctx.stroke();
      ctx.restore();
    };

    const drawHazardStripes = (x, y, bw, bh, count = 10) => {
      ctx.save();
      ctx.fillStyle = GREEN;
      ctx.globalAlpha = 0.78;
      const step = bw / count;
      const slant = bh * 0.65;
      for (let i = 0; i < count; i++) {
        const sx = x + i * step;
        ctx.beginPath();
        ctx.moveTo(sx, y + bh);
        ctx.lineTo(sx + step * 0.48, y + bh);
        ctx.lineTo(sx + step * 0.48 + slant, y);
        ctx.lineTo(sx + slant, y);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };

    const drawVerticalChevrons = (x, y, bw, bh, count = 7, dir = 1) => {
      ctx.save();
      ctx.strokeStyle = GREEN;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.6;
      const step = bh / count;
      for (let i = 0; i < count; i++) {
        const sy = y + i * step;
        ctx.beginPath();
        ctx.moveTo(x, sy);
        ctx.lineTo(x + bw * dir, sy + step * 0.55);
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawChamferBox = (x, y, bw, bh, cut = 9) => {
      ctx.save();
      ctx.fillStyle = GREEN_PANEL;
      ctx.strokeStyle = GREEN;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + cut, y);
      ctx.lineTo(x + bw, y);
      ctx.lineTo(x + bw, y + bh - cut);
      ctx.lineTo(x + bw - cut, y + bh);
      ctx.lineTo(x, y + bh);
      ctx.lineTo(x, y + cut);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Acentos en esquinas
      ctx.strokeStyle = '#8aff94';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + cut + 8);
      ctx.lineTo(x, y + cut);
      ctx.lineTo(x + cut, y);
      ctx.lineTo(x + cut + 10, y);
      ctx.moveTo(x + bw - cut - 10, y + bh);
      ctx.lineTo(x + bw - cut, y + bh);
      ctx.lineTo(x + bw, y + bh - cut);
      ctx.lineTo(x + bw, y + bh - cut - 8);
      ctx.stroke();
      ctx.restore();
    };

    // 1. Escuadras L exteriores (idénticas a las 4 esquinas del JPG + doble marco)
    const padX = Math.round(w * 0.018);
    const padY = Math.round(h * 0.032);
    const cLen = Math.round(22 * s);
    drawCornerL(padX, padY, 1, 1, cLen, 2.2);
    drawCornerL(w - padX, padY, -1, 1, cLen, 2.2);
    drawCornerL(padX, h - padY, 1, -1, cLen, 2.2);
    drawCornerL(w - padX, h - padY, -1, -1, cLen, 2.2);

    // Sub-escuadras interiores finas
    ctx.globalAlpha = 0.45;
    drawCornerL(padX + 8, padY + 8, 1, 1, Math.round(11 * s), 1.2);
    drawCornerL(w - padX - 8, padY + 8, -1, 1, Math.round(11 * s), 1.2);
    drawCornerL(padX + 8, h - padY - 8, 1, -1, Math.round(11 * s), 1.2);
    drawCornerL(w - padX - 8, h - padY - 8, -1, -1, Math.round(11 * s), 1.2);
    ctx.globalAlpha = 1;

    // 2. Bloques de franjas diagonales tácticas (/////////) como en el JPG + refuerzos
    drawHazardStripes(w * 0.052, padY - 2, w * 0.042, Math.max(5, 6 * s), 10);
    drawHazardStripes(w * 0.905, padY - 2, w * 0.042, Math.max(5, 6 * s), 10);
    drawHazardStripes(w * 0.648, h - padY - 4, w * 0.044, Math.max(5, 6 * s), 9);
    drawHazardStripes(w * 0.308, h - padY - 4, w * 0.044, Math.max(5, 6 * s), 9);

    // 3. Reglas horizontales superior e inferior (brújula azimutal y bus de horizonte)
    const topBarY = Math.round(h * 0.036);
    const botBarY = Math.round(h * 0.962);
    const barL = Math.round(w * 0.382);
    const barR = Math.round(w * 0.618);

    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 1.6;
    // Barra superior con topes y cruz central (del JPG)
    ctx.beginPath();
    ctx.moveTo(barL, topBarY + 7);
    ctx.lineTo(barL, topBarY);
    ctx.lineTo(barR, topBarY);
    ctx.lineTo(barR, topBarY + 7);
    ctx.moveTo(w * 0.5, 0);
    ctx.lineTo(w * 0.5, topBarY + 8 * s);
    ctx.stroke();

    // Barra inferior con topes y cruz central (del JPG)
    ctx.beginPath();
    ctx.moveTo(barL, botBarY - 7);
    ctx.lineTo(barL, botBarY);
    ctx.lineTo(barR, botBarY);
    ctx.lineTo(barR, botBarY - 7);
    ctx.moveTo(w * 0.5, h);
    ctx.lineTo(w * 0.5, botBarY - 8 * s);
    ctx.stroke();

    // Graduaciones finas en barra inferior
    ctx.strokeStyle = GREEN_DIM;
    ctx.lineWidth = 1.1;
    const ticks = 32;
    for (let i = 1; i < ticks; i++) {
      const tx = barL + ((barR - barL) * i) / ticks;
      const th = i % 4 === 0 ? 7 : 3.5;
      ctx.beginPath();
      ctx.moveTo(tx, botBarY);
      ctx.lineTo(tx, botBarY - th);
      ctx.stroke();
    }

    // 4. Rieles verticales izquierdo y derecho (escalas de altitud y potencia del JPG ampliadas)
    const railTop = Math.round(h * 0.225);
    const railBot = Math.round(h * 0.775);
    const leftX = Math.round(w * 0.036);
    const rightX = Math.round(w * 0.964);

    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 1.6;
    // Riel izquierdo con quiebre angular y cruz de horizonte
    ctx.beginPath();
    ctx.moveTo(w * 0.018, railTop - 12);
    ctx.lineTo(leftX, railTop);
    ctx.lineTo(leftX, h * 0.43);
    ctx.moveTo(leftX, h * 0.57);
    ctx.lineTo(leftX, railBot);
    ctx.lineTo(w * 0.026, railBot);
    // Cruz central izquierda
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w * 0.045, h * 0.5);
    ctx.moveTo(w * 0.022, h * 0.455);
    ctx.lineTo(w * 0.022, h * 0.545);
    ctx.moveTo(w * 0.146, h * 0.5);
    ctx.lineTo(w * 0.166, h * 0.5);
    ctx.stroke();

    // Riel derecho simétrico
    ctx.beginPath();
    ctx.moveTo(w * 0.982, railTop - 12);
    ctx.lineTo(rightX, railTop);
    ctx.lineTo(rightX, h * 0.43);
    ctx.moveTo(rightX, h * 0.57);
    ctx.lineTo(rightX, railBot);
    ctx.lineTo(w * 0.974, railBot);
    // Cruz central derecha
    ctx.moveTo(w, h * 0.5);
    ctx.lineTo(w * 0.955, h * 0.5);
    ctx.moveTo(w * 0.978, h * 0.455);
    ctx.lineTo(w * 0.978, h * 0.545);
    ctx.moveTo(w * 0.834, h * 0.5);
    ctx.lineTo(w * 0.854, h * 0.5);
    ctx.stroke();

    // Graduaciones en ambos rieles verticales + chevrons diagonales del JPG
    ctx.strokeStyle = GREEN_DIM;
    ctx.lineWidth = 1.1;
    const vSteps = 26;
    for (let i = 0; i <= vSteps; i++) {
      const ty = railTop + ((railBot - railTop) * i) / vSteps;
      if (ty > h * 0.435 && ty < h * 0.565) continue;
      const len = i % 5 === 0 ? 10 : 5;
      ctx.beginPath();
      ctx.moveTo(leftX, ty);
      ctx.lineTo(leftX + len, ty);
      ctx.moveTo(rightX, ty);
      ctx.lineTo(rightX - len, ty);
      ctx.stroke();
    }
    drawVerticalChevrons(w * 0.019, h * 0.30, 7 * s, h * 0.065, 6, 1);
    drawVerticalChevrons(w * 0.019, h * 0.635, 7 * s, h * 0.065, 6, 1);
    drawVerticalChevrons(w * 0.981, h * 0.30, 7 * s, h * 0.065, 6, -1);
    drawVerticalChevrons(w * 0.981, h * 0.635, 7 * s, h * 0.065, 6, -1);

    // 5. Cajas de módulos HUD (ampliando las 4 cajas verdes del JPG + sub-paneles)
    // Top-Left: Osciloscopio + espectro
    drawChamferBox(w * 0.165, h * 0.034, w * 0.165, h * 0.096, 8);
    // Top-Right: Telemetría neuronal + stream hex
    drawChamferBox(w * 0.670, h * 0.034, w * 0.175, h * 0.102, 8);
    // Bottom-Left: Matriz de paquetes / nodos
    drawChamferBox(w * 0.165, h * 0.878, w * 0.165, h * 0.090, 8);
    // Bottom-Right: Banco de capacitores HV + reloj táctico
    drawChamferBox(w * 0.670, h * 0.878, w * 0.175, h * 0.090, 8);

    // Sub-cajas laterales delgadas (telemetría de flanco, separadas del riel deslizante)
    drawChamferBox(w * 0.080, h * 0.442, w * 0.062, h * 0.116, 6);
    drawChamferBox(w * 0.858, h * 0.442, w * 0.062, h * 0.116, 6);

    // Líneas guía diagonales de cabina conectando módulos al perímetro
    ctx.strokeStyle = GREEN_DIM;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    // TL guide
    ctx.moveTo(w * 0.115, h * 0.132);
    ctx.lineTo(w * 0.148, h * 0.132);
    ctx.lineTo(w * 0.165, h * 0.105);
    // TR guide
    ctx.moveTo(w * 0.845, h * 0.105);
    ctx.lineTo(w * 0.868, h * 0.132);
    ctx.lineTo(w * 0.905, h * 0.132);
    // BL guide
    ctx.moveTo(w * 0.115, h * 0.885);
    ctx.lineTo(w * 0.148, h * 0.885);
    ctx.lineTo(w * 0.165, h * 0.912);
    // BR guide
    ctx.moveTo(w * 0.845, h * 0.912);
    ctx.lineTo(w * 0.868, h * 0.885);
    ctx.lineTo(w * 0.905, h * 0.885);
    ctx.stroke();

    // Cruces fiduciales (+) repartidas por la cabina
    drawCross(w * 0.950, h * 0.075, 5 * s, 0.75);
    drawCross(w * 0.936, h * 0.896, 8 * s, 0.85);
    drawCross(w * 0.142, h * 0.215, 4 * s, 0.42);
    drawCross(w * 0.858, h * 0.215, 4 * s, 0.42);
    drawCross(w * 0.142, h * 0.785, 4 * s, 0.42);
    drawCross(w * 0.858, h * 0.785, 4 * s, 0.42);
    drawCross(w * 0.356, h * 0.082, 4 * s, 0.45);
    drawCross(w * 0.644, h * 0.082, 4 * s, 0.45);

    // Anillo central sutil detrás de Capri (no compite con el sprite, la integra al HUD)
    const cx = w * 0.5;
    const cy = h * 0.52;
    const cr = Math.min(w, h) * 0.33;
    ctx.save();
    ctx.strokeStyle = GREEN_FAINT;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([6, 10]);
    ctx.beginPath();
    ctx.arc(cx, cy, cr, -0.55, 0.55);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, cr, Math.PI - 0.55, Math.PI + 0.55);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4 marcas de encuadre sutiles alrededor de la zona central de Capri
    const bx = cr * 0.92;
    const by = cr * 0.78;
    ctx.strokeStyle = 'rgba(62, 230, 70, 0.20)';
    ctx.lineWidth = 1.3;
    const bl = 14 * s;
    [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].forEach(([sx, sy]) => {
      const px = cx + sx * bx;
      const py = cy + sy * by;
      ctx.beginPath();
      ctx.moveTo(px, py - sy * bl);
      ctx.lineTo(px, py);
      ctx.lineTo(px - sx * bl, py);
      ctx.stroke();
    });
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 4. Loop principal (15 fps cel-shaded)
  // -------------------------------------------------------------------------
  tick(now) {
    if (!this.active) return;
    this.raf = requestAnimationFrame(this.tick);

    if (reducedMotion.matches) {
      this.setActive(true);
      return;
    }

    if (this.lastFrame && now - this.lastFrame < FRAME_MS) return;
    const dt = this.lastFrame ? Math.min(0.18, (now - this.lastFrame) / 1000) : FRAME_MS / 1000;
    this.lastFrame = now;

    this.renderFrame(now, dt, false);
  }

  renderFrame(now, dt, isStatic = false) {
    const state = this.getState();
    const mode = state.mode || this.getMode();
    const hot = mode === 'alert' || mode === 'work';
    const activeVoice = Boolean(state.speaking);
    const speedMul = hot ? 1.65 : activeVoice ? 1.25 : 1;

    // 1. Parallax 3D real en las 3 capas SVG de rocas (solo transform GPU)
    if (!isStatic) {
      this.pointer.x += (this.pointer.tx - this.pointer.x) * 0.15;
      this.pointer.y += (this.pointer.ty - this.pointer.y) * 0.15;
      const bx = Math.cos(now * 0.00055) * 3.5 - this.pointer.x * 6;
      const by = Math.sin(now * 0.00065) * 2.5 - this.pointer.y * 4;

      // Micro-temblor cuando hay sobrecarga eléctrica en esquinas
      const maxEnergy = Math.max(...this.cornerEnergy);
      const tremorX = maxEnergy > 0.72 ? rand(-1.6, 1.6) : 0;
      const tremorY = maxEnergy > 0.72 ? rand(-1.2, 1.2) : 0;

      if (this.rocksBack) {
        this.rocksBack.style.transform = `translate3d(${(bx * 0.45).toFixed(2)}px, ${(by * 0.45).toFixed(2)}px, 0)`;
      }
      if (this.rocksMid) {
        this.rocksMid.style.transform = `translate3d(${(bx * 0.95 + tremorX).toFixed(2)}px, ${(by * 0.95 + tremorY).toFixed(2)}px, 0)`;
      }
      if (this.rocksFore) {
        this.rocksFore.style.transform = `translate3d(${(bx * 1.45 - tremorX * 0.5).toFixed(2)}px, ${(by * 1.45 - tremorY * 0.5).toFixed(2)}px, 0)`;
      }
    }

    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.w, this.h);

    // Decaimiento de energía por esquina
    for (let c = 0; c < 4; c++) {
      this.cornerEnergy[c] = isStatic ? 0.35 : Math.max(0.12, this.cornerEnergy[c] * 0.80);
    }

    // 2. Actualizar y dibujar TODOS los rayos vectoriales + sus rebotes de luz en las rocas
    this.drawAllBolts(ctx, now, dt, hot, activeVoice, isStatic);

    // 3. Esquirlas geométricas cel-shaded flotando desde los rayos hacia el centro
    if (!isStatic) {
      this.drawFloatingShards(ctx, dt, speedMul);
    }

    // 4. Estampar marco HUD estático pre-cacheado (0.05 ms) + instrumentos dinámicos vivos
    ctx.drawImage(this.hudStatic, 0, 0);
    this.updateHudState(hot, activeVoice, isStatic);
    this.drawDynamicHud(ctx, now, state, hot, activeVoice);
  }

  // -------------------------------------------------------------------------
  // 5. Renderizado de los 22 rayos vectoriales animados + rebote en rocas
  // -------------------------------------------------------------------------
  drawAllBolts(ctx, now, dt, hot, activeVoice, isStatic) {
    const w = this.w;
    const h = this.h;
    const scale = Math.min(w, h) / 900;

    // Primero actualizamos el estado de descarga de cada rayo para calcular la luz de rebote en rocas
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i];
      if (isStatic) {
        b.surge = 0.25;
        b.flickerOff = 0;
        continue;
      }

      b.phase += dt * b.speed * (hot ? 1.65 : 1);
      b.surgeCooldown--;

      if (b.surgeCooldown <= 0) {
        b.surge = 1;
        b.surgeCooldown = Math.floor(rand(hot ? 6 : 12, hot ? 26 : 52));
        // Parpadeo anime de 1 fotograma justo antes/durante re-impactos intensos
        if (Math.random() < (hot ? 0.38 : 0.22)) {
          b.flickerOff = 1;
        }
        // Lanzar rama eléctrica viva desde un codo intermedio del rayo
        const midNode = b.spine[Math.min(b.spine.length - 2, Math.max(1, Math.floor(b.spine.length * 0.55)))];
        if (midNode && Math.random() < (b.kind === 'mega' ? 0.82 : 0.40)) {
          this.spawnForkArc(midNode[0] * w, midNode[1] * h, b.corner, hot);
        }
      } else {
        b.surge = Math.max(0, b.surge - dt * (hot ? 3.8 : 2.8));
      }

      // Crepitación cel-shaded de los vértices del rayo
      const jitterChance = b.surge > 0.35 || hot ? 0.85 : 0.45;
      if (Math.random() < jitterChance) {
        const ampMul = 0.65 + b.surge * 0.95 + (hot ? 0.35 : 0) + (activeVoice ? 0.2 : 0);
        for (let k = 1; k < b.spine.length; k++) {
          const j = b.spine[k][3] * ampMul;
          b.jitterCache[k][0] = rand(-j, j) * w;
          b.jitterCache[k][1] = rand(-j, j) * h;
        }
        if (b.branch) {
          for (let k = 0; k < b.branch.length; k++) {
            const j = b.branch[k][3] * ampMul;
            b.branchJitter[k][0] = rand(-j, j) * w;
            b.branchJitter[k][1] = rand(-j, j) * h;
          }
        }
      }

      const energyContribution = (b.kind === 'mega' ? 0.42 : 0.20) + b.surge * 0.65;
      this.cornerEnergy[b.corner] = Math.min(1, Math.max(this.cornerEnergy[b.corner], energyContribution));
    }

    // Rebote lumínico cel-shaded sobre las aristas de las rocas cuando los rayos descargan
    for (let c = 0; c < 4; c++) {
      const e = this.cornerEnergy[c];
      if (e <= 0.16) continue;
      ctx.save();
      ctx.fillStyle = hot && c % 2 === 1 ? '#00c8ff' : '#ff1c6b';
      ctx.globalAlpha = Math.min(0.46, (e - 0.14) * 0.52);
      const facets = ROCK_RIM_FLASHES[c];
      for (let f = 0; f < facets.length; f++) {
        const pts = facets[f];
        ctx.beginPath();
        ctx.moveTo(pts[0][0] * w, pts[0][1] * h);
        for (let p = 1; p < pts.length; p++) {
          ctx.lineTo(pts[p][0] * w, pts[p][1] * h);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Dibujar cada rayo vectorial (sombra cromática -> cuerpo -> núcleo incandescente)
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i];
      if (b.flickerOff > 0) {
        b.flickerOff--;
        // En el frame de colapso queda un filamento eléctrico ultrafino
        this.drawBoltFilament(ctx, b, w, h);
        continue;
      }

      const breathe = 0.88 + Math.sin(b.phase) * 0.14 + b.surge * 0.42;
      const nodes = b.spine.map((pt, idx) => [
        pt[0] * w + b.jitterCache[idx][0],
        pt[1] * h + b.jitterCache[idx][1],
        pt[2] * scale * breathe,
      ]);
      const poly = buildTaperedPolygon(nodes);

      let branchPoly = null;
      if (b.branch) {
        const bNodes = b.branch.map((pt, idx) => [
          pt[0] * w + b.branchJitter[idx][0],
          pt[1] * h + b.branchJitter[idx][1],
          pt[2] * scale * breathe,
        ]);
        if (b.branchFrom != null && nodes[b.branchFrom] && b.branch[0][2] < 8) {
          bNodes.unshift([nodes[b.branchFrom][0], nodes[b.branchFrom][1], nodes[b.branchFrom][2] * 0.55]);
        }
        branchPoly = buildTaperedPolygon(bNodes);
      }

      ctx.save();
      if (b.kind === 'mega') {
        // 1) Sombra cel-shaded violeta desplazada (sello visual idéntico al JPG)
        const ox = (b.offset ? b.offset[0] : 4) * scale * (1 + b.surge * 0.45);
        const oy = (b.offset ? b.offset[1] : 4) * scale * (1 + b.surge * 0.45);
        ctx.fillStyle = b.surge > 0.55 && hot ? '#00d8ff' : '#8c2eff';
        ctx.globalAlpha = 0.92;
        fillPolygon(ctx, poly, ox, oy);
        if (branchPoly) fillPolygon(ctx, branchPoly, ox * 0.75, oy * 0.75);

        // 2) Cuerpo principal rosa/magenta eléctrico
        ctx.fillStyle = b.surge > 0.6 ? '#ff2e7e' : '#ff1968';
        ctx.globalAlpha = 1;
        fillPolygon(ctx, poly, 0, 0);
        if (branchPoly) fillPolygon(ctx, branchPoly, 0, 0);

        // 3) Núcleo blanco-rosado durante pulsos de descarga
        if (b.surge > 0.28) {
          const coreNodes = nodes.map(([nx, ny, nw]) => [nx, ny, nw * (0.28 + b.surge * 0.24)]);
          const corePoly = buildTaperedPolygon(coreNodes);
          ctx.fillStyle = b.surge > 0.68 ? '#ffffff' : '#ffb8d6';
          ctx.globalAlpha = Math.min(0.95, b.surge * 1.05);
          fillPolygon(ctx, corePoly, 0, 0);
        }
      } else if (b.kind === 'crimson') {
        // Sombra profunda + cuerpo carmesí afilado + filamento brillante en descarga
        ctx.fillStyle = '#6e0722';
        fillPolygon(ctx, poly, 2 * scale, 2.5 * scale);
        ctx.fillStyle = b.surge > 0.5 ? '#ff2e4c' : '#ff1236';
        fillPolygon(ctx, poly, 0, 0);
        if (b.surge > 0.35) {
          const corePoly = buildTaperedPolygon(nodes.map(([nx, ny, nw]) => [nx, ny, nw * 0.36]));
          ctx.fillStyle = '#ffd1d9';
          ctx.globalAlpha = b.surge * 0.9;
          fillPolygon(ctx, corePoly, 0, 0);
        }
      } else {
        // Cian eléctrico: sombra azul profundo + cuerpo cian brillante + núcleo blanco
        ctx.fillStyle = '#064e78';
        fillPolygon(ctx, poly, -2 * scale, 2.5 * scale);
        ctx.fillStyle = b.surge > 0.45 ? '#5cf4ff' : '#00dcff';
        fillPolygon(ctx, poly, 0, 0);
        if (b.surge > 0.3) {
          const corePoly = buildTaperedPolygon(nodes.map(([nx, ny, nw]) => [nx, ny, nw * 0.40]));
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = b.surge * 0.92;
          fillPolygon(ctx, corePoly, 0, 0);
        }
      }
      ctx.restore();
    }

    // Arcos secundarios bifurcados que saltan desde los codos de los rayos
    for (let i = this.liveArcs.length - 1; i >= 0; i--) {
      const a = this.liveArcs[i];
      ctx.save();
      ctx.strokeStyle = a.color;
      ctx.lineWidth = a.width * scale;
      ctx.lineJoin = 'miter';
      ctx.globalAlpha = a.framesLeft === 1 ? 0.52 : 0.92;
      ctx.beginPath();
      for (let p = 0; p < a.pts.length; p++) {
        if (p === 0) ctx.moveTo(a.pts[p][0], a.pts[p][1]);
        else ctx.lineTo(a.pts[p][0], a.pts[p][1]);
      }
      ctx.stroke();
      ctx.restore();
      if (!isStatic) {
        a.framesLeft--;
        if (a.framesLeft <= 0) this.liveArcs.splice(i, 1);
      }
    }
  }

  drawBoltFilament(ctx, b, w, h) {
    ctx.save();
    ctx.strokeStyle = b.kind === 'cyan' ? '#ffffff' : '#ff9ec4';
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    for (let k = 0; k < b.spine.length; k++) {
      const x = b.spine[k][0] * w + b.jitterCache[k][0];
      const y = b.spine[k][1] * h + b.jitterCache[k][1];
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawFloatingShards(ctx, dt, speedMul) {
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i];
      s.life += dt * speedMul;
      if (s.life >= s.maxLife) {
        this.shards[i] = this.makeShard(false);
        continue;
      }
      s.x += s.vx * dt * speedMul;
      s.y += s.vy * dt * speedMul;
      s.angle += s.spin * dt;

      const progress = s.life / s.maxLife;
      const fade = progress < 0.18 ? progress / 0.18 : (1 - progress) / 0.82;
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.alpha * fade);
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      if (s.kind === 'diamond') {
        ctx.moveTo(0, -s.size);
        ctx.lineTo(s.size * 0.55, 0);
        ctx.lineTo(0, s.size);
        ctx.lineTo(-s.size * 0.55, 0);
      } else {
        ctx.moveTo(0, -s.size);
        ctx.lineTo(s.size * 0.78, s.size * 0.68);
        ctx.lineTo(-s.size * 0.65, s.size * 0.42);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // -------------------------------------------------------------------------
  // 6. Instrumentos dinámicos del HUD táctico de alta densidad
  // -------------------------------------------------------------------------
  updateHudState(hot, activeVoice, isStatic) {
    if (isStatic) return;
    this.hudTick++;

    // Onda de osciloscopio en vivo (reacciona a la voz de Capri y a sobrecargas)
    const waveAmp = activeVoice ? 0.92 : hot ? 0.75 : 0.36;
    this.wave.shift();
    this.wave.push(
      Math.sin(this.hudTick * 0.45) * waveAmp * 0.65 + rand(-waveAmp, waveAmp) * 0.55
    );

    // Barras de espectro con retención de pico (peak-hold)
    for (let i = 0; i < this.bars.length; i++) {
      const target = activeVoice || hot ? rand(0.25, 1.0) : rand(0.12, 0.78);
      this.bars[i] = this.bars[i] * 0.52 + target * 0.48;
      if (this.bars[i] > this.barPeaks[i]) {
        this.barPeaks[i] = this.bars[i];
      } else {
        this.barPeaks[i] = Math.max(this.bars[i], this.barPeaks[i] - 0.035);
      }
    }

    // Stream hexadecimal y matriz de nodos cada 4 frames cel
    if (this.hudTick % 4 === 0) {
      const op = pick(HEX_OPS);
      const hex = Math.floor(rand(4096, 65535)).toString(16).toUpperCase();
      const load = (hot ? rand(94, 99.9) : rand(86, 98.4)).toFixed(1);
      const lat = (hot ? rand(0.6, 1.4) : rand(1.1, 2.4)).toFixed(1);
      this.hexRows[0] = `SYS.${op} // 0x${hex}`;
      this.hexRows[1] = `NRL.SYNC // ${load}% [${hot ? 'OVR' : 'OK'}]`;
      this.hexRows[2] = `BUS.TIME // 0${lat}ms CEL`;

      this.pktCount = (this.pktCount + Math.floor(rand(12, 84))) % 99999;
      for (let k = 0; k < 5; k++) {
        const idx = Math.floor(Math.random() * this.nodeGrid.length);
        this.nodeGrid[idx] = !this.nodeGrid[idx];
      }
    }
  }

  drawDynamicHud(ctx, now, state, hot, activeVoice) {
    const w = this.w;
    const h = this.h;
    const s = Math.min(w, h) / 900;
    const mode = state?.mode || this.getMode() || 'idle';

    const PRIMARY = hot ? '#00e5ff' : '#3ee646';
    const ACCENT = hot ? '#ff1b6b' : activeVoice ? '#00e5ff' : '#8aff94';
    const WARN = '#ff1b6b';

    ctx.save();
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.textBaseline = 'alphabetic';

    // --- A) Brújula azimutal superior desplazable (Top-Center Compass Tape) ---
    const barL = w * 0.388;
    const barR = w * 0.612;
    const barW = barR - barL;
    const topY = Math.round(h * 0.036);
    const targetNormX = typeof state.x === 'number' ? state.x / Math.max(1, w) : 0.5;
    const heading = ((targetNormX - 0.5) * 90 + this.pointer.x * 24 + 360) % 360;

    ctx.save();
    ctx.beginPath();
    ctx.rect(barL, topY, barW, 28 * s);
    ctx.clip();

    ctx.strokeStyle = PRIMARY;
    ctx.fillStyle = PRIMARY;
    ctx.lineWidth = 1.2;
    const degSpan = 90;
    const pxPerDeg = barW / degSpan;
    const startDeg = Math.floor(heading - degSpan / 2);
    for (let d = startDeg; d <= startDeg + degSpan; d++) {
      const normD = ((d % 360) + 360) % 360;
      if (normD % 5 !== 0) continue;
      const px = w * 0.5 + (d - heading) * pxPerDeg;
      const major = normD % 15 === 0;
      ctx.globalAlpha = major ? 0.85 : 0.42;
      ctx.beginPath();
      ctx.moveTo(px, topY);
      ctx.lineTo(px, topY + (major ? 9 : 5) * s);
      ctx.stroke();
      if (major) {
        const lbl = String(normD).padStart(3, '0');
        ctx.fillText(lbl, px - 10, topY + 20 * s);
      }
    }
    ctx.restore();

    // Indicador triangular de bloqueo superior + texto HDG
    ctx.fillStyle = ACCENT;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, topY + 23 * s);
    ctx.lineTo(w * 0.5 - 5, topY + 30 * s);
    ctx.lineTo(w * 0.5 + 5, topY + 30 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = PRIMARY;
    ctx.globalAlpha = 0.82;
    const hdgText = `HDG ${String(Math.round(heading)).padStart(3, '0')}° // ${hot ? 'TRK:OVERDRIVE' : 'TRK:CAPRI'}`;
    ctx.fillText(hdgText, Math.round(w * 0.5 - 66), Math.round(topY + 43 * s));

    // --- B) Mirilla táctica giratoria doble (Top-Left Reticle del JPG en ~7.8%, 13.4%) ---
    this.drawTacticalReticle(ctx, w * 0.078, h * 0.136, 26 * s, now, PRIMARY, ACCENT, true);
    ctx.fillStyle = PRIMARY;
    ctx.globalAlpha = 0.72;
    const azVal = (this.pointer.x * 18).toFixed(1);
    ctx.fillText(`AZ ${azVal >= 0 ? '+' : ''}${azVal}°`, Math.round(w * 0.048), Math.round(h * 0.205));

    // --- C) Bahía Top-Left: Osciloscopio en vivo + Analizador de Espectro 14 bandas ---
    const tlX = Math.round(w * 0.165);
    const tlY = Math.round(h * 0.034);
    const tlW = Math.round(w * 0.165);
    const tlH = Math.round(h * 0.096);

    ctx.fillStyle = PRIMARY;
    ctx.globalAlpha = 0.86;
    ctx.fillText(activeVoice ? 'SIG.VOICE // LIVE' : 'SIG.WAVE // CH-01', tlX + 10, tlY + 15);

    // Mitad izquierda de la caja: onda escalonada
    const waveX = tlX + 10;
    const waveW = tlW * 0.46;
    const waveMidY = tlY + tlH * 0.64;
    const waveH = tlH * 0.26;
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    for (let i = 0; i < this.wave.length; i++) {
      const wx = waveX + (waveW * i) / (this.wave.length - 1);
      const wy = waveMidY - this.wave[i] * waveH;
      if (i === 0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    }
    ctx.stroke();

    // Mitad derecha de la caja: 14 barras de espectro + peak hold
    const eqX = tlX + Math.round(tlW * 0.53);
    const eqBotY = tlY + tlH - 9;
    const eqMaxH = Math.max(12, tlH - 30);
    const barGap = 2;
    const barW2 = Math.max(3, Math.floor((tlW * 0.43 - barGap * this.bars.length) / this.bars.length));
    for (let i = 0; i < this.bars.length; i++) {
      const bh = Math.max(2, Math.round(this.bars[i] * eqMaxH));
      const ph = Math.max(2, Math.round(this.barPeaks[i] * eqMaxH));
      const bx = eqX + i * (barW2 + barGap);
      ctx.fillStyle = this.bars[i] > 0.82 ? WARN : PRIMARY;
      ctx.globalAlpha = 0.78;
      ctx.fillRect(bx, eqBotY - bh, barW2, bh);
      ctx.fillStyle = ACCENT;
      ctx.globalAlpha = 0.95;
      ctx.fillRect(bx, eqBotY - ph - 2, barW2, 2);
    }

    // --- D) Bahía Top-Right: Stream Hexadecimal + Barras de Sincronización Neuronal ---
    const trX = Math.round(w * 0.670);
    const trY = Math.round(h * 0.034);
    const trW = Math.round(w * 0.175);
    const trH = Math.round(h * 0.102);

    ctx.fillStyle = PRIMARY;
    ctx.globalAlpha = 0.85;
    for (let r = 0; r < this.hexRows.length; r++) {
      ctx.fillText(this.hexRows[r], trX + 10, trY + 16 + r * 14);
    }

    // Barra segmentada inferior dentro de la bahía Top-Right
    const segs = 16;
    const segY = trY + trH - 13;
    const segW = Math.max(4, Math.floor((trW - 22 - (segs - 1) * 2) / segs));
    const activeSegs = Math.round((hot ? 0.94 : 0.78 + Math.sin(now * 0.003) * 0.12) * segs);
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i >= segs - 3 && i < activeSegs ? WARN : PRIMARY;
      ctx.globalAlpha = i < activeSegs ? 0.85 : 0.18;
      ctx.fillRect(trX + 10 + i * (segW + 2), segY, segW, 5);
    }

    // Micro-retícula secundaria superior derecha (~93.5%, 13.6%)
    this.drawTacticalReticle(ctx, w * 0.928, h * 0.136, 17 * s, -now * 0.8, PRIMARY, ACCENT, false);

    // --- E) Cursores deslizantes en rieles verticales Izquierdo y Derecho + Cajas laterales ---
    const railTop = h * 0.235;
    const railBot = h * 0.765;
    const targetNormY = typeof state.y === 'number' ? state.y / Math.max(1, h) : 0.5;
    const leftCaretY = railTop + (railBot - railTop) * Math.min(0.95, Math.max(0.05, targetNormY + this.pointer.y * 0.08));
    const avgSurge = (this.cornerEnergy[0] + this.cornerEnergy[1] + this.cornerEnergy[2] + this.cornerEnergy[3]) * 0.25;
    const rightCaretY = railBot - (railBot - railTop) * Math.min(0.95, Math.max(0.08, avgSurge));

    // Cursor izquierdo (ALT / POS)
    const lx = Math.round(w * 0.036);
    ctx.fillStyle = ACCENT;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(lx + 2, leftCaretY);
    ctx.lineTo(lx + 11, leftCaretY - 5);
    ctx.lineTo(lx + 11, leftCaretY + 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PRIMARY;
    ctx.fillText(`Y:${String(Math.round(targetNormY * 100)).padStart(2, '0')}`, lx + 15, leftCaretY + 4);

    // Cursor derecho (FLUX / KV)
    const rx = Math.round(w * 0.964);
    ctx.fillStyle = avgSurge > 0.6 ? WARN : ACCENT;
    ctx.beginPath();
    ctx.moveTo(rx - 2, rightCaretY);
    ctx.lineTo(rx - 11, rightCaretY - 5);
    ctx.lineTo(rx - 11, rightCaretY + 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PRIMARY;
    const kv = (avgSurge * 48 + 12).toFixed(0);
    ctx.fillText(`${kv}kV`, rx - 42, rightCaretY + 4);

    // Cajas laterales medias (w*0.080 y w*0.858): medidores de carga por esquina
    this.drawFlankBox(ctx, w * 0.080, h * 0.442, w * 0.062, h * 0.116, 'L-ARC', this.cornerEnergy[0], this.cornerEnergy[2], PRIMARY, WARN);
    this.drawFlankBox(ctx, w * 0.858, h * 0.442, w * 0.062, h * 0.116, 'R-ARC', this.cornerEnergy[1], this.cornerEnergy[3], PRIMARY, WARN);

    // --- F) Esquina Inferior Izquierda: Radar Táctico con Barrido + Matriz de Nodos ---
    this.drawRadarScope(ctx, w * 0.072, h * 0.885, 29 * s, now, PRIMARY, ACCENT, WARN);

    const blX = Math.round(w * 0.165);
    const blY = Math.round(h * 0.878);
    const blW = Math.round(w * 0.165);
    const blH = Math.round(h * 0.090);

    ctx.fillStyle = PRIMARY;
    ctx.globalAlpha = 0.85;
    ctx.fillText(`PKT.BUS // ${String(this.pktCount).padStart(5, '0')}`, blX + 10, blY + 16);

    // Matriz 12x3 de núcleos neuronales parpadeantes
    const cols = 12;
    const rows = 3;
    const cellW = Math.max(5, Math.floor((blW - 24 - (cols - 1) * 3) / cols));
    const cellH = Math.max(4, Math.floor((blH - 28 - (rows - 1) * 3) / rows));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const on = this.nodeGrid[r * cols + c];
        ctx.fillStyle = on && (c + r) % 7 === 0 ? ACCENT : PRIMARY;
        ctx.globalAlpha = on ? 0.82 : 0.16;
        ctx.fillRect(blX + 10 + c * (cellW + 3), blY + 23 + r * (cellH + 3), cellW, cellH);
      }
    }

    // Mini-retícula secundaria inferior izquierda (del JPG en ~34.5%, 94%)
    this.drawTacticalReticle(ctx, w * 0.354, h * 0.915, 13 * s, now * 1.3, PRIMARY, ACCENT, false);

    // --- G) Centro Inferior: Medidor Bidireccional de Horizonte + Banderas del Sistema ---
    const botY = Math.round(h * 0.962);
    const balSegs = 12;
    const balStep = (w * 0.10) / balSegs;
    const activeBal = Math.min(balSegs, Math.max(2, Math.round((avgSurge * 0.8 + 0.25) * balSegs)));
    for (let i = 0; i < balSegs; i++) {
      ctx.fillStyle = i > balSegs - 3 ? WARN : PRIMARY;
      ctx.globalAlpha = i < activeBal ? 0.82 : 0.16;
      const bw = Math.max(3, balStep - 2);
      ctx.fillRect(w * 0.5 + 6 + i * balStep, botY - 14, bw, 4);
      ctx.fillRect(w * 0.5 - 6 - (i + 1) * balStep, botY - 14, bw, 4);
    }

    ctx.fillStyle = PRIMARY;
    ctx.globalAlpha = 0.76;
    const sysLine = `STT:INT8  //  MODE:${String(mode).toUpperCase()}  //  VEC:15FPS`;
    ctx.fillText(sysLine, Math.round(w * 0.5 - 118), Math.round(botY - 22 * s));

    // --- H) Bahía Bottom-Right: Banco de Capacitores HV + Cronómetro de Misión ---
    const brX = Math.round(w * 0.670);
    const brY = Math.round(h * 0.878);
    const brW = Math.round(w * 0.175);
    const brH = Math.round(h * 0.090);

    const blink = Math.floor(now / 380) % 2 === 0;
    if (blink) {
      ctx.fillStyle = hot ? WARN : PRIMARY;
      ctx.globalAlpha = 0.95;
      ctx.fillRect(brX + 10, brY + 7, 8, 8);
    }
    ctx.fillStyle = hot ? WARN : PRIMARY;
    ctx.globalAlpha = 0.9;
    ctx.fillText(hot ? 'OVERDRIVE // ACTIVE' : 'STAGE.HUD // ONLINE', brX + 24, brY + 15);

    // Cronómetro táctico T+MM:SS.d
    const elapsed = Math.max(0, (now - this.bootTime) / 1000);
    const mins = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const secs = String(Math.floor(elapsed % 60)).padStart(2, '0');
    const tenths = Math.floor((elapsed * 10) % 10);
    ctx.fillStyle = ACCENT;
    ctx.globalAlpha = 0.82;
    ctx.fillText(`T+${mins}:${secs}.${tenths} // HV-CAP`, brX + 10, brY + 31);

    // 14 celdas de capacitores HV sincronizadas con la descarga de los rayos
    const capCells = 14;
    const capY = brY + 38;
    const capH = Math.max(8, brH - 47);
    const capW = Math.max(4, Math.floor((brW - 22 - (capCells - 1) * 2) / capCells));
    const chargeLvl = Math.round(Math.min(1, 0.45 + avgSurge * 0.75) * capCells);
    for (let i = 0; i < capCells; i++) {
      ctx.fillStyle = i >= capCells - 3 ? WARN : i >= capCells - 6 ? ACCENT : PRIMARY;
      ctx.globalAlpha = i < chargeLvl ? 0.86 : 0.16;
      ctx.fillRect(brX + 10 + i * (capW + 2), capY, capW, capH);
    }

    // --- I) Arcos orbitales sutiles en el anillo central detrás de Capri ---
    const cx = w * 0.5;
    const cy = h * 0.52;
    const cr = Math.min(w, h) * 0.33;
    const stepAngle = (Math.floor(now / 140) * Math.PI) / 36;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(stepAngle);
    ctx.strokeStyle = hot ? WARN : ACCENT;
    ctx.globalAlpha = hot ? 0.30 : 0.16;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, cr * 0.96, -0.18, 0.18);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, cr * 0.96, Math.PI - 0.18, Math.PI + 0.18);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  drawTacticalReticle(ctx, x, y, r, timeMs, primary, accent, withOuterBrackets) {
    ctx.save();
    ctx.translate(x, y);

    if (withOuterBrackets) {
      const pulse = 1 + Math.sin(timeMs * 0.004) * 0.08;
      const br = r * 1.18 * pulse;
      const bl = r * 0.42;
      ctx.strokeStyle = primary;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.7;
      [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].forEach(([sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(sx * br, sy * (br - bl));
        ctx.lineTo(sx * br, sy * br);
        ctx.lineTo(sx * (br - bl), sy * br);
        ctx.stroke();
      });
    }

    // Anillo exterior segmentado
    const rotA = (Math.floor(timeMs / 150) * Math.PI) / 16;
    ctx.save();
    ctx.rotate(rotA);
    ctx.strokeStyle = primary;
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 4; k++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.82, -0.34, 0.34);
      ctx.stroke();
    }
    ctx.restore();

    // Anillo interior contra-rotatorio
    ctx.save();
    ctx.rotate(-rotA * 1.4);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 1.3;
    for (let k = 0; k < 3; k++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.48, -0.35, 0.35);
      ctx.stroke();
    }
    ctx.restore();

    // Cruz central con hueco táctico
    ctx.strokeStyle = primary;
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = 1.3;
    const gap = r * 0.18;
    const arm = r * 0.95;
    ctx.beginPath();
    ctx.moveTo(-arm, 0);
    ctx.lineTo(-gap, 0);
    ctx.moveTo(gap, 0);
    ctx.lineTo(arm, 0);
    ctx.moveTo(0, -arm);
    ctx.lineTo(0, -gap);
    ctx.moveTo(0, gap);
    ctx.lineTo(0, arm);
    ctx.stroke();

    ctx.restore();
  }

  drawRadarScope(ctx, x, y, r, now, primary, accent, warn) {
    ctx.save();
    ctx.translate(x, y);

    // Escuadras exteriores estilo JPG (esquina inferior izquierda)
    const br = r * 1.12;
    const bl = r * 0.40;
    ctx.strokeStyle = primary;
    ctx.globalAlpha = 0.86;
    ctx.lineWidth = 1.7;
    [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].forEach(([sx, sy]) => {
      ctx.beginPath();
      ctx.moveTo(sx * br, sy * (br - bl));
      ctx.lineTo(sx * br, sy * br);
      ctx.lineTo(sx * (br - bl), sy * br);
      ctx.stroke();
    });

    // Anillos de alcance
    ctx.lineWidth = 1.1;
    ctx.globalAlpha = 0.38;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
    ctx.stroke();

    // Ejes en cruz
    ctx.beginPath();
    ctx.moveTo(-r * 0.92, 0);
    ctx.lineTo(r * 0.92, 0);
    ctx.moveTo(0, -r * 0.92);
    ctx.lineTo(0, r * 0.92);
    ctx.stroke();

    // Sector de barrido giratorio
    const sweep = (now * 0.0024) % (Math.PI * 2);
    ctx.fillStyle = primary;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r * 0.88, sweep - 0.55, sweep);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.92;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(sweep) * r * 0.88, Math.sin(sweep) * r * 0.88);
    ctx.stroke();

    // Contactos (blips) que brillan cuando pasa el barrido
    for (let i = 0; i < this.radarBlips.length; i++) {
      const b = this.radarBlips[i];
      const bx = Math.cos(b.a) * r * 0.85 * b.r;
      const by = Math.sin(b.a) * r * 0.85 * b.r;
      const diff = ((sweep - b.a) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const glow = diff < 1.4 ? 1 - diff / 1.4 : 0.25;
      ctx.fillStyle = i === 0 ? warn : accent;
      ctx.globalAlpha = Math.max(0.25, glow);
      ctx.fillRect(bx - 2, by - 2, 4, 4);
    }

    ctx.restore();
  }

  drawFlankBox(ctx, x, y, bw, bh, label, eTop, eBot, primary, warn) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    ctx.save();
    ctx.fillStyle = primary;
    ctx.globalAlpha = 0.82;
    ctx.fillText(label, ix + 7, iy + 15);

    const bars = 6;
    const meterX = ix + 7;
    const meterW = Math.max(12, Math.round((bw - 18) * 0.44));
    const gap = 3;
    const topY = iy + 22;
    const availH = Math.max(18, bh - 29);
    const cellH = Math.max(2, Math.floor((availH - (bars - 1) * gap) / bars));

    const lvlA = Math.round(Math.min(1, eTop) * bars);
    const lvlB = Math.round(Math.min(1, eBot) * bars);

    for (let i = 0; i < bars; i++) {
      const cy = topY + (bars - 1 - i) * (cellH + gap);
      ctx.fillStyle = i >= bars - 2 ? warn : primary;
      ctx.globalAlpha = i < lvlA ? 0.85 : 0.16;
      ctx.fillRect(meterX, cy, meterW, cellH);

      ctx.globalAlpha = i < lvlB ? 0.85 : 0.16;
      ctx.fillRect(meterX + meterW + 4, cy, meterW, cellH);
    }
    ctx.restore();
  }
}
