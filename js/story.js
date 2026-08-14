// Story mode — the industry as a city.
//
// One building per company that is still standing today and bought something
// (or bid for something and was refused). One storey per acquisition, stacked
// in the order the deals closed, with storey height set by the announced price
// — so a building's total height is the money it spent buying its way to where
// it is. Press play and the city builds itself between 1983 and 2026.
//
// Deals that never closed are here too: a red outline that rises out of the
// bidder's roof as the deal is announced, collapses back into it when it is
// blocked, and leaves a scar on the parapet. The largest of them, WorldCom's
// $129B bid for Sprint, is taller than most finished buildings on the plaza.
//
// The architecture is borrowed from Chicago — bundled tubes, art-deco
// setbacks, terracotta, Chicago School masonry — and carries no meaning at
// all: massing, façade and crown are decoration, and only storey height is
// data. The flat bar chart on the page stays the accurate view; this is the
// one you walk around.
//
// Three systems here are deliberately rigid, because each one failed in an
// earlier build whenever it was allowed to be clever:
//
//  - THE PLAZA. Every building has a plot from the first frame to the last.
//    Nothing moves, appears, or disappears; only storeys grow. The one
//    exception is written into the story itself: the Bell System's monument
//    stands until the 1984 breakup and then leaves its footprint.
//
//  - THE CAMERA. One shot for the whole story, fitted once to the finished
//    2026 skyline against chrome bands that are constants — never measured
//    from the DOM — and taken outright, not glided into. Chapters do not move
//    it; years do not move it; the card resizing does not move it. Dragging
//    orbits; a tap does not; a new chapter returns to the shot.
//
//  - THE LABELS. Every plate is measured off-screen up front, each chapter's
//    arrangement is solved once (labels.js), and every frame of that chapter
//    draws the same arrangement verbatim. The only thing that moves during a
//    chapter is each leader line, stretching to its roof as the roof grows.
//    Lit and named are the same set: a plate that cannot be placed turns its
//    building dark, so a lit window always has a name over it.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { solveLabels } from './labels.js';
import {
  CHAPTERS, DEALS, START_YEAR,
  byId, finalName, nameAt, FAMILIES, money, yr,
} from './model.js';

// --------------------------------------------------------------- constants --
const VALUE_SCALE = 0.049;   // world units per $B
const MIN_FLOOR = 0.55;      // so a $1B deal is still a visible storey
const FLOOR_GAP = 0.06;
const PLINTH_H = 1.2;
const TOWER_W = 3.0;

const GRID_COLS = 4;
// Block pitch: building + pavement + street. Generous, because the labels need
// somewhere to stand as much as the buildings do — shoulder to shoulder, a
// nameplate could not sit over its own roof without landing on its neighbour's,
// and a nameplate standing below its building needs open plaza to stand on.
const GRID_STEP = 16;
const FAB_BLOCKS = 8;        // how far the street grid and its blocks run out
const BLOCK_W = 7.6;         // pavement slab around each building
const ROAD_W = 2.8;
// The Bell System's plaque takes a middle block and the city is laid out
// around it: the ground the rest of this was built on.
const MONUMENT_ROW = 2;
const MONUMENT_COL = 2;
const MONUMENT_X = (MONUMENT_COL - (GRID_COLS - 1) / 2) * GRID_STEP;
const MONUMENT_Z = (MONUMENT_ROW - (GRID_COLS - 1) / 2) * GRID_STEP;
// Which plot each building gets: tallest first, back row to front, centre
// columns before the edges — so the skyline peaks mid-frame and the short
// buildings stand where they cannot be hidden.
const COL_ORDER = [1, 2, 0, 3];

const RISE_YEARS = 0.55;     // how long a storey takes to slide into place

const TAU = Math.PI * 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// How long a blocked deal stands in the sky: announced a year out, collapsing
// over the year after. The animation, the chapter casting and the camera fit
// all read these, so a deal can never be in shot for one and out for another.
const GHOST_BEFORE = 1.1;
const GHOST_AFTER = 0.85;
/** Deterministic 0..1 — the city must look the same on every visit. */
const noise = (i) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
// Night. A near-black zenith falling to the sodium wash a city throws on its
// own sky — the horizon is the brightest part, which is what makes it read as
// a city at night rather than open country in the dark.
const SKY_TOP = 0x0a1326;
const SKY_MID = 0x1a2c47;
const SKY_HORIZON = 0x46495a;
const SUN_DIR = new THREE.Vector3(0.402, 0.186, -0.903).normalize();
const RIDGES = [
  { radius: 400, min: 14, max: 40, seed: 8.9, peak: '#28334a', haze: '#46495a' },
  { radius: 345, min: 11, max: 32, seed: 4.2, peak: '#222c42', haze: '#46495a' },
  { radius: 300, min: 8, max: 25, seed: 1.7, peak: '#1c2539', haze: '#46495a' },
  { radius: 232, min: 5, max: 15, seed: 6.4, peak: '#171f30', haze: '#46495a' },
];

const COLOR = {
  land: 0x1b2430,       // open country around the city
  plaza: 0x2b3341,      // the paved ground the blocks sit on
  street: 0x353d4d,     // soft bands, no asphalt and no lane markings
  pavement: 0x39424f,   // block plinths, a shade lighter so they read as raised
  leafA: 0x2c4033,
  leafB: 0x354b3c,
  trunk: 0x241f1c,
  ghost: 0xff6b5a,
  pending: 0x7c8798,
  beacon: 0x4da3ff,
  stone: 0x2a3543,
};

// Architecture, borrowed from Chicago. `profile` returns the width multiplier
// at a given fraction of the finished height — setbacks and taper.
const STYLES = {
  bundle: {
    label: 'Bundled tube, after the Sears Tower',
    wall: '#f0e7d8', plan: 'box',
    profile: (f) => (f < 0.40 ? 1 : f < 0.64 ? 0.84 : f < 0.84 ? 0.64 : 0.46),
    crown: 'antennas',
  },
  taper: {
    label: 'Tapered tube, after the John Hancock Center',
    wall: '#93a3bd', plan: 'box',
    profile: (f) => 1 - f * 0.44,
    crown: 'antennas',
  },
  limestone: {
    label: 'Limestone slab, after the Aon Center',
    wall: '#f6efe2', plan: 'slab',
    profile: () => 1,
    crown: 'parapet',
  },
  deco: {
    label: 'Art-deco setbacks, after the Board of Trade',
    wall: '#dcc59a', plan: 'box',
    profile: (f) => (f < 0.48 ? 1 : f < 0.76 ? 0.79 : 0.58),
    crown: 'pyramid',
  },
  gothic: {
    label: 'Neo-Gothic, after the Tribune Tower',
    wall: '#e7dbc4', plan: 'box',
    profile: (f) => (f < 0.85 ? 1 : 0.7),
    crown: 'pinnacles',
  },
  terracotta: {
    label: 'White terracotta, after the Wrigley Building',
    wall: '#faf4e9', plan: 'box',
    profile: (f) => (f < 0.7 ? 1 : 0.76),
    crown: 'clocktower',
  },
  glassbox: {
    label: 'Steel and glass, after 860–880 Lake Shore Drive',
    wall: '#a2bcc0', plan: 'slab',
    profile: () => 1,
    crown: 'parapet',
  },
  round: {
    label: 'Cylindrical, after Marina City',
    wall: '#e5c9bd', plan: 'round',
    profile: () => 1,
    crown: 'disc',
  },
  masonry: {
    label: 'Chicago School masonry, after the Monadnock Building',
    wall: '#b06d4d', plan: 'slab',
    profile: () => 1,
    crown: 'cornice',
  },
};
// Glazing is a lerp toward a single cool dark rather than a multiply: a
// multiply gives pale limestone plenty of contrast but crushes a dark tube to
// a silhouette, and one near-black building in a pastel city reads as a hole.
const GLAZE = new THREE.Color('#2f3a49');
const SHADE = new THREE.Color('#232b36');
for (const st of Object.values(STYLES)) {
  const wall = new THREE.Color(st.wall);
  st.glass = `#${wall.clone().lerp(GLAZE, 0.56).getHexString()}`;
  st.reveal = `#${wall.clone().lerp(SHADE, 0.74).getHexString()}`;
  st.sill = `#${wall.clone().lerp(new THREE.Color(0xffffff), 0.42).getHexString()}`;
}

const TALL_ORDER = ['bundle', 'taper', 'limestone', 'deco', 'gothic', 'terracotta', 'glassbox', 'round'];
const LOW_ORDER = ['masonry', 'round', 'terracotta', 'glassbox', 'gothic', 'deco'];

const WIN_COLS = 8;   // windows per tile — wide enough that the lit pattern
                      // does not obviously repeat across a façade

/** Windows drawn with a recess, a sill and a lintel rather than a flat swatch.
 *  `lit` returns the emissive companion instead: black wall, each window at
 *  its own brightness — a façade where every pane matches reads as a light
 *  box, not an office block at night. */
function facadeTexture({ wall, glass, reveal, sill }, lit = false, seed = 0) {
  const c = document.createElement('canvas');
  c.width = 16 * WIN_COLS;
  c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = lit ? '#000' : wall;
  g.fillRect(0, 0, c.width, 16);
  for (let col = 0; col < WIN_COLS; col++) {
    const x = col * 16;
    if (lit) {
      const r = noise(seed * 31.4 + col * 7.3);
      if (r < 0.24) continue;
      const v = 0.34 + ((r - 0.24) / 0.76) ** 1.5 * 0.66;
      const warm = noise(seed * 12.9 + col * 3.1);
      const rr = Math.round(255 * v);
      const gg = Math.round((208 + warm * 34) * v);
      const bb = Math.round((150 + warm * 76) * v);
      g.fillStyle = `rgb(${rr},${gg},${bb})`;
      g.fillRect(x + 4, 3, 8, 9);
      continue;
    }
    g.fillStyle = reveal;                       // the opening, in shadow
    g.fillRect(x + 3, 2, 10, 11);
    g.fillStyle = glass;                        // glazing, set back
    g.fillRect(x + 4, 3, 8, 9);
    g.fillStyle = sill;                         // sill catching the light
    g.fillRect(x + 2, 12, 12, 2);
    g.fillStyle = reveal;                       // lintel above
    g.fillRect(x + 3, 1, 10, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Box-project UVs onto a unit-cube geometry, choosing the plane from the
 *  dominant normal axis, so every side face gets a clean 0–1 sweep. `zx` is
 *  depth ÷ width, which keeps windows the same size on the short faces of a
 *  slab as on the long ones. */
function boxUV(geo, zx = 1) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) {          // roof and soffit
      u = pos.getX(i) + 0.5;
      v = pos.getZ(i) + 0.5;
    } else if (nx >= nz) {               // the two short faces of a slab
      u = (pos.getZ(i) + 0.5) * zx;
      v = pos.getY(i) + 0.5;
    } else {                             // the two long faces
      u = pos.getX(i) + 0.5;
      v = pos.getY(i) + 0.5;
    }
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** A unit cube with chamfered edges and slightly rounded vertical corners — a
 *  chamfer a few centimetres wide catches the light along every arris and is
 *  most of the difference between "boxes" and "buildings". */
function chamferedBox(bevel = 0.028, radius = 0.05, curve = 3) {
  const hw = 0.5 - bevel;
  const r = Math.min(radius, hw * 0.9);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hw);
  shape.lineTo(hw - r, -hw);
  shape.quadraticCurveTo(hw, -hw, hw, -hw + r);
  shape.lineTo(hw, hw - r);
  shape.quadraticCurveTo(hw, hw, hw - r, hw);
  shape.lineTo(-hw + r, hw);
  shape.quadraticCurveTo(-hw, hw, -hw, hw - r);
  shape.lineTo(-hw, -hw + r);
  shape.quadraticCurveTo(-hw, -hw, -hw + r, -hw);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1 - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: curve,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  geo.computeVertexNormals();
  return boxUV(geo);
}

/** Footprint in x and z for a given style at a given width. */
function planDims(style, w) {
  return style.plan === 'slab' ? { x: w * 1.34, z: w * 0.66 } : { x: w, z: w };
}

const CAR_COLORS = [0xf2ece1, 0x8fa5ab, 0xc98d6f, 0x9cba91, 0xe9d9bd, 0x6d7d94];

const floorHeight = (valueB) => Math.max(MIN_FLOOR, (valueB || 0) * VALUE_SCALE);

/** How long a chapter plays, scaled to the years it covers. */
const chapterSeconds = (ch) => Math.min(16, Math.max(5, 4.5 + (ch.yearTo - ch.yearFrom) * 1.05));

// ------------------------------------------------------------------ towers --
// A building is one surviving company plus everything that ended up inside it.
// A company that never bid for anything gets no building — it is in the ledger
// and the bubble map, where a company with no acquisitions is still a company.
function buildTowers() {
  const groups = [];
  for (const fam of FAMILIES) {
    if (fam.standalone) {
      for (const id of fam.lanes) groups.push({ id, lanes: [id], name: finalName(id), absorbed: 0 });
    } else {
      groups.push({ id: fam.id, lanes: fam.lanes, name: fam.name, absorbed: fam.absorbed });
    }
  }

  const towers = groups.map((g) => {
    const inside = new Set(g.lanes);
    const acquisitions = DEALS
      .filter((d) => (d.type === 'merge' || d.type === 'asset') && inside.has(d.acquirer))
      .sort((a, b) => a.year - b.year);

    let top = PLINTH_H;
    const floors = acquisitions.map((d) => {
      const h = floorHeight(d.valueB);
      const floor = { deal: d, base: top, h, narrow: d.type === 'asset' };
      top += h + FLOOR_GAP;
      return floor;
    });

    const founder = byId.get(g.id);
    const heightAt = (year) => floors.reduce(
      (h, f) => (f.deal.year <= year ? f.base + f.h + FLOOR_GAP : h), PLINTH_H);

    const ghosts = DEALS.filter((d) => d.type === 'failed' && inside.has(d.acquirer));
    const pending = DEALS.filter((d) => d.type === 'pending' && inside.has(d.acquirer));

    // The tallest this building ever stands, blocked bids and scaffolding
    // included. The one fixed shot is framed against this, so nothing —
    // not even a doomed $129B outline — can ever rise out of the frame.
    let pendingTop = top;
    for (const d of pending) pendingTop += floorHeight(d.valueB) + FLOOR_GAP;
    let fitTop = pendingTop;
    for (const d of ghosts) fitTop = Math.max(fitTop, heightAt(d.year) + floorHeight(d.valueB) + 0.5);

    return {
      ...g,
      founder,
      born: founder ? Math.max(founder.born, START_YEAR) : START_YEAR,
      floors,
      height: top,
      fitTop: fitTop + 0.5,
      total: acquisitions.reduce((t, d) => t + (d.valueB || 0), 0),
      heightAt,
      ghosts,
      pending,
      ownership: DEALS.filter((d) => d.type === 'external' && !d.hideNode && inside.has(d.target)),
    };
  });

  // Only the companies that tried something get a building — a closed deal or
  // a blocked one. A bid that died is a storey the company never got to build,
  // and it still needs a roof to stand over.
  const built = towers.filter((t) => t.floors.length || t.ghosts.length);
  built.sort((a, b) => b.height - a.height);

  // Plots. A fixed grid for the whole story: the monument's block is skipped,
  // everything else fills back row to front, centre-out, tallest first.
  const rows = Math.ceil((built.length + 1) / GRID_COLS);
  const slots = [];
  for (let row = 0; row < rows; row++) {
    for (const col of COL_ORDER) {
      if (row === MONUMENT_ROW && col === MONUMENT_COL) continue;
      slots.push({ row, col });
    }
  }
  built.forEach((t, k) => {
    const s = slots[k];
    t.x = (s.col - (GRID_COLS - 1) / 2) * GRID_STEP;
    t.z = (s.row - (rows - 1) / 2) * GRID_STEP;
    t.style = STYLES[k < 8 ? TALL_ORDER[k] : LOW_ORDER[(k - 8) % LOW_ORDER.length]];
    t.allDeals = [...t.floors.map((f) => f.deal), ...t.ghosts, ...t.pending, ...t.ownership];
  });
  return built;
}

/** A soft elliptical smudge, used as a contact shadow under each building. */
function contactTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  grad.addColorStop(0, 'rgba(60,46,28,0.55)');
  grad.addColorStop(0.42, 'rgba(60,46,28,0.28)');
  grad.addColorStop(0.72, 'rgba(60,46,28,0.08)');
  grad.addColorStop(1, 'rgba(60,46,28,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A soft flat blob — used for the moon's halo and for the clouds. */
function blobTexture(alpha, stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  for (const [at, mul] of stops) grad.addColorStop(at, `rgba(255,255,255,${(alpha * mul).toFixed(3)})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A ring of hills on the horizon, painted with aerial perspective rather
 *  than dropped into the lighting model. */
function makeRidge({ radius, min, max, seed, peak, haze }, gapAt, gapHalf) {
  const segments = 200;
  const position = [];
  const color = [];
  const heightAt = (a) => {
    const n = 0.5 + 0.5 * (
      Math.sin(a * 3 + seed) * 0.44
      + Math.sin(a * 7 + seed * 2.3) * 0.28
      + Math.sin(a * 13 + seed * 4.1) * 0.18
      + Math.sin(a * 23 + seed * 1.7) * 0.1);
    return min + (max - min) * n;
  };
  const base = -1;
  const p = new THREE.Color(peak);
  const h = new THREE.Color(haze);
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * TAU;
    const a1 = ((i + 1) / segments) * TAU;
    const off = Math.abs(((a0 - gapAt + Math.PI) % TAU + TAU) % TAU - Math.PI);
    if (off < gapHalf) continue;
    const x0 = Math.sin(a0) * radius, z0 = Math.cos(a0) * radius;
    const x1 = Math.sin(a1) * radius, z1 = Math.cos(a1) * radius;
    const y0 = heightAt(a0), y1 = heightAt(a1);
    position.push(x0, base, z0, x1, base, z1, x1, y1, z1);
    position.push(x0, base, z0, x1, y1, z1, x0, y0, z0);
    color.push(h.r, h.g, h.b, h.r, h.g, h.b, p.r, p.g, p.b);
    color.push(h.r, h.g, h.b, p.r, p.g, p.b, p.r, p.g, p.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, fog: false,
  }));
}

// ------------------------------------------------------------------- AO ----
// Screen-space ambient occlusion off the depth buffer: the darkening where
// surfaces meet. It is the difference between a scene that is lit and a scene
// that is modelled.
const AO_SAMPLES = 16;
const RESOLVE_SHADER = {
  uniforms: {
    tColor: { value: null },
    tDepth: { value: null },
    uExposure: { value: 1.72 },
    uProjInv: { value: new THREE.Matrix4() },
    uResolution: { value: new THREE.Vector2() },
    uProjScale: { value: 1 },
    uRadius: { value: 0.85 },
    uIntensity: { value: 0.72 },
    uBias: { value: 0.09 },
    uTint: { value: new THREE.Color(0x232f42) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tColor;
    uniform sampler2D tDepth;
    uniform float uExposure;
    uniform mat4 uProjInv;
    uniform vec2 uResolution;
    uniform float uProjScale;
    uniform float uRadius;
    uniform float uIntensity;
    uniform float uBias;
    uniform vec3 uTint;
    varying vec2 vUv;

    // The scene is rendered to a linear target, so this pass owns exposure,
    // tone mapping and the transfer function as well as the occlusion.
    vec3 aces(vec3 c) {
      const mat3 IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
      const mat3 OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
      c = IN * c;
      vec3 a = c * (c + 0.0245786) - 0.000090537;
      vec3 b = c * (0.983729 * c + 0.432951) + 0.238081;
      return clamp(OUT * (a / b), 0.0, 1.0);
    }
    vec3 toSRGB(vec3 c) {
      return mix(pow(c, vec3(0.4166667)) * 1.055 - 0.055, c * 12.92, step(c, vec3(0.0031308)));
    }

    vec3 viewPos(vec2 uv, float d) {
      vec4 ndc = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec4 v = uProjInv * ndc;
      return v.xyz / v.w;
    }

    void main() {
      vec4 base = texture2D(tColor, vUv);
      float d = texture2D(tDepth, vUv).x;
      if (d >= 0.9999) {                                  // sky: no occlusion
        gl_FragColor = vec4(toSRGB(aces(base.rgb * uExposure)), 1.0);
        return;
      }

      vec2 texel = 1.0 / uResolution;
      vec3 P = viewPos(vUv, d);

      // Normal from neighbouring depth, picking the nearer side of each axis
      // so silhouette edges do not smear the basis.
      float dxr = texture2D(tDepth, vUv + vec2(texel.x, 0.0)).x;
      float dxl = texture2D(tDepth, vUv - vec2(texel.x, 0.0)).x;
      float dyu = texture2D(tDepth, vUv + vec2(0.0, texel.y)).x;
      float dyd = texture2D(tDepth, vUv - vec2(0.0, texel.y)).x;
      vec3 ddx = abs(dxr - d) < abs(dxl - d)
        ? viewPos(vUv + vec2(texel.x, 0.0), dxr) - P
        : P - viewPos(vUv - vec2(texel.x, 0.0), dxl);
      vec3 ddy = abs(dyu - d) < abs(dyd - d)
        ? viewPos(vUv + vec2(0.0, texel.y), dyu) - P
        : P - viewPos(vUv - vec2(0.0, texel.y), dyd);
      vec3 N = normalize(cross(ddx, ddy));

      // Ring samples, rotated per pixel so the pattern never bands.
      float ang = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;
      float px = uRadius * uProjScale / max(-P.z, 0.001);
      float occ = 0.0;
      for (int i = 0; i < ${AO_SAMPLES}; i++) {
        float fi = float(i);
        float a = ang + fi * 2.3999632;                    // golden angle
        float rr = px * (0.28 + 0.72 * sqrt((fi + 0.5) / float(${AO_SAMPLES})));
        vec2 uv2 = vUv + vec2(cos(a), sin(a)) * rr * texel;
        float d2 = texture2D(tDepth, uv2).x;
        if (d2 >= 0.9999) continue;
        vec3 diff = viewPos(uv2, d2) - P;
        float dist = length(diff);
        if (dist < 1e-4) continue;
        float fall = smoothstep(uRadius * 1.25, uRadius * 0.2, dist);
        occ += max(0.0, dot(diff / dist, N) - uBias) * fall;
      }
      float ao = clamp(1.0 - (occ / float(${AO_SAMPLES})) * uIntensity * 3.4, 0.0, 1.0);
      base.rgb *= mix(uTint, vec3(1.0), 0.5 + 0.5 * ao);
      gl_FragColor = vec4(toSRGB(aces(base.rgb * uExposure)), 1.0);
    }
  `,
};

// ================================================================== engine ==
export function createStory(root) {
  const stage = root.querySelector('#story-stage');
  const labelLayer = root.querySelector('#story-labels');
  const towers = buildTowers();

  let stageW = 1;
  let stageH = 1;
  const disposables = [];
  const track = (x) => { disposables.push(x); return x; };

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(SKY_HORIZON, 0.0042);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.5, 900);
  camera.position.set(0, 30, 70);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.appendChild(renderer.domElement);

  // Supersample: the resolve pass means MSAA no longer reaches the canvas, and
  // rendering above the display's own ratio is better anti-aliasing anyway.
  renderer.setPixelRatio(Math.min(devicePixelRatio * 1.3, 2));

  // The scene renders into a linear target that carries its own depth; the
  // resolve pass then reads colour and depth together and writes the canvas.
  const sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  renderer.toneMapping = THREE.NoToneMapping;   // the resolve pass owns it

  const resolve = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial(RESOLVE_SHADER),
  );
  resolve.frustumCulled = false;
  const resolveScene = new THREE.Scene().add(resolve);
  const resolveCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  resolve.material.uniforms.tColor.value = sceneTarget.texture;
  resolve.material.uniforms.tDepth.value = sceneTarget.depthTexture;
  const ao = resolve.material.uniforms;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 9;
  controls.maxDistance = 240;
  controls.maxPolarAngle = Math.PI * 0.485;   // never below street level

  // -------------------------------------------------------------- night sky --
  const sky = new THREE.Mesh(
    track(new THREE.SphereGeometry(560, 32, 16)),
    track(new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(SKY_TOP) },
        mid: { value: new THREE.Color(SKY_MID) },
        horizon: { value: new THREE.Color(SKY_HORIZON) },
      },
      vertexShader: `varying vec3 vPos;
        void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; varying vec3 vPos;
        void main(){
          float h = clamp(normalize(vPos).y, -0.1, 1.0);
          vec3 lower = mix(horizon, mid, smoothstep(0.0, 0.045, h));
          gl_FragColor = vec4(mix(lower, top, smoothstep(0.03, 0.34, h)), 1.0);
        }`,
    })),
  );
  scene.add(sky);

  // Sky glow above, almost nothing bouncing off the ground: at night the
  // ambient term has to stay low or every window stops reading as lit.
  scene.add(new THREE.HemisphereLight(0x4a648c, 0x14202c, 1.25));
  const sun = new THREE.DirectionalLight(0xb6cdf0, 1.35);
  sun.position.copy(SUN_DIR).multiplyScalar(260);
  sun.castShadow = true;
  sun.shadow.mapSize.set(3072, 3072);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 520;
  sun.shadow.camera.left = -80;
  sun.shadow.camera.right = 80;
  sun.shadow.camera.top = 176;
  sun.shadow.camera.bottom = -110;
  sun.shadow.bias = -0.0009;
  sun.shadow.normalBias = 0.035;
  scene.add(sun, sun.target);

  // A fill from the camera side, so a façade turned away from the moon still
  // has a readable edge rather than going to pure black.
  const fill = new THREE.DirectionalLight(0x6d8fb5, 0.55);
  fill.position.set(-0.3, 0.55, 1).multiplyScalar(80);
  scene.add(fill);

  // The moon, with a halo, so the light has a source you can see.
  {
    const moonAt = SUN_DIR.clone().multiplyScalar(430);
    const glare = track(blobTexture(1, [
      [0, 0.9], [0.045, 0.72], [0.08, 0.22], [0.2, 0.06], [0.5, 0.012], [1, 0],
    ]));
    for (const [size, opacity] of [[150, 0.4], [58, 0.44], [21, 0.85]]) {
      const halo = new THREE.Sprite(track(new THREE.SpriteMaterial({
        map: glare,
        color: 0xe6eeff,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })));
      halo.position.copy(moonAt);
      halo.scale.setScalar(size);
      scene.add(halo);
    }
  }

  // Stars, thinning towards the horizon where the city's glow washes them out.
  {
    const n = 700;
    const pos = new Float32Array(n * 3);
    const alpha = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = noise(i * 1.7) * TAU;
      const y = 0.06 + noise(i * 5.3) ** 1.6 * 0.94;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      pos[i * 3] = Math.cos(a) * r * 540;
      pos[i * 3 + 1] = y * 540;
      pos[i * 3 + 2] = Math.sin(a) * r * 540;
      alpha[i] = (0.25 + noise(i * 9.1) * 0.75) * Math.min(1, y * 2.4);
    }
    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    scene.add(new THREE.Points(geo, track(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uSize: { value: Math.min(2.4, renderer.getPixelRatio() * 1.6) } },
      vertexShader: `attribute float aAlpha; varying float vA; uniform float uSize;
        void main(){ vA = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = uSize * (0.6 + aAlpha); }`,
      fragmentShader: `varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(vec3(0.85, 0.9, 1.0), vA * smoothstep(0.5, 0.0, d));
        }`,
    }))));
  }

  // A few soft clouds, drifting — darker than the sky except where the city
  // lights their undersides, so they read as mass rather than smoke.
  const clouds = [];
  {
    const tex = track(blobTexture(0.9, [[0, 1], [0.45, 0.62], [1, 0]]));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.4;
      const r = 150 + ((i * 37) % 90);
      const puff = new THREE.Group();
      for (let b = 0; b < 3; b++) {
        const sprite = new THREE.Sprite(track(new THREE.SpriteMaterial({
          map: tex, transparent: true, opacity: 0.2 + ((i + b) % 3) * 0.05,
          color: 0x243040,
          depthWrite: false, fog: false,
        })));
        sprite.scale.set(34 + b * 9, 17 + b * 4, 1);
        sprite.position.set((b - 1) * 17, (b % 2) * 4, 0);
        puff.add(sprite);
      }
      puff.position.set(Math.sin(a) * r, 62 + ((i * 19) % 34), Math.cos(a) * r);
      scene.add(puff);
      clouds.push({ node: puff, r, a, speed: 0.006 + (i % 4) * 0.0015 });
    }
  }

  // Mountains on the horizon — near ridges darker, far ones hazier.
  for (const r of RIDGES) {
    const mesh = makeRidge(r, Math.PI / 2, 0);
    track(mesh.geometry);
    track(mesh.material);
    scene.add(mesh);
  }

  // ------------------------------------------------------------ the ground --
  const span = GRID_STEP * GRID_COLS;

  const flat = (w, d, colour, y, extra = {}) => {
    const mesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(w, d)),
      track(new THREE.MeshStandardMaterial({ color: colour, roughness: 1, ...extra })),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };

  flat(1600, 1600, COLOR.land, 0);
  flat(FAB_BLOCKS * 2 * GRID_STEP, FAB_BLOCKS * 2 * GRID_STEP, COLOR.land, 0.005);
  flat(span + GRID_STEP * 2.4, span + GRID_STEP * 2.4, COLOR.plaza, 0.01);

  // Streets: soft bands a shade lighter than the ground, running the full
  // extent of the city so the surroundings stand on streets like everything
  // else. No asphalt, no lane markings.
  {
    const length = FAB_BLOCKS * 2 * GRID_STEP;
    const roadGeo = track(new THREE.PlaneGeometry(ROAD_W, length));
    const roadMat = track(new THREE.MeshStandardMaterial({ color: COLOR.street, roughness: 1 }));
    const lines = [];
    for (let i = -FAB_BLOCKS; i <= FAB_BLOCKS; i++) lines.push(i * GRID_STEP);
    for (const at of lines) {
      for (const horizontal of [false, true]) {
        const mesh = new THREE.Mesh(roadGeo, roadMat);
        mesh.rotation.x = -Math.PI / 2;
        if (horizontal) mesh.rotation.z = Math.PI / 2;
        mesh.position.set(horizontal ? 0 : at, 0.02, horizontal ? at : 0);
        mesh.receiveShadow = true;
        scene.add(mesh);
      }
    }
  }

  // A pavement slab under every building.
  {
    const geo = track(new THREE.BoxGeometry(BLOCK_W, 0.16, BLOCK_W));
    const mat = track(new THREE.MeshStandardMaterial({ color: COLOR.pavement, roughness: 0.95 }));
    for (const t of towers) {
      const slab = new THREE.Mesh(geo, mat);
      slab.position.set(t.x, 0.08, t.z);
      slab.receiveShadow = true;
      scene.add(slab);
    }
  }

  // ------------------------------------------------------------ outskirts ---
  // The city we care about, sitting inside an ordinary one that fades into
  // haze. Nothing out here is labelled or lit, so the data buildings stay the
  // heroes while the skyline stops ending in mid-air.
  const FAB_W = 2.7;    // world units per pair of windows
  const FAB_H = 1.15;   // world units per storey
  const FAB_COLS = 6;

  function fabricFacade(hex) {
    const wall = new THREE.Color(hex);
    // Glazing but no glow: only the story's own towers are lit.
    const paint = () => {
      const c = document.createElement('canvas');
      c.width = 16 * FAB_COLS;
      c.height = 16;
      const g = c.getContext('2d');
      g.fillStyle = `#${wall.getHexString()}`;
      g.fillRect(0, 0, c.width, 16);
      for (let col = 0; col < FAB_COLS; col++) {
        const x = col * 16;
        g.fillStyle = `#${wall.clone().lerp(GLAZE, 0.5).getHexString()}`;
        g.fillRect(x + 4, 3, 9, 8);
        g.fillStyle = `#${wall.clone().lerp(new THREE.Color(0xffffff), 0.3).getHexString()}`;
        g.fillRect(x + 3, 11, 11, 1);
      }
      const t = track(new THREE.CanvasTexture(c));
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      return t;
    };
    const tex = paint();

    const mat = track(new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.94,
    }));
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
        #include <uv_vertex>
        #if defined( USE_MAP ) && defined( USE_INSTANCING )
          float ax = abs( normal.x ), ay = abs( normal.y ), az = abs( normal.z );
          if ( ay >= ax && ay >= az ) {
            vMapUv = vec2( 0.02, 0.02 );   // roofs and soffits stay blank
          } else {
            vec3 iS = vec3(
              length( instanceMatrix[ 0 ].xyz ),
              length( instanceMatrix[ 1 ].xyz ),
              length( instanceMatrix[ 2 ].xyz ) );
            vec2 fs = ax >= az ? vec2( iS.z, iS.y ) : vec2( iS.x, iS.y );
            vMapUv *= fs / vec2( ${FAB_W.toFixed(2)}, ${FAB_H.toFixed(2)} );
          }
        #endif
      `);
    };
    return mat;
  }

  buildSurround();

  function buildSurround() {
    // Which blocks the plaza already occupies — the fabric fills the rest of
    // the same lattice, with an empty ring so nothing crowds the story.
    const rows = Math.ceil((towers.length + 1) / GRID_COLS);
    const usedBlock = new Set();
    let minBX = Infinity; let maxBX = -Infinity; let minBZ = Infinity; let maxBZ = -Infinity;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const bx = c - (GRID_COLS - 1) / 2 - 0.5;
        const bz = r - (rows - 1) / 2 - 0.5;
        usedBlock.add(`${bx},${bz}`);
        minBX = Math.min(minBX, bx); maxBX = Math.max(maxBX, bx);
        minBZ = Math.min(minBZ, bz); maxBZ = Math.max(maxBZ, bz);
      }
    }
    const nearData = (bx, bz) => bx >= minBX - 1 && bx <= maxBX + 1
      && bz >= minBZ - 1 && bz <= maxBZ + 1;

    {
      // Night walls: cool and dark, barely separated.
      const tones = [0x2b3441, 0x323b49, 0x28313d, 0x353f4d, 0x2e3744, 0x242c37];
      const geo = track(chamferedBox(0.05, 0.07, 2));
      const banks = tones.map((c) => {
        const m = new THREE.InstancedMesh(geo, fabricFacade(c), 260);
        m.castShadow = true;
        m.receiveShadow = true;
        m.count = 0;
        scene.add(m);
        return m;
      });
      const used = tones.map(() => 0);
      const d3 = new THREE.Object3D();
      let i = 0;
      for (let gx = -FAB_BLOCKS; gx < FAB_BLOCKS; gx++) {
        for (let gz = -FAB_BLOCKS; gz < FAB_BLOCKS; gz++) {
          const key = `${gx + 0.5},${gz + 0.5}`;
          if (usedBlock.has(key)) continue;
          if (nearData(gx + 0.5, gz + 0.5)) continue;
          const cx = (gx + 0.5) * GRID_STEP;
          const cz = (gz + 0.5) * GRID_STEP;
          const away = Math.hypot(cx, cz);
          i++;
          if (noise(i * 2.3) > 1.05 - away / 96) continue;

          const pair = noise(i * 7.7) > 0.62;
          const plots = pair
            ? [[-BLOCK_W * 0.24, BLOCK_W * 0.44], [BLOCK_W * 0.24, BLOCK_W * 0.44]]
            : [[0, BLOCK_W * 0.92]];
          for (const [ox, w] of plots) {
            i++;
            const b = Math.floor(noise(i * 3 + 1) * tones.length);
            if (used[b] >= 260) continue;
            // Low against the plaza, rising with distance, so the surroundings
            // never bury the buildings the story is about.
            const h = 0.8 + noise(i * 11) * (away < 46 ? 1.5 : away < 74 ? 2.8 : 3.8);
            d3.position.set(cx + ox, h / 2, cz + (noise(i * 17) - 0.5) * 0.8);
            d3.scale.set(w, h, BLOCK_W * (0.62 + noise(i * 7) * 0.3));
            d3.updateMatrix();
            banks[b].setMatrixAt(used[b]++, d3.matrix);
          }
        }
      }
      banks.forEach((m, k) => { m.count = used[k]; m.instanceMatrix.needsUpdate = true; });
    }
  }

  // -------------------------------------------------------------- street ---
  const steam = [];
  const steamTex = track(blobTexture(0.85, [[0, 1], [0.5, 0.5], [1, 0]]));
  {
    // Kerbs — a lip around each block, one shade under the pavement.
    const kerbMat = track(new THREE.MeshStandardMaterial({ color: 0xcbbb9c, roughness: 1 }));
    const kerbGeo = track(new THREE.BoxGeometry(1, 0.19, 1));
    for (const t of towers) {
      const kerb = new THREE.Mesh(kerbGeo, kerbMat);
      kerb.scale.set(BLOCK_W + 0.5, 1, BLOCK_W + 0.5);
      kerb.position.set(t.x, 0.075, t.z);
      kerb.receiveShadow = true;
      scene.add(kerb);
    }

    // Zebra crossings on the approaches to every junction of the plaza.
    const lines = [];
    for (let i = 0; i <= GRID_COLS; i++) lines.push((i - GRID_COLS / 2) * GRID_STEP);
    const zebraGeo = track(new THREE.PlaneGeometry(0.42, 2.1));
    const zebraMat = track(new THREE.MeshStandardMaterial({ color: 0xf7efdc, roughness: 1 }));
    const zebras = new THREE.InstancedMesh(zebraGeo, zebraMat, lines.length * lines.length * 16);
    let zn = 0;
    const zd = new THREE.Object3D();
    zd.rotation.x = -Math.PI / 2;
    for (const cx of lines) {
      for (const cz of lines) {
        for (const [ox, oz, turn] of [[0, -1, 0], [0, 1, 0], [-1, 0, 1], [1, 0, 1]]) {
          for (let k = 0; k < 4; k++) {
            const off = (k - 1.5) * 0.62;
            zd.position.set(
              cx + ox * (ROAD_W / 2 + 1.3) + (turn ? 0 : off), 0.03,
              cz + oz * (ROAD_W / 2 + 1.3) + (turn ? off : 0),
            );
            zd.rotation.z = turn ? Math.PI / 2 : 0;
            zd.updateMatrix();
            zebras.setMatrixAt(zn++, zd.matrix);
          }
        }
      }
    }
    zebras.count = zn;
    zebras.receiveShadow = true;
    scene.add(zebras);

    // Lamp posts along every kerb, with a warm globe.
    const postGeo = track(new THREE.CylinderGeometry(0.045, 0.06, 2.6, 6));
    const armGeo = track(new THREE.SphereGeometry(0.13, 8, 6));
    const postMat = track(new THREE.MeshStandardMaterial({ color: 0x4e4a44, roughness: 0.6, metalness: 0.3 }));
    const globeMat = track(new THREE.MeshStandardMaterial({
      color: 0xfff4dc, emissive: 0xffd79a, emissiveIntensity: 0.55, roughness: 0.4,
    }));
    const spots = [];
    for (const t of towers) {
      const e = BLOCK_W / 2 - 0.35;
      spots.push([t.x - e, t.z - e], [t.x + e, t.z + e]);
    }
    const posts = new THREE.InstancedMesh(postGeo, postMat, spots.length);
    const globes = new THREE.InstancedMesh(armGeo, globeMat, spots.length);
    posts.castShadow = true;
    const pd = new THREE.Object3D();
    spots.forEach(([x, z], i) => {
      pd.position.set(x, 1.46, z);
      pd.updateMatrix();
      posts.setMatrixAt(i, pd.matrix);
      pd.position.y = 2.85;
      pd.updateMatrix();
      globes.setMatrixAt(i, pd.matrix);
    });
    scene.add(posts, globes);

    // A pool of sodium light on the pavement under each lamp — an additive
    // decal, because an unlit street under a lit lamp reads as dead ground.
    {
      const pool = track(blobTexture(0.95, [[0, 0.5], [0.35, 0.26], [0.7, 0.06], [1, 0]]));
      const geo = track(new THREE.PlaneGeometry(1, 1));
      geo.rotateX(-Math.PI / 2);
      const mat = track(new THREE.MeshBasicMaterial({
        map: pool, color: 0xffc987, transparent: true, opacity: 0.3,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
      }));
      const pools = new THREE.InstancedMesh(geo, mat, spots.length);
      pools.renderOrder = 2;
      const q = new THREE.Object3D();
      spots.forEach(([x, z], i) => {
        q.position.set(x, 0.185, z);
        q.scale.setScalar(6.4);
        q.updateMatrix();
        pools.setMatrixAt(i, q.matrix);
      });
      scene.add(pools);
    }

    // Street furniture along the kerbs, placed deterministically.
    const propBox = track(new THREE.BoxGeometry(1, 1, 1));
    const stoneMat = track(new THREE.MeshStandardMaterial({ color: 0xd6c7a8, roughness: 1 }));
    const hedgeMat = track(new THREE.MeshStandardMaterial({ color: 0x7d9b6a, roughness: 1, flatShading: true }));
    const woodMat = track(new THREE.MeshStandardMaterial({ color: 0xa9825c, roughness: 0.9 }));
    const metalMat = track(new THREE.MeshStandardMaterial({ color: 0x5b5750, roughness: 0.6, metalness: 0.35 }));

    const sites = [];
    towers.forEach((t, i) => {
      const e = BLOCK_W / 2 - 0.4;
      sites.push({ x: t.x + e, z: t.z - e * 0.35, kind: i % 3 });
      sites.push({ x: t.x - e * 0.35, z: t.z + e, kind: (i + 2) % 3 });
    });

    const planters = new THREE.InstancedMesh(propBox, stoneMat, sites.length);
    const hedges = new THREE.InstancedMesh(propBox, hedgeMat, sites.length);
    const seats = new THREE.InstancedMesh(propBox, woodMat, sites.length * 2);
    const bins = new THREE.InstancedMesh(propBox, metalMat, sites.length);
    for (const m of [planters, hedges, seats, bins]) { m.castShadow = true; m.count = 0; }
    const n = [0, 0, 0, 0];
    const pd2 = new THREE.Object3D();
    const put = (mesh, slot, x, y, z, sx, sy, sz, ry) => {
      pd2.position.set(x, y, z);
      pd2.scale.set(sx, sy, sz);
      pd2.rotation.y = ry;
      pd2.updateMatrix();
      mesh.setMatrixAt(n[slot]++, pd2.matrix);
    };
    sites.forEach((p, i) => {
      const turn = (i % 2) * Math.PI / 2;
      if (p.kind === 0) {                       // planter with a hedge in it
        put(planters, 0, p.x, 0.34, p.z, 1.05, 0.36, 1.05, turn);
        put(hedges, 1, p.x, 0.62, p.z, 0.86, 0.34, 0.86, turn);
      } else if (p.kind === 1) {                // bench
        put(seats, 2, p.x, 0.38, p.z, 1.5, 0.09, 0.42, turn);
        put(seats, 2, p.x - Math.sin(turn) * 0.18, 0.55, p.z - Math.cos(turn) * 0.18, 1.5, 0.36, 0.08, turn);
      } else {                                  // bin
        put(bins, 3, p.x, 0.36, p.z, 0.42, 0.56, 0.42, turn);
      }
    });
    planters.count = n[0]; hedges.count = n[1]; seats.count = n[2]; bins.count = n[3];
    scene.add(planters, hedges, seats, bins);
  }

  // ---------------------------------------------------------------- trees ---
  {
    const canopy = track(new THREE.IcosahedronGeometry(0.5, 0));
    const trunkGeo = track(new THREE.CylinderGeometry(0.055, 0.08, 0.5, 5));
    const trunkMat = track(new THREE.MeshStandardMaterial({ color: COLOR.trunk, roughness: 1 }));
    const leafMats = [
      track(new THREE.MeshStandardMaterial({ color: COLOR.leafA, roughness: 1, flatShading: true })),
      track(new THREE.MeshStandardMaterial({ color: COLOR.leafB, roughness: 1, flatShading: true })),
    ];

    const sites = [];
    for (const t of towers) {
      sites.push([t.x - 2.7, t.z + 2.7], [t.x + 2.7, t.z - 2.7]);
    }
    const edge = span / 2 + GRID_STEP * 0.75;
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * TAU;
      const r = edge + 2 + ((i * 13) % 7);
      sites.push([Math.sin(a) * r * 1.05, Math.cos(a) * r]);
    }

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, sites.length);
    const blobs = leafMats.map((m) => new THREE.InstancedMesh(canopy, m, sites.length * 2));
    for (const b of blobs) b.castShadow = true;
    const m = new THREE.Object3D();
    const counts = [0, 0];
    sites.forEach(([x, z], i) => {
      const s = 0.9 + ((i * 7) % 5) * 0.1;
      m.scale.setScalar(s);
      m.position.set(x, 0.25 * s, z);
      m.rotation.set(0, 0, 0);
      m.updateMatrix();
      trunks.setMatrixAt(i, m.matrix);
      for (let b = 0; b < 2; b++) {
        const which = (i + b) % 2;
        const k = counts[which]++;
        m.scale.set(s * (b ? 0.78 : 1.05), s * (b ? 0.7 : 0.92), s * (b ? 0.78 : 1.05));
        m.position.set(x + (b ? 0.22 : -0.1), (b ? 0.86 : 0.66) * s, z + (b ? -0.18 : 0.12));
        m.rotation.set(i * 0.7, i * 1.3, b * 0.5);
        m.updateMatrix();
        blobs[which].setMatrixAt(k, m.matrix);
      }
    });
    for (const b of blobs) b.count = Math.max(...counts);
    scene.add(trunks, ...blobs);
  }

  // ----------------------------------------------------------------- cars ---
  const cars = [];
  {
    const bodyGeo = track(new THREE.BoxGeometry(0.66, 0.26, 1.45));
    const cabGeo = track(new THREE.BoxGeometry(0.58, 0.24, 0.68));
    const glassMat = track(new THREE.MeshStandardMaterial({ color: 0x9fb4c6, roughness: 0.25, metalness: 0.5 }));
    // Only the two inner streets carry traffic: enough to feel alive, few
    // enough that the ground stays calm.
    const lines = [1, 3].map((i) => (i - GRID_COLS / 2) * GRID_STEP);
    let k = 0;
    for (const at of lines) {
      for (const horizontal of [false, true]) {
        for (const dir of [1, -1]) {
          const mat = track(new THREE.MeshStandardMaterial({
            color: CAR_COLORS[k % CAR_COLORS.length], roughness: 0.45, metalness: 0.35,
          }));
          const node = new THREE.Group();
          const body = new THREE.Mesh(bodyGeo, mat);
          body.position.y = 0.18;
          body.castShadow = true;
          const cab = new THREE.Mesh(cabGeo, glassMat);
          cab.position.set(0, 0.4, -0.12);
          node.add(body, cab);
          scene.add(node);
          cars.push({
            node, horizontal, at, dir,
            offset: dir > 0 ? -0.72 : 0.72,
            s: (((k * 37) % 100) / 100) * (span + GRID_STEP * 2),
            speed: 3.6 + ((k * 13) % 5) * 0.55,
          });
          k++;
        }
      }
    }
  }

  // ------------------------------------------------------------ buildings --
  const contactTex = track(contactTexture());
  const contactGeo = track(new THREE.PlaneGeometry(1, 1));
  const contactMat = track(new THREE.MeshBasicMaterial({
    map: contactTex, transparent: true, depthWrite: false, opacity: 0.9,
  }));
  function groundShadow(parent, w, d, y) {
    const mesh = new THREE.Mesh(contactGeo, contactMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(w * 2.3, d * 2.3, 1);
    mesh.position.y = y;
    mesh.renderOrder = 1;
    parent.add(mesh);
    return mesh;
  }

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const boxGeo = track(chamferedBox());
  const slabGeo = track(boxUV(chamferedBox(), 0.66 / 1.34));
  const cylGeo = track(new THREE.CylinderGeometry(0.5, 0.5, 1, 40, 1));
  const edgeGeo = track(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)));

  /** What a building wears on its head. Pure decoration — never a storey. */
  function makeCrown(style, w, keep) {
    const group = new THREE.Group();
    const stone = keep(new THREE.MeshStandardMaterial({
      color: new THREE.Color(style.wall).multiplyScalar(0.88), roughness: 0.9,
    }));
    const metal = keep(new THREE.MeshStandardMaterial({
      color: new THREE.Color(style.wall).multiplyScalar(0.7), roughness: 0.55, metalness: 0.3,
    }));
    const add = (mesh, y) => { mesh.position.y = y; mesh.castShadow = true; group.add(mesh); return mesh; };

    const parapet = new THREE.Mesh(style.plan === 'round' ? cylGeo : boxGeo, stone);
    const pd = planDims(style, w + 0.26);
    parapet.scale.set(pd.x, 0.18, pd.z);
    add(parapet, 0.09);

    switch (style.crown) {
      case 'antennas': {
        for (const [dx, h] of [[-w * 0.16, 2.6], [w * 0.16, 1.9]]) {
          const mast = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.045, 0.06, h, 6)), metal);
          mast.position.x = dx;
          add(mast, 0.18 + h / 2);
        }
        break;
      }
      case 'pyramid': {
        const step = new THREE.Mesh(boxGeo, stone);
        step.scale.set(w * 0.62, 0.5, w * 0.62);
        add(step, 0.43);
        const cap = new THREE.Mesh(keep(new THREE.ConeGeometry(w * 0.34, 1.1, 4)), stone);
        cap.rotation.y = Math.PI / 4;
        add(cap, 1.23);
        break;
      }
      case 'pinnacles': {
        const spike = keep(new THREE.ConeGeometry(0.16, 0.95, 5));
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const m = new THREE.Mesh(spike, stone);
          m.position.set(dx * w * 0.36, 0, dz * w * 0.36);
          add(m, 0.65);
        }
        const centre = new THREE.Mesh(keep(new THREE.ConeGeometry(w * 0.22, 1.6, 8)), stone);
        add(centre, 0.98);
        break;
      }
      case 'clocktower': {
        const shaft = new THREE.Mesh(boxGeo, stone);
        shaft.scale.set(w * 0.46, 1.5, w * 0.46);
        add(shaft, 0.93);
        const cupola = new THREE.Mesh(keep(new THREE.CylinderGeometry(w * 0.16, w * 0.24, 0.5, 10)), stone);
        add(cupola, 1.93);
        break;
      }
      case 'disc': {
        const roof = new THREE.Mesh(cylGeo, stone);
        roof.scale.set(w * 1.14, 0.22, w * 1.14);
        add(roof, 0.28);
        break;
      }
      case 'cornice': {
        const cornice = new THREE.Mesh(boxGeo, stone);
        const cd = planDims(style, w + 0.9);
        cornice.scale.set(cd.x, 0.4, cd.z);
        add(cornice, 0.34);
        break;
      }
      default:
        break;
    }
    return group;
  }
  const picks = [];

  const WIN_W = 0.6 * WIN_COLS;   // world units per tile of windows
  const WIN_H = 0.62;             // world units per window row

  /* A city where every window is lit has no subject. Only the chapter's cast
   * burns bright; everyone else drops to a low glimmer — walls dimmed toward
   * the night, a scatter of faint windows. Not to black: a building that goes
   * fully dark on a dark plaza reads as a building that was torn down, and
   * nothing here is ever torn down. The story is told by where the light is,
   * not by what exists. */
  const LIT_ON = 3.2;
  const LIT_OFF = 0.42;
  const NIGHT_TONE = new THREE.Color(0x2b3441);

  function collectMaterials(group) {
    const out = [];
    group.traverse((o) => {
      const m = o.material;
      if (m && m.isMeshStandardMaterial && !out.includes(m)) out.push(m);
    });
    return out;
  }

  function facade(tower, width, height, depth, lift, seed = 0) {
    const round = tower.style.plan === 'round';
    const colour = new THREE.Color().setScalar(0.66 + 0.16 * lift);
    const repX = Math.max(1, Math.round((round ? width * Math.PI : width) / WIN_W));
    const repY = Math.max(1, Math.round(height / WIN_H));
    const tex = track(tower.tex.clone());
    tex.needsUpdate = true;
    tex.anisotropy = maxAniso;
    tex.repeat.set(repX, repY);
    const lit = track(tower.litTex[Math.abs(Math.round(seed)) % tower.litTex.length].clone());
    lit.needsUpdate = true;
    lit.anisotropy = maxAniso;
    lit.repeat.set(repX, repY);
    const geo = round ? cylGeo : (tower.style.plan === 'slab' ? slabGeo : boxGeo);
    const mesh = new THREE.Mesh(geo, track(new THREE.MeshStandardMaterial({
      color: colour, map: tex, roughness: 0.82, metalness: 0.02,
      emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: LIT_ON,
    })));
    mesh.scale.set(width, height, depth);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function outlineBox(width, height, depth, color, opacity) {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(boxGeo, track(new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, depthWrite: false,
    })));
    shell.scale.set(width, height, depth);
    const lines = new THREE.LineSegments(edgeGeo, track(new THREE.LineBasicMaterial({
      color, transparent: true, opacity: 0.75,
    })));
    lines.scale.set(width, height, depth);
    group.add(shell, lines);
    return group;
  }

  for (const t of towers) {
    t.tex = track(facadeTexture(t.style));
    t.mats = [];
    t.glow = 1;
    t.topNow = PLINTH_H;
    t.litTex = Array.from({ length: 6 }, (_, k) =>
      track(facadeTexture(t.style, true, t.x * 0.37 + t.z * 0.11 + k * 4.7)));
    t.trim = track(new THREE.MeshStandardMaterial({
      color: new THREE.Color(t.style.wall).multiplyScalar(0.7), roughness: 0.85,
    }));
    const group = new THREE.Group();
    group.position.set(t.x, 0, t.z);
    scene.add(group);
    t.group = group;

    // The width at a given height comes from the style, so setbacks and taper
    // are architecture; the height of each storey is still the deal value.
    const widthAt = (base) => TOWER_W * t.style.profile(Math.min(1, base / Math.max(t.height, 0.001)));
    t.topWidth = widthAt(t.height);

    // The plinth is the founding company itself. It stands, dark, from the
    // first frame: plots never appear mid-story.
    const baseDims = planDims(t.style, widthAt(0) + 0.4);
    groundShadow(group, baseDims.x, baseDims.z, 0.17);
    const plinth = facade(t, baseDims.x, PLINTH_H, baseDims.z, 0, 0);
    plinth.position.y = 0.16 + PLINTH_H / 2;
    plinth.userData.tower = t;
    group.add(plinth);
    picks.push(plinth);
    t.plinth = plinth;

    let fi = 0;
    for (const f of t.floors) {
      fi++;
      const w = widthAt(f.base) * (f.narrow ? 0.78 : 1);
      const dims = planDims(t.style, w);
      f.dx = dims.x / 2;
      f.dz = dims.z / 2;
      const mesh = facade(t, dims.x, f.h, dims.z, Math.min(1, f.base / Math.max(t.height, 0.001)), fi);
      mesh.position.y = 0.16 + f.base + f.h / 2;
      mesh.userData.deal = f.deal.id;
      mesh.userData.tower = t;
      group.add(mesh);
      picks.push(mesh);
      f.mesh = mesh;

      // A string course at the head of each storey that is tall enough to
      // carry one — strong horizontal banding is what stops a stack of blocks
      // reading as a stack of blocks.
      if (f.h > 0.72) {
        const band = new THREE.Mesh(t.style.plan === 'round' ? cylGeo : boxGeo, t.trim);
        band.scale.set(dims.x + 0.13, 0.09, dims.z + 0.13);
        band.castShadow = true;
        band.receiveShadow = true;
        group.add(band);
        f.band = band;
      }
    }

    t.roof = makeCrown(t.style, t.topWidth, track);
    group.add(t.roof);

    // A deal that died is the storey this building never got to build. It
    // rises out of the roof as the bid is announced, collapses back into it
    // when it is blocked, and leaves a thin scar on the parapet.
    t.ghostParts = t.ghosts.map((d) => {
      const h = floorHeight(d.valueB);
      const node = new THREE.Group();
      const dims = planDims(t.style, t.topWidth);
      const shell = new THREE.Mesh(boxGeo, track(new THREE.MeshBasicMaterial({
        color: COLOR.ghost, transparent: true, opacity: 0.07,
        depthWrite: false, side: THREE.DoubleSide,
      })));
      shell.scale.set(dims.x, h, dims.z);
      const lines = new THREE.LineSegments(edgeGeo, track(new THREE.LineBasicMaterial({
        color: COLOR.ghost, transparent: true, opacity: 0.85,
      })));
      lines.scale.copy(shell.scale);
      node.add(shell, lines);
      node.visible = false;
      group.add(node);
      const hit = new THREE.Mesh(boxGeo, track(new THREE.MeshBasicMaterial({ visible: false })));
      hit.scale.set(dims.x, h, dims.z);
      group.add(hit);
      hit.userData.deal = d.id;
      hit.visible = false;
      picks.push(hit);

      const scar = new THREE.Mesh(boxGeo, track(new THREE.MeshBasicMaterial({
        color: COLOR.ghost, transparent: true, opacity: 0.9,
      })));
      scar.scale.set(dims.x + 0.16, 0.07, dims.z + 0.16);
      scar.visible = false;
      group.add(scar);

      /* No second label. The failed bid is a line inside the bidder's own
       * nameplate — one building, one label, one leader — so there is nothing
       * to displace and nothing to lose when the outline is in the sky. */
      const target = (d.target ? nameAt(d.target, d.year) : d.title).replace(/\s*\(.*\)$/, '');
      const caption = `✕ ${target}${d.valueB ? ` · ${money(d.valueB)}` : ''} blocked`;

      return { deal: d, node, shell, lines, hit, scar, caption, h };
    });

    // Announced, not yet closed: scaffolding on the roof.
    let pendingBase = t.height;
    t.pendingParts = t.pending.map((d) => {
      const h = floorHeight(d.valueB);
      const node = outlineBox(t.topWidth, h, t.topWidth, COLOR.pending, 0.1);
      node.position.set(0, 0.16 + pendingBase + h / 2, 0);
      pendingBase += h + FLOOR_GAP;
      node.visible = false;
      group.add(node);
      const hit = new THREE.Mesh(boxGeo, track(new THREE.MeshBasicMaterial({ visible: false })));
      hit.scale.set(TOWER_W, h, TOWER_W);
      hit.position.copy(node.position);
      hit.userData.deal = d.id;
      group.add(hit);
      picks.push(hit);
      return { deal: d, node };
    });

    // A company changing hands doesn't add a storey — it hangs a beacon.
    t.beaconParts = t.ownership.map((d) => {
      const mesh = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.24, 12, 10)),
        track(new THREE.MeshStandardMaterial({
          color: COLOR.beacon, emissive: COLOR.beacon, emissiveIntensity: 0.35, roughness: 0.5,
        })),
      );
      mesh.position.set(TOWER_W / 2 + 0.3, 0.16 + t.heightAt(d.year) - 0.35, TOWER_W / 2 + 0.3);
      mesh.visible = false;
      mesh.userData.deal = d.id;
      group.add(mesh);
      picks.push(mesh);
      return { deal: d, mesh };
    });

    for (const o of collectMaterials(group)) {
      t.mats.push({
        mat: o,
        lit: o.color.clone(),
        dark: o.color.clone().multiplyScalar(0.58).lerp(NIGHT_TONE, 0.28),
        glow: o.emissiveIntensity,
      });
    }
  }

  // Rooftop plant, and a wisp of steam from a couple of roofs.
  {
    const ventGeo = track(new THREE.BoxGeometry(1, 1, 1));
    const ventMat = track(new THREE.MeshStandardMaterial({ color: 0x9a958c, roughness: 0.8, metalness: 0.2 }));
    towers.forEach((t, i) => {
      if (t.floors.length < 2) return;
      const w = t.topWidth;
      for (let k = 0; k < 3; k++) {
        const vent = new THREE.Mesh(ventGeo, ventMat);
        const s = 0.26 + ((i * 5 + k * 3) % 4) * 0.09;
        vent.scale.set(s, s * (0.6 + (k % 2) * 0.5), s);
        vent.position.set((k - 1) * w * 0.26, 0, ((i + k) % 3 - 1) * w * 0.22);
        vent.castShadow = true;
        t.roof.add(vent);
        vent.position.y = 0.18 + vent.scale.y / 2;
      }
      if (i % 4 !== 1) return;
      const puff = new THREE.Sprite(track(new THREE.SpriteMaterial({
        map: steamTex, transparent: true, opacity: 0.34, depthWrite: false,
      })));
      puff.scale.setScalar(2.2);
      t.roof.add(puff);
      steam.push({ node: puff, phase: i * 0.7, base: 0.4 });
    });
  }

  // ------------------------------------------------------------- monument --
  // The Bell System made no acquisitions, so it gets no storeys: a lit stone
  // plaque on the middle block, standing until the breakup, leaving a
  // footprint. The one thing on the plaza allowed to disappear, because its
  // disappearance is the first beat of the story.
  const monument = new THREE.Group();
  monument.position.set(MONUMENT_X, 0, MONUMENT_Z);
  scene.add(monument);
  {
    const slab = new THREE.Mesh(boxGeo, track(new THREE.MeshStandardMaterial({
      color: COLOR.stone, roughness: 0.9,
      emissive: 0xbcd0ea, emissiveIntensity: 0.22,
    })));
    slab.scale.set(BLOCK_W * 0.82, 1.6, BLOCK_W * 0.5);
    slab.position.y = 0.8;
    slab.castShadow = true;
    slab.receiveShadow = true;
    slab.userData.company = 'bellsystem';
    monument.userData.stone = new THREE.Color(COLOR.stone);
    monument.userData.paving = new THREE.Color(COLOR.plaza).multiplyScalar(0.9);
    monument.add(slab);
    picks.push(slab);
    monument.userData.slab = slab;
  }

  // -------------------------------------------------------------- chapters --
  const ghostLiveIn = (d, ch) => d.year - GHOST_BEFORE <= ch.yearTo
    && d.year + GHOST_AFTER >= ch.yearFrom;

  const chapters = CHAPTERS.map((ch) => {
    // Which buildings this chapter is about, straight from the deal years —
    // plus any building whose blocked bid stands in the sky at some point in
    // the chapter: a deal that fails is a beat in the story.
    const active = towers.filter((t) =>
      t.allDeals.some((d) => d.year >= ch.yearFrom && d.year <= ch.yearTo));
    const ghostOwners = new Set(towers.filter((t) =>
      t.ghosts.some((d) => ghostLiveIn(d, ch))));
    // The bid is named in the bidder's plate for the whole chapter, not for
    // the two years the outline is up — a plate that changes height
    // mid-chapter is a plate that moves.
    const ghostCaption = new Map();
    for (const t of ghostOwners) {
      const p = t.ghostParts.find((g) => ghostLiveIn(g.deal, ch));
      if (p) ghostCaption.set(t, p.caption);
    }
    const framed = [...new Set([...active, ...ghostOwners])];
    // A chapter with no deals is the prologue or the finale, and the city
    // itself says which: whatever is standing when it ends. In 1983 that is
    // nothing, so the plaza stays dark behind the monument.
    if (!framed.length) {
      framed.push(...towers.filter((t) => t.floors.some((f) => f.deal.year <= ch.yearTo)));
    }
    return { ...ch, active, framed, ghostOwners, ghostCaption };
  });

  // ------------------------------------------------------------ label DOM --
  // Plates and leaders are plain DOM, owned here — no CSS2DRenderer. Attached
  // once, measured off-screen whenever the breakpoint changes, and positioned
  // by writing a transform. Nothing is ever created or measured mid-chapter.
  const SVGNS = 'http://www.w3.org/2000/svg';
  const leaderSvg = document.createElementNS(SVGNS, 'svg');
  leaderSvg.setAttribute('class', 'story-leaders');
  labelLayer.appendChild(leaderSvg);

  function makeLeader(id) {
    const line = document.createElementNS(SVGNS, 'line');
    const dot = document.createElementNS(SVGNS, 'circle');
    dot.setAttribute('r', '2.5');
    line.dataset.for = id;
    dot.dataset.for = id;
    line.style.display = 'none';
    dot.style.display = 'none';
    leaderSvg.append(line, dot);
    return { line, dot };
  }
  const hideLeader = (l) => { l.line.style.display = 'none'; l.dot.style.display = 'none'; };

  for (const t of towers) {
    const el = document.createElement('span');
    el.className = 'tower-label';
    el.dataset.tower = t.id;
    labelLayer.appendChild(el);
    t.el = el;
    t.htmlNow = '';
    t.plateBox = null;
    t.lead = makeLeader(t.id);
  }

  const MONO_ID = '__bell';
  const MONO_HTML = '<b>The Bell System</b><i>Broken up 1 January 1984 — every building here is a piece of it, or grew in the space it left</i>';
  const monoEl = document.createElement('span');
  monoEl.className = 'tower-label tower-label--monument';
  monoEl.dataset.tower = MONO_ID;
  monoEl.innerHTML = MONO_HTML;
  labelLayer.appendChild(monoEl);
  const monoLead = makeLeader(MONO_ID);
  let monoBox = null;

  // One hidden element measures every plate the story will ever show. The
  // sizes go stale only when the stage's breakpoint changes, and the cache is
  // rebuilt then — never while a chapter is playing. (Attach, measure, detach
  // was the old CSS2D dance; these elements simply never detach.)
  const meter = document.createElement('span');
  meter.style.cssText = 'position:absolute;left:-9999px;top:0;display:block;visibility:hidden;pointer-events:none;';
  labelLayer.appendChild(meter);
  let sizeCache = new Map();
  function plateSize(html, cls = 'tower-label') {
    const key = `${cls}|${html}`;
    let s = sizeCache.get(key);
    if (!s) {
      meter.className = cls;
      meter.innerHTML = html;
      s = { w: Math.ceil(meter.offsetWidth), h: Math.ceil(meter.offsetHeight) };
      sizeCache.set(key, s);
    }
    return s;
  }

  /** The plate text for one building in one chapter: its name as of the
   *  chapter's end, what it has spent so far, and the blocked bid the chapter
   *  is about, if it made one. Constant for the whole chapter by construction. */
  function plateHTMLFor(t, ch) {
    const done = t.floors.filter((f) => f.deal.year <= ch.yearTo);
    const total = done.reduce((s, f) => s + (f.deal.valueB || 0), 0);
    const deals = `${done.length} ${done.length === 1 ? 'deal' : 'deals'}`;
    const meta = done.length ? (total ? `${money(total)} · ${deals}` : deals) : '';
    const name = nameAt(t.id, ch.yearTo).replace(/\s*\(.*\)$/, '');
    const cap = ch.ghostCaption.get(t) || '';
    return `<b>${name}</b>${meta ? `<i>${meta}</i>` : ''}${cap ? `<s>${cap}</s>` : ''}`;
  }

  // ----------------------------------------------------------- the chrome --
  // The interface's geometry is decided here, written to the stylesheet as
  // custom properties, and reserved verbatim by the camera fit and the label
  // solver. Nothing measures the DOM: a chapter with shorter prose gets the
  // same framing and the same layout as one with longer prose.
  let chrome = null;

  function applyChrome() {
    const w = stageW;
    const h = stageH;
    // 'side': the card is a column on the left. 'band': a strip above the
    // transport — phones in portrait, where the width is the scarce thing.
    const side = w >= 860 || (w >= 620 && h < 560);
    // A real desktop gets the large tier: a card big enough to read like a
    // page, and plates a size up. A phone on its side keeps the compact card
    // — the same column at desktop scale would swallow half its frame.
    const big = side && w >= 1100;
    const topH = side ? 48 : 40;
    const barH = side ? 60 : 54;
    const spec = {
      side,
      big,
      topH,
      barH,
      padX: 0,
      padY: 0,
      margin: side ? 46 : 14,
      headroom: big ? 102 : side ? 88 : 74,
      rects: [],
    };
    if (side) {
      spec.cardW = big ? Math.min(600, Math.round(w * 0.40)) : Math.min(400, Math.round(w * 0.30));
      spec.cardMax = big ? Math.min(Math.round(h * 0.64), 680) : Math.min(Math.round(h * 0.52), 460);
      spec.padX = spec.cardW + 28;
      spec.rects.push({ x0: 6, y0: h - barH - spec.cardMax - 18, x1: spec.cardW + 20, y1: h });
    } else {
      spec.cardW = 0;
      spec.cardMax = Math.round(Math.min(Math.max(148, h * 0.30), 232));
      spec.padY = barH + spec.cardMax + 12;
      spec.rects.push({ x0: 0, y0: h - spec.padY, x1: w, y1: h });
    }
    spec.rects.push({ x0: 0, y0: 0, x1: w, y1: topH + 2 });
    spec.rects.push({ x0: 0, y0: h - barH - 2, x1: w, y1: h });
    // Where the city itself may project: inside the chrome, under a headroom
    // band tall enough for the tallest roof's nameplate and its leader, and
    // clear of a side margin so an edge building can still carry a name.
    spec.free = {
      x0: (side ? spec.padX : 0) + spec.margin,
      x1: w - spec.margin,
      y0: topH + spec.headroom,
      y1: h - (side ? barH + 12 : spec.padY) - 6,
    };
    chrome = spec;

    root.dataset.chrome = side ? 'side' : 'band';
    root.dataset.card = big ? 'large' : 'compact';
    root.style.setProperty('--s-top-h', `${topH}px`);
    root.style.setProperty('--s-bar-h', `${barH}px`);
    root.style.setProperty('--s-card-w', `${spec.cardW}px`);
    root.style.setProperty('--s-card-max', `${Math.max(80, spec.cardMax - 10)}px`);

    // The frustum's centre is pushed away from the card, so the city composes
    // into the free region rather than hiding behind the interface.
    camera.aspect = (w + spec.padX) / (h + spec.padY);
    if (spec.padX || spec.padY) camera.setViewOffset(w + spec.padX, h + spec.padY, 0, spec.padY, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    ao.uProjInv.value.copy(camera.projectionMatrixInverse);
  }

  // -------------------------------------------------------------- the shot --
  /* One shot, held for the whole story.
   *
   * Fitted once, to the whole plaza at its final height — blocked bids and
   * scaffolding included — and never touched again: not per chapter, not per
   * year, not when the card resizes. Nothing can ever grow out of a frame
   * that was built for the finished city, and every building keeps the same
   * place on the screen from 1983 to 2026. The story is told by which
   * buildings are lit and named, not by where the camera is pointing. */
  const shot = { pos: new THREE.Vector3(), target: new THREE.Vector3(), dist: 100, pitch: 0.46, azimuth: 0 };
  const focusGoal = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
  let fitProbes = [];

  function buildFitProbes() {
    fitProbes = [];
    const e = BLOCK_W / 2 + 0.4;
    const blocks = towers.map((t) => ({ x: t.x, z: t.z, top: 0.16 + t.fitTop }));
    blocks.push({ x: MONUMENT_X, z: MONUMENT_Z, top: 3.2 });
    for (const b of blocks) {
      for (const dx of [-e, e]) {
        for (const dz of [-e, e]) {
          fitProbes.push(new THREE.Vector3(b.x + dx, 0.08, b.z + dz));
          fitProbes.push(new THREE.Vector3(b.x + dx, b.top, b.z + dz));
        }
      }
    }
  }
  buildFitProbes();

  function placeShot() {
    const a = shot.azimuth;
    shot.pos.set(
      shot.target.x + Math.sin(a) * Math.cos(shot.pitch) * shot.dist,
      Math.max(4, shot.target.y + Math.sin(shot.pitch) * shot.dist),
      shot.target.z + Math.cos(a) * Math.cos(shot.pitch) * shot.dist,
    );
  }

  /** Take the shot outright — no glide. A camera converging asymptotically
   *  keeps every label a pixel or two out while it converges. */
  function snapToShot() {
    camera.position.copy(shot.pos);
    controls.target.copy(shot.target);
    camera.lookAt(shot.target);
    camera.updateMatrixWorld(true);
  }

  const prj = new THREE.Vector3();
  function projectPx(x, y, z, out) {
    prj.set(x, y, z).project(camera);
    out.x = (prj.x * 0.5 + 0.5) * stageW;
    out.y = (-prj.y * 0.5 + 0.5) * stageH;
    out.behind = prj.z > 1;
    return out;
  }
  const P = { x: 0, y: 0, behind: false };

  /** Fit by measurement, not by estimate: project every block's corners at
   *  the tallest it will ever be, and close on a distance that fills the free
   *  region and a look-at height that centres the city in it. Deterministic —
   *  it reads the stage size and nothing else. */
  function fitShot() {
    const fr = chrome.free;
    shot.pitch = 0.46;
    shot.azimuth = 0;
    shot.target.set(0, 7, 0);
    shot.dist = 110;
    const cy = (fr.y0 + fr.y1) / 2;
    const vTan = Math.tan((camera.fov * Math.PI) / 360);
    for (let pass = 0; pass < 24; pass++) {
      placeShot();
      snapToShot();
      let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
      for (const p of fitProbes) {
        projectPx(p.x, p.y, p.z, P);
        if (P.behind) { minX = -1e6; maxX = 1e6; break; }
        minX = Math.min(minX, P.x); maxX = Math.max(maxX, P.x);
        minY = Math.min(minY, P.y); maxY = Math.max(maxY, P.y);
      }
      const fill = Math.max((maxX - minX) / (fr.x1 - fr.x0), (maxY - minY) / (fr.y1 - fr.y0));
      const err = (minY + maxY) / 2 - cy;
      const wpp = (2 * shot.dist * vTan) / (stageH + chrome.padY);
      shot.target.y -= err * wpp * 0.85;
      shot.dist = Math.max(24, shot.dist * Math.min(1.6, Math.max(0.65, fill / 0.965)));
      if (Math.abs(fill - 0.965) < 0.012 && Math.abs(err) < 1.2) break;
    }
    placeShot();
    snapToShot();
  }

  // ------------------------------------------------------- chapter layouts --
  /* Every chapter's label arrangement, solved in one sitting against the one
   * fixed shot, then applied verbatim for as long as that chapter is on. The
   * solver sees, for each cast building: the roof it will have when the
   * chapter ends (the anchor), the roof it has when the chapter starts (the
   * far end of the leader's travel), the plate's measured size with whatever
   * caption this chapter puts in it, and the chrome. Facts about the year
   * never feed back in: a plate that cannot be placed goes dark for the whole
   * chapter, and that is the end of it. */
  let layouts = [];
  let litChapter = new Set();

  // Editorial placement calls, chapter by chapter — where a plate reads best
  // against this particular skyline: below a short building whose sky is busy
  // with a blocked bid's outline, above a building hemmed in by neighbours,
  // beside one with open plaza next door. Hints, not law: the solver may
  // defy one rather than cover a neighbour, collide, or cross a leader.
  const PLATE_HINTS = {
    reassembly: { echostar: { uy: 1 } },
    // T-Mobile's plate belongs over its roof; that sky only opens up if
    // Verizon's plate steps aside and Zayo's gets out of it entirely, and
    // Zayo's way down is only clear once Comcast's wide bid-caption plate
    // leans left. One reading decision, four plates.
    wireless: {
      voicestream: { uy: -1 },
      bellatlantic: { ux: -1 },
      comcast: { ux: -1, uy: 1 },
      zayo: { uy: 1 },
    },
    cable: { altice: { uy: 1 }, charter: { uy: 1 }, comcast: { ux: 1 } },
  };

  function pickCast(ch) {
    // A phone has room for about seven nameplates. The cast is capped up
    // front — the company whose bid the chapter is about first, then the
    // biggest spenders — and does not change until the chapter does.
    const room = chrome.side ? 99 : 7;
    return ch.framed.slice()
      .sort((a, b) => (ch.ghostOwners.has(a) ? 0 : 1) - (ch.ghostOwners.has(b) ? 0 : 1)
        || (b.total || 0) - (a.total || 0))
      .slice(0, room);
  }

  function blockRect(t, top) {
    const e = TOWER_W * 0.62;
    let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
    for (const dx of [-e, e]) {
      for (const dz of [-e, e]) {
        for (const y of [0.3, top]) {
          projectPx(t.x + dx, y, t.z + dz, P);
          if (P.behind) return null;
          x0 = Math.min(x0, P.x); x1 = Math.max(x1, P.x);
          y0 = Math.min(y0, P.y); y1 = Math.max(y1, P.y);
        }
      }
    }
    return { x0, y0, x1, y1, owner: t.id };
  }

  function solveChapters() {
    sizeCache = new Map();
    layouts = chapters.map((ch) => {
      const cast = pickCast(ch);
      const items = [];
      const buildings = [];
      const info = new Map();
      for (const t of cast) {
        const caption = ch.ghostCaption.get(t) || '';
        const html = plateHTMLFor(t, ch);
        const size = plateSize(html);
        const roofEnd = 0.16 + t.heightAt(ch.yearTo);
        // The building's box covers the tallest it stands at any point in the
        // chapter, blocked bids included, so a plate placed beside it stays
        // beside it even at the bid's peak.
        let peak = roofEnd;
        for (const p of t.ghostParts) {
          if (ghostLiveIn(p.deal, ch)) peak = Math.max(peak, 0.16 + t.heightAt(p.deal.year) + p.h + 0.4);
        }
        const rect = blockRect(t, peak);
        if (rect) buildings.push(rect);
        projectPx(t.x, roofEnd + 0.9, t.z, P);
        if (P.behind) continue;
        const ax = P.x;
        const ay = P.y;
        projectPx(t.x, 0.16 + t.heightAt(ch.yearFrom) + 0.2, t.z, P);
        items.push({
          id: t.id,
          ax,
          ay,
          tipX: P.behind ? undefined : P.x,
          tipY: P.behind ? undefined : P.y,
          hw: size.w / 2 + 8,
          hh: size.h / 2 + 8,
          // How far the building itself reaches from the anchor, so a plate
          // placed beside it clears the wall and one placed below it clears
          // the base — with a whole stem's length to spare.
          avoidX: rect ? Math.max(ax - rect.x0, rect.x1 - ax) : 0,
          avoidY: rect ? Math.max(0, rect.y1 - ay) : 0,
          prefer: (PLATE_HINTS[ch.id] || {})[t.id] || null,
          weight: (ch.ghostOwners.has(t) ? 1e12 : 0) + (t.total || 0) + 1,
          reach: (chrome.side ? 280 : 195) + size.w / 2,
        });
        info.set(t.id, { t, html, size, caption, ax, ay, rect });
      }
      // The Bell System's plaque is part of the same problem while it stands.
      if (ch.yearFrom < 1986) {
        const size = plateSize(MONO_HTML, 'tower-label tower-label--monument');
        projectPx(MONUMENT_X, 2.4, MONUMENT_Z, P);
        if (!P.behind) {
          items.push({
            id: MONO_ID,
            ax: P.x,
            ay: P.y,
            hw: size.w / 2 + 6,
            hh: size.h / 2 + 6,
            weight: 1e13,
            reach: (chrome.side ? 250 : 175) + size.w / 2,
          });
          info.set(MONO_ID, { size });
        }
      }
      const { boxes } = solveLabels(items, {
        width: stageW, height: stageH, chrome: chrome.rects, buildings,
      });
      return { boxes, info, items, buildings };
    });
  }

  /** Put one chapter's stored arrangement on screen, verbatim. Runs when the
   *  chapter changes and never while it plays. */
  function applyChapter() {
    const L = layouts[state.chapter];
    litChapter = new Set();
    if (!L) return;
    for (const t of towers) {
      const box = L.boxes.get(t.id);
      const inf = L.info.get(t.id);
      if (box && inf) {
        litChapter.add(t);
        if (t.htmlNow !== inf.html) { t.htmlNow = inf.html; t.el.innerHTML = inf.html; }
        t.el.classList.toggle('has-ghost', !!inf.caption);
        t.el.classList.remove('is-focus');
        t.plateBox = { cx: box.cx, cy: box.cy, w: inf.size.w, h: inf.size.h };
        t.el.style.transform = `translate(${Math.round(box.cx - inf.size.w / 2)}px, ${Math.round(box.cy - inf.size.h / 2)}px)`;
        t.el.classList.add('is-on');
      } else {
        t.plateBox = null;
        t.el.classList.remove('is-on', 'is-focus', 'has-ghost');
        hideLeader(t.lead);
      }
    }
    const mb = L.boxes.get(MONO_ID);
    const mi = L.info.get(MONO_ID);
    if (mb && mi) {
      monoBox = { cx: mb.cx, cy: mb.cy, w: mi.size.w, h: mi.size.h };
      monoEl.style.transform = `translate(${Math.round(mb.cx - mi.size.w / 2)}px, ${Math.round(mb.cy - mi.size.h / 2)}px)`;
    } else {
      monoBox = null;
      monoEl.classList.remove('is-on');
      hideLeader(monoLead);
    }
    root.dataset.layout = `${state.chapter}|${stageW}x${stageH}|${chrome.side ? 'side' : 'band'}`;
  }

  // -------------------------------------------------------------- playback --
  const state = {
    chapter: 0,
    year: START_YEAR,
    playing: false,
    userMoved: false,
    hovered: null,
    selected: null,
  };

  function setChapter(i, { play = true } = {}) {
    state.chapter = Math.min(chapters.length - 1, Math.max(0, i));
    const ch = chapters[state.chapter];
    state.year = ch.yearFrom;
    state.playing = play && ch.yearTo > ch.yearFrom;
    // Orbiting holds within a chapter but does not survive one: a new chapter
    // returns to the shot, so a single drag in 1984 cannot leave the next
    // four decades looking at the back of a building.
    state.userMoved = false;
    state.selected = null;
    snapToShot();
    applyChapter();
    onChapterChange(ch, state.chapter);
    refresh();
  }

  // ------------------------------------------------------------- per-frame --
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const selSet = new Set();

  function litNow() {
    if (state.selected) {
      selSet.clear();
      selSet.add(state.selected);
      return selSet;
    }
    return litChapter;
  }

  function build(dt = 0) {
    const lit = litNow();
    for (const t of towers) {
      // Fade rather than switch, so a chapter change reads as the city
      // handing the story on rather than as a light being flicked.
      const goal = lit.has(t) ? 1 : 0;
      t.glow += (goal - t.glow) * (dt ? 1 - Math.pow(0.004, dt) : 0);
      if (Math.abs(t.glow - t.lastGlow) > 0.004 || t.lastGlow === undefined) {
        t.lastGlow = t.glow;
        const k = LIT_OFF / LIT_ON + (1 - LIT_OFF / LIT_ON) * t.glow;
        for (const m of t.mats) {
          m.mat.emissiveIntensity = m.glow * k;
          m.mat.color.copy(m.dark).lerp(m.lit, t.glow);
        }
      }

      let top = PLINTH_H;
      for (const f of t.floors) {
        const g = Math.min(1, Math.max(0, (state.year - f.deal.year) / RISE_YEARS));
        if (g <= 0) {
          f.mesh.visible = false;
          if (f.band) f.band.visible = false;
          continue;
        }
        const k = easeOut(g);
        f.mesh.visible = true;
        f.mesh.scale.y = f.h * k;
        f.mesh.position.y = 0.16 + f.base + (f.h * k) / 2;
        top = f.base + f.h * k;
        if (f.band) {
          f.band.visible = k > 0.98;
          f.band.position.y = 0.16 + f.base + f.h * k - 0.045;
        }
      }
      t.topNow = top;
      t.roof.position.y = 0.16 + top + 0.09;

      // Announced a year out, blocked on the year itself, gone a year after —
      // at any moment only the deals actually in play are in the sky.
      for (const p of t.ghostParts) {
        const dy = state.year - p.deal.year;
        const rise = clamp01((dy + GHOST_BEFORE) / GHOST_BEFORE);
        const fall = clamp01(dy / GHOST_AFTER);
        const live = rise > 0 && fall < 1;
        p.node.visible = live && lit.has(t);
        p.hit.visible = p.node.visible;
        if (live) {
          const k = Math.max(0.001, rise * (1 - fall));
          p.shell.scale.y = p.h * k;
          p.lines.scale.y = p.h * k;
          p.node.position.y = 0.16 + top + (p.h * k) / 2 + 0.2;
          p.shell.material.opacity = 0.07 * (1 - fall);
          p.lines.material.opacity = 0.85 * (1 - fall * 0.7);
          p.hit.scale.y = p.h * k;
          p.hit.position.copy(p.node.position);
        }
        p.scar.visible = dy >= 0.85 && lit.has(t);
        if (p.scar.visible) p.scar.position.y = 0.16 + top + 0.035;
      }
      for (const p of t.pendingParts) p.node.visible = state.year >= p.deal.year - 0.6 && lit.has(t);
      for (const b of t.beaconParts) b.mesh.visible = state.year >= b.deal.year && lit.has(t);
    }

    // The monument stands until the breakup, then leaves its footprint, its
    // light going out with it.
    const gone = Math.min(1, Math.max(0, (state.year - 1984) / 0.8));
    const slab = monument.userData.slab;
    slab.scale.y = 1.6 * (1 - gone * 0.88);
    slab.position.y = (1.6 * (1 - gone * 0.88)) / 2;
    if (Math.abs(gone - (monument.userData.gone ?? -1)) > 0.004) {
      monument.userData.gone = gone;
      slab.material.emissiveIntensity = 0.22 * (1 - gone);
      slab.material.color.copy(monument.userData.stone).lerp(monument.userData.paving, gone);
    }
  }

  function traffic(dt) {
    for (const s of steam) {
      s.phase += dt * 0.55;
      const t = s.phase % 1;
      s.node.position.y = s.base + t * 3.4;
      s.node.scale.setScalar(1.4 + t * 2.6);
      s.node.material.opacity = 0.32 * (1 - t) * Math.min(1, t * 5);
    }
    for (const c of clouds) {
      c.a += c.speed * dt;
      c.node.position.set(Math.sin(c.a) * c.r, c.node.position.y, Math.cos(c.a) * c.r);
    }
    const length = span + GRID_STEP * 2;
    for (const c of cars) {
      c.s = (c.s + c.speed * dt) % length;
      const along = c.s - length / 2;
      const p = c.dir > 0 ? along : -along;
      if (c.horizontal) {
        c.node.position.set(p, 0.02, c.at + c.offset);
        c.node.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        c.node.position.set(c.at + c.offset, 0.02, p);
        c.node.rotation.y = c.dir > 0 ? 0 : Math.PI;
      }
    }
  }

  // The leader is the one thing that moves during a chapter: from the plate's
  // edge to the roof as it stands right now, with the dot taking both of its
  // coordinates from that same projected point.
  function setLeader(lead, box, px, py) {
    lead.dot.setAttribute('cx', px.toFixed(1));
    lead.dot.setAttribute('cy', py.toFixed(1));
    lead.dot.style.display = '';
    const dx = px - box.cx;
    const dy = py - box.cy;
    const k = Math.max(Math.abs(dx) / (box.w / 2 + 4), Math.abs(dy) / (box.h / 2 + 4));
    if (k <= 1.02) {
      lead.line.style.display = 'none';
      return;
    }
    lead.line.setAttribute('x1', (box.cx + dx / k).toFixed(1));
    lead.line.setAttribute('y1', (box.cy + dy / k).toFixed(1));
    lead.line.setAttribute('x2', px.toFixed(1));
    lead.line.setAttribute('y2', py.toFixed(1));
    lead.line.style.display = '';
  }

  function updateLeaders() {
    if (state.selected) {
      // Walked up to one building: a single floating plate above its roof,
      // placed per frame because the camera is its own shot here.
      const t = state.selected;
      const b = t.plateBox;
      if (b) {
        projectPx(t.x, 0.16 + t.topNow + 1.05, t.z, P);
        if (!P.behind) {
          b.cx = Math.min(Math.max(P.x, b.w / 2 + 8), stageW - b.w / 2 - 8);
          b.cy = Math.max(chrome.topH + b.h / 2 + 8, P.y - b.h / 2 - 16);
          t.el.style.transform = `translate(${Math.round(b.cx - b.w / 2)}px, ${Math.round(b.cy - b.h / 2)}px)`;
        }
        projectPx(t.x, 0.16 + t.topNow + 0.1, t.z, P);
        if (P.behind) hideLeader(t.lead); else setLeader(t.lead, b, P.x, P.y);
      }
      return;
    }
    for (const t of towers) {
      if (!t.plateBox) continue;
      projectPx(t.x, 0.16 + t.topNow + 0.1, t.z, P);
      if (P.behind) { hideLeader(t.lead); continue; }
      setLeader(t.lead, t.plateBox, P.x, P.y);
    }
    if (monoBox) {
      const show = state.year < 1984.9;
      monoEl.classList.toggle('is-on', show);
      if (show) {
        const gone = clamp01((state.year - 1984) / 0.8);
        projectPx(MONUMENT_X, 1.6 * (1 - gone * 0.88) + 0.05, MONUMENT_Z, P);
        if (P.behind) hideLeader(monoLead); else setLeader(monoLead, monoBox, P.x, P.y);
      } else {
        hideLeader(monoLead);
      }
    }
  }

  // Storey names for the one building you have walked up to. Interactive
  // state, not chapter state: they come and go with a click, never with the
  // clock.
  let floorsShownFor = null;

  function overlapsChrome(x, y, w, h) {
    for (const r of chrome.rects) {
      if (x + w > r.x0 && x < r.x1 && y + h > r.y0 && y < r.y1) return true;
    }
    return false;
  }

  function updateFloorLabels() {
    const sel = state.selected;
    if (floorsShownFor && floorsShownFor !== sel) {
      for (const f of floorsShownFor.floors) if (f.el) f.el.classList.remove('is-on');
    }
    floorsShownFor = sel;
    if (!sel) return;
    let prevTop = Infinity;
    for (const f of sel.floors) {
      if (!f.el) {
        f.el = document.createElement('span');
        f.el.className = 'floor-label';
        const nm = f.deal.target ? nameAt(f.deal.target, f.deal.year) : f.deal.title;
        f.el.innerHTML = `<b>${nm}</b><i>${yr(f.deal.year)} · ${money(f.deal.valueB)}</i>`;
        labelLayer.appendChild(f.el);
        f.size = plateSize(f.el.innerHTML, 'floor-label');
      }
      let on = f.mesh.visible && f.mesh.scale.y >= f.h * 0.9;
      if (on) {
        projectPx(sel.x + f.dx + 0.6, 0.16 + f.base + f.h / 2, sel.z, P);
        const x = P.x + 10;
        const y = P.y - f.size.h / 2;
        on = !P.behind
          && y + f.size.h < prevTop - 2
          && y > chrome.topH + 4
          && x + f.size.w < stageW - 6
          && !overlapsChrome(x, y, f.size.w, f.size.h);
        if (on) {
          f.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
          prevTop = y;
        }
      }
      f.el.classList.toggle('is-on', on);
    }
  }

  let running = false;
  let last = performance.now();

  function loop() {
    if (!running) return;
    requestAnimationFrame(loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    const ch = chapters[state.chapter];
    if (state.playing) {
      state.year = Math.min(ch.yearTo, state.year + ((ch.yearTo - ch.yearFrom) / chapterSeconds(ch)) * dt);
      if (state.year >= ch.yearTo - 1e-6) { state.playing = false; onChapterEnd(state.chapter); }
      onYear(state.year);
    }

    if (!state.userMoved) {
      // Hold the shot exactly. No drift, no easing: a camera that is still is
      // a layout that is still.
      const g = state.selected ? focusGoal : shot;
      camera.position.copy(g.pos);
      controls.target.copy(g.target);
      camera.lookAt(g.target);
    } else {
      controls.update();
    }

    build(dt);
    traffic(dt);
    updateLeaders();
    updateFloorLabels();

    ao.uProjInv.value.copy(camera.projectionMatrixInverse);
    renderer.setRenderTarget(sceneTarget);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(resolveScene, resolveCam);
  }

  function refresh() {
    build();
    traffic(0);
    updateLeaders();
    updateFloorLabels();
    onYear(state.year);
  }

  // ---------------------------------------------------------- interaction --
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function pick(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(pointer, camera);
    for (const hit of ray.intersectObjects(picks, false)) {
      if (hit.object.parent?.visible === false) continue;
      if (!hit.object.visible && !hit.object.userData.deal) continue;
      return hit.object.userData;
    }
    return null;
  }

  const describe = (data) => (!data ? null : {
    deal: data.deal,
    company: data.company,
    tower: data.tower && !data.deal ? {
      name: data.tower.name,
      total: data.tower.total,
      floors: data.tower.floors.length,
      absorbed: data.tower.absorbed,
      since: data.tower.born,
      pending: data.tower.pending.length,
      blocked: data.tower.ghosts.length,
      style: data.tower.style.label,
    } : undefined,
  });

  function applySelection(t) {
    for (const o of towers) {
      if (o === t) continue;
      o.plateBox = null;
      o.el.classList.remove('is-on', 'is-focus');
      hideLeader(o.lead);
    }
    monoEl.classList.remove('is-on');
    hideLeader(monoLead);
    if (!t) return;
    const L = layouts[state.chapter];
    const inf = L && L.info.get(t.id);
    const html = inf ? inf.html : `<b>${t.name.replace(/\s*\(.*\)$/, '')}</b>`;
    if (t.htmlNow !== html) { t.htmlNow = html; t.el.innerHTML = html; }
    t.el.classList.toggle('has-ghost', !!(inf && inf.caption));
    const size = inf ? inf.size : plateSize(html);
    t.plateBox = { cx: stageW / 2, cy: chrome.topH + size.h, w: size.w, h: size.h };
    t.el.classList.add('is-on', 'is-focus');
  }

  function focusTower(t) {
    state.selected = t;
    state.userMoved = false;
    applySelection(t);
    const h = Math.max(2.2, t.heightAt(state.year));
    const vTan = Math.tan((camera.fov * Math.PI) / 360);
    focusGoal.target.set(t.x, h * 0.52, t.z);
    const dist = Math.max((h / 2 + 3.5) / vTan, 15) * 1.4;
    const a = Math.atan2(t.x, t.z + 30);
    const pitch = 0.2;
    focusGoal.pos.set(
      t.x + Math.sin(a) * Math.cos(pitch) * dist,
      Math.max(3, focusGoal.target.y + Math.sin(pitch) * dist),
      t.z + Math.cos(a) * Math.cos(pitch) * dist,
    );
    camera.position.copy(focusGoal.pos);
    controls.target.copy(focusGoal.target);
    camera.lookAt(focusGoal.target);
    camera.updateMatrixWorld(true);
  }

  renderer.domElement.addEventListener('pointermove', (e) => {
    const found = pick(e);
    const t = found?.tower || null;
    if (t !== state.hovered) {
      if (state.hovered?.el) {
        state.hovered.el.classList.toggle('is-focus', state.hovered === state.selected);
      }
      state.hovered = t;
      if (t?.el && t.plateBox) t.el.classList.add('is-focus');
    }
    renderer.domElement.style.cursor = found ? 'pointer' : 'grab';
    onHover(describe(found), e);
  });
  renderer.domElement.addEventListener('pointerleave', () => { state.hovered = null; onHover(null); });

  /* Taking the camera means dragging it, not touching it. On a phone a tap is
   * how you interact with anything at all, so only a drag past a few pixels —
   * or a pinch, or the wheel — counts as "I want to look somewhere else". */
  let dragFrom = null;
  let squelchClick = false;
  let pointersDown = 0;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    pointersDown++;
    if (pointersDown > 1) { state.userMoved = true; squelchClick = true; }
    dragFrom = { x: e.clientX, y: e.clientY };
    squelchClick = pointersDown > 1;
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!dragFrom) return;
    if (Math.abs(e.clientX - dragFrom.x) + Math.abs(e.clientY - dragFrom.y) > 8) {
      state.userMoved = true;
      squelchClick = true;
      dragFrom = null;
    }
  });
  addEventListener('pointerup', () => { pointersDown = Math.max(0, pointersDown - 1); dragFrom = null; });
  addEventListener('pointercancel', () => { pointersDown = Math.max(0, pointersDown - 1); dragFrom = null; });
  renderer.domElement.addEventListener('wheel', () => { state.userMoved = true; }, { passive: true });

  renderer.domElement.addEventListener('click', (e) => {
    if (squelchClick) { squelchClick = false; return; }
    const found = pick(e);
    if (!found) {
      if (state.selected) {
        state.selected = null;
        applyChapter();
        if (!state.userMoved) snapToShot();
      }
      onPick(null, e);
      return;
    }
    if (found.tower) focusTower(found.tower);
    onPick(describe(found), e);
  });

  // ---------------------------------------------------------------- resize --
  function resize() {
    stageW = stage.clientWidth || innerWidth;
    stageH = stage.clientHeight || innerHeight;
    applyChrome();
    renderer.setSize(stageW, stageH);
    const buf = renderer.getDrawingBufferSize(new THREE.Vector2());
    sceneTarget.setSize(buf.x, buf.y);
    ao.uResolution.value.copy(buf);
    ao.uProjScale.value = 0.5 * buf.y * camera.projectionMatrix.elements[5];
    ao.uProjInv.value.copy(camera.projectionMatrixInverse);
    leaderSvg.setAttribute('width', stageW);
    leaderSvg.setAttribute('height', stageH);

    // Refit and re-solve everything against the new stage — the only event,
    // besides opening, that is allowed to move the shot or the plates. If the
    // reader has taken the camera somewhere, leave it with them; the solved
    // layouts wait for the shot they were made for.
    const keep = state.userMoved || !!state.selected;
    const pos = camera.position.clone();
    const quat = camera.quaternion.clone();
    const tgt = controls.target.clone();
    fitShot();
    solveChapters();
    if (keep) {
      camera.position.copy(pos);
      camera.quaternion.copy(quat);
      controls.target.copy(tgt);
      camera.updateMatrixWorld(true);
    }
    if (state.selected) applySelection(state.selected);
    else applyChapter();
    refresh();
  }

  // --------------------------------------------------------------- hooks --
  let onChapterChange = () => {};
  let onChapterEnd = () => {};
  let onYear = () => {};
  let onHover = () => {};
  let onPick = () => {};

  const api = {
    chapters,
    state,
    towers,
    start() { running = true; last = performance.now(); resize(); loop(); },
    stop() { running = false; },
    resize,
    setChapter,
    play() {
      const ch = chapters[state.chapter];
      if (state.year >= ch.yearTo - 1e-6) state.year = ch.yearFrom;
      state.playing = true;
    },
    pause() { state.playing = false; },
    scrubTo(year) {
      state.playing = false;
      state.year = year;
      const idx = chapters.findIndex((c, i) => year <= c.yearTo || i === chapters.length - 1);
      if (idx >= 0 && idx !== state.chapter) {
        state.chapter = idx;
        state.userMoved = false;
        state.selected = null;
        snapToShot();
        applyChapter();
        onChapterChange(chapters[idx], idx);
      }
      refresh();
    },
    resetView() {
      state.userMoved = false;
      state.selected = null;
      applyChapter();
      snapToShot();
    },
    /** One chapter's solved arrangement — for the QA harnesses. */
    layout(i = state.chapter) {
      const L = layouts[i];
      if (!L) return null;
      const out = [];
      for (const [id, inf] of L.info) {
        const box = L.boxes.get(id) || null;
        out.push({ id, ax: inf.ax, ay: inf.ay, w: inf.size.w, h: inf.size.h, box, rect: inf.rect || null });
      }
      out.items = L.items;
      out.buildings = L.buildings;
      return out;
    },
    /** What the story believes right now — for the QA harnesses. */
    probe() {
      return {
        chapter: state.chapter,
        year: +state.year.toFixed(3),
        camera: camera.position.toArray().map((v) => +v.toFixed(4)),
        target: controls.target.toArray().map((v) => +v.toFixed(4)),
        lit: [...litChapter].map((t) => t.id).sort(),
        selected: state.selected ? state.selected.id : null,
        chrome: { ...chrome, rects: chrome.rects, free: chrome.free },
      };
    },
    dispose() {
      running = false;
      controls.dispose();
      sceneTarget.dispose();
      resolve.geometry.dispose();
      resolve.material.dispose();
      renderer.dispose();
      for (const d of disposables) d.dispose?.();
      stage.replaceChildren();
      labelLayer.replaceChildren();
    },
    on(name, fn) {
      if (name === 'chapter') onChapterChange = fn;
      else if (name === 'chapterEnd') onChapterEnd = fn;
      else if (name === 'year') onYear = fn;
      else if (name === 'hover') onHover = fn;
      else if (name === 'pick') onPick = fn;
    },
  };

  if (typeof window !== 'undefined') window.__STORY = api;
  return api;
}
