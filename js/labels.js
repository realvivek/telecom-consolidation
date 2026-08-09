/*  Label layout for the city.
 *
 *  The problem is point-feature label placement: each building has an anchor on
 *  screen and a box that has to go somewhere near it without colliding with
 *  anything, and with a leader that reaches the anchor without crossing another
 *  leader or running through another box.
 *
 *  Two things about the shape of the problem decide the design.
 *
 *  It is not a per-label decision. A greedy pass — every label taking the first
 *  free slot in its own order of preference — leaves configurations that are
 *  individually reasonable and collectively wrong: the label placed fourth has
 *  nowhere to go that does not cross the label placed second, and no amount of
 *  refining the fourth one's preferences fixes that, because the answer is for
 *  the second one to move. So the solver scores the whole arrangement and then
 *  improves it, moving one label at a time to whichever slot lowers the total,
 *  until nothing moves. With six or eight labels that converges in a fraction of
 *  a millisecond and it converges to an arrangement without crossings, which
 *  greedy placement simply cannot promise.
 *
 *  And it is not a per-frame decision. Nothing here reads the clock. The caller
 *  hands in anchors that hold for a whole chapter and gets back a table of
 *  positions; every frame of that chapter then draws the same table. A layout
 *  that is recomputed sixty times a second from live projections is a layout
 *  that can change sixty times a second, and no amount of rounding the inputs
 *  makes it stop — the fix is not to recompute it.
 */

/** Where a box may sit relative to its anchor: eight directions, five
 *  distances, nearest first, with above preferred to beside and beside to
 *  below. `r` counts box-widths out — the far rings are what let a plate
 *  stand clear of a short building and reach it with a stem. */
export const SLOTS = (() => {
  const out = [];
  for (let r = 1; r <= 5; r++) {
    for (const [ux, uy] of [[0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1], [0, 1]]) {
      out.push({ ux, uy, r, near: r + (uy > 0 ? 0.7 : uy === 0 ? 0.3 : 0) + Math.abs(ux) * 0.1 });
    }
  }
  return out.sort((a, b) => a.near - b.near);
})();

const overlap = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0))
  * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

const turn = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));

/** Do two segments properly cross? */
export function crosses(a, b) {
  return turn(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1) !== turn(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2)
    && turn(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1) !== turn(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2);
}

/** Does a segment pass through a rectangle? */
function throughRect(s, r) {
  const e = [
    { x1: r.x0, y1: r.y0, x2: r.x1, y2: r.y0 },
    { x1: r.x1, y1: r.y0, x2: r.x1, y2: r.y1 },
    { x1: r.x1, y1: r.y1, x2: r.x0, y2: r.y1 },
    { x1: r.x0, y1: r.y1, x2: r.x0, y2: r.y0 },
  ];
  return e.some((edge) => crosses(s, edge));
}

// What each kind of fault costs. Overlaps and interface collisions are faults
// the arrangement must not end with — they are priced so that no amount of
// saved travel can make one worth keeping; crossings and covered buildings are
// things it should trade several pixels of travel to avoid.
const W_OVERLAP = 4000;    // flat, per overlapping pair
const W_OVERLAP_AREA = 0.6; // and per px² of it, so deeper overlaps cost more
const W_CHROME = 4000;
const W_OFF = 6000;
const W_BUILDING = 900;
// Covering your own building is cheaper than covering someone else's — the
// name plainly belongs to it — but it still hides the very thing it names, so
// the plate should stand off it with a stem whenever the frame has the room.
const W_OWN = 800;
const W_CROSS = 2600;
const W_THROUGH = 2200;
const W_TRAVEL = 1.0;      // per pixel from the anchor

/** The rect a slot puts an item's box in. The 16px-per-ring pad is the
 *  minimum stem: a plate that touches the thing it names has no visible
 *  leader at all. `avoidX`/`avoidY` are the half-width and downward extent of
 *  the thing being named, in pixels from the anchor — a plate beside a
 *  building must clear its wall, not just its centre line, and a plate below
 *  it must stand under its base, so the offsets are measured from the
 *  building's edge rather than from the anchor point. Upward needs no
 *  clearance: the anchor already sits above the roof. */
function rectAt(item, slot) {
  const gx = slot.ux !== 0 ? (item.avoidX || 0) : 0;
  const gy = slot.uy > 0 ? (item.avoidY || 0) : 0;
  const cx = item.ax + slot.ux * (item.hw + gx + 16 * slot.r);
  const cy = item.ay + slot.uy * (item.hh + gy + 16 * slot.r);
  return { cx, cy, x0: cx - item.hw, x1: cx + item.hw, y0: cy - item.hh, y1: cy + item.hh };
}

/** The leaders a placement implies: one to the anchor, one to where the leader
 *  points at the start of the chapter. Between them they bracket every line the
 *  chapter will draw, so an arrangement clear of both is clear throughout. */
function linesFor(item, box) {
  const out = [{ x1: box.cx, y1: box.cy, x2: item.ax, y2: item.ay }];
  if (item.tipX !== undefined
    && (Math.abs(item.tipX - item.ax) > 2 || Math.abs(item.tipY - item.ay) > 2)) {
    out.push({ x1: box.cx, y1: box.cy, x2: item.tipX, y2: item.tipY });
  }
  return out;
}

/** Everything one placement costs, given where the others are. */
function costOf(i, items, boxes, env) {
  const item = items[i];
  const box = boxes[i];
  if (!box) return 0;
  let c = 0;
  if (box.x0 < 4 || box.x1 > env.width - 4 || box.y0 < 4 || box.y1 > env.height - 4) c += W_OFF;
  for (const r of env.chrome) if (overlap(box, r)) c += W_CHROME;
  for (const r of env.buildings) {
    if (overlap(box, r)) c += r.owner === item.id ? W_OWN : W_BUILDING;
  }
  c += Math.hypot(box.cx - item.ax, box.cy - item.ay) * W_TRAVEL;

  const mine = linesFor(item, box);
  for (let j = 0; j < items.length; j++) {
    if (j === i || !boxes[j]) continue;
    const ov = overlap(box, boxes[j]);
    if (ov > 1) c += W_OVERLAP + ov * W_OVERLAP_AREA;
    const theirs = linesFor(items[j], boxes[j]);
    for (const a of mine) {
      for (const b of theirs) if (crosses(a, b)) c += W_CROSS;
      if (throughRect(a, boxes[j])) c += W_THROUGH;
    }
    // and their leader through my box
    for (const b of theirs) if (throughRect(b, box)) c += W_THROUGH;
  }
  return c;
}

/** Faults that must not survive: an arrangement still carrying one of these for
 *  a given label means that label cannot be drawn. Boxes may not overlap each
 *  other, the interface, or the frame's edge — and leaders may not cross each
 *  other or run through another label's box. The leaders checked are the two
 *  that bracket everything the chapter will draw (see `linesFor`), so an
 *  arrangement that passes here stays clean for the whole chapter. */
function hardFault(i, items, boxes, env) {
  const box = boxes[i];
  if (!box) return true;
  if (box.x0 < 4 || box.x1 > env.width - 4 || box.y0 < 4 || box.y1 > env.height - 4) return true;
  for (const r of env.chrome) if (overlap(box, r)) return true;
  const mine = linesFor(items[i], box);
  for (let j = 0; j < items.length; j++) {
    if (j === i || !boxes[j]) continue;
    if (overlap(box, boxes[j]) > 1) return true;
    const theirs = linesFor(items[j], boxes[j]);
    for (const a of mine) {
      for (const b of theirs) if (crosses(a, b)) return true;
      if (throughRect(a, boxes[j])) return true;
    }
    for (const b of theirs) if (throughRect(b, box)) return true;
  }
  return false;
}

/**
 *  Place a set of labels.
 *
 *  `items`  : [{ id, ax, ay, hw, hh, tipX?, tipY?, weight, reach }]
 *             ax/ay is the anchor in stage pixels; weight orders who gets first
 *             refusal when the frame genuinely cannot hold everyone; reach caps
 *             how far the box may sit from its anchor.
 *  `env`    : { width, height, chrome: [rect], buildings: [rect with .owner] }
 *
 *  Returns  { boxes: Map(id -> {cx, cy}), dropped: Set(id) }.
 */
export function solveLabels(items, env) {
  const n = items.length;
  const boxes = new Array(n).fill(null);
  const options = items.map((it) => SLOTS
    .map((s) => rectAt(it, s))
    .filter((b) => Math.hypot(b.cx - it.ax, b.cy - it.ay) <= it.reach));

  // Seed: each label in turn takes its cheapest slot given what is already down.
  const order = items.map((_, i) => i).sort((a, b) => items[b].weight - items[a].weight);
  for (const i of order) {
    let best = null; let bestCost = Infinity;
    for (const b of options[i]) {
      boxes[i] = b;
      const c = costOf(i, items, boxes, env);
      if (c < bestCost) { bestCost = c; best = b; }
    }
    boxes[i] = best || options[i][0] || null;
  }

  // Improve: move one label at a time to whichever slot lowers the total, until
  // a whole pass changes nothing. This is what gets rid of the crossings a
  // greedy seed leaves behind — the label that has to move is usually not the
  // one that is suffering.
  const total = () => {
    let t = 0;
    for (let i = 0; i < n; i++) t += costOf(i, items, boxes, env);
    return t;
  };
  let now = total();
  for (let pass = 0; pass < 12; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      const was = boxes[i];
      let best = was; let bestTotal = now;
      for (const b of options[i]) {
        if (b === was) continue;
        boxes[i] = b;
        const t = total();
        if (t < bestTotal - 0.5) { bestTotal = t; best = b; }
      }
      boxes[i] = best;
      if (best !== was) { now = bestTotal;moved = true; }
    }
    if (!moved) break;
  }

  // Repair before giving anything up: a label still carrying a hard fault
  // tries every slot it has for one that carries none, taking the cheapest.
  // Repeated, because clearing one label can clear — or make room for —
  // another. The improvement loop above minimises cost and can happily park
  // in a minimum that still holds a fault; this pass cares about nothing
  // except getting to zero faults.
  for (let pass = 0; pass < 4; pass++) {
    let faults = 0;
    let moved = false;
    for (const i of order) {
      if (!boxes[i] || !hardFault(i, items, boxes, env)) continue;
      faults++;
      const was = boxes[i];
      let best = null;
      let bestCost = Infinity;
      for (const b of options[i]) {
        boxes[i] = b;
        if (hardFault(i, items, boxes, env)) continue;
        const c = costOf(i, items, boxes, env);
        if (c < bestCost) { bestCost = c; best = b; }
      }
      if (best) { boxes[i] = best; moved = true; faults--; } else boxes[i] = was;
    }
    if (!faults || !moved) break;
  }

  // Anything still carrying a hard fault cannot be drawn. Give up the lightest
  // first and re-check, so the biggest company is the last to lose its name —
  // and after every loss, let the survivors try to repair again before anyone
  // else is given up.
  const dropped = new Set();
  const byWeight = items.map((_, i) => i).sort((a, b) => items[a].weight - items[b].weight);
  for (const i of byWeight) {
    if (boxes[i] && hardFault(i, items, boxes, env)) {
      let best = null;
      let bestCost = Infinity;
      for (const b of options[i]) {
        boxes[i] = b;
        if (hardFault(i, items, boxes, env)) continue;
        const c = costOf(i, items, boxes, env);
        if (c < bestCost) { bestCost = c; best = b; }
      }
      if (best) { boxes[i] = best; continue; }
      boxes[i] = null;
      dropped.add(items[i].id);
    }
  }

  const out = new Map();
  for (let i = 0; i < n; i++) if (boxes[i]) out.set(items[i].id, { cx: boxes[i].cx, cy: boxes[i].cy });
  return { boxes: out, dropped };
}
