/* ====================================================================
 * babel-core -- the single source of truth for the Library of Babel.
 *
 * Everything in here is a pure function of its arguments. No DOM, no
 * clock, no randomness, no I/O (LIB-G-020, LIB-G-021). Three consumers
 * share it and MUST NOT re-implement any of it:
 *
 *   1. the WebGL prototype (app/babel-phase1.html) -- inlined by
 *      core/build.mjs, and its GLSL half emitted from core/babel-glsl.mjs
 *   2. the agent traversal skill -- imports this module directly
 *   3. core/test-core.mjs -- asserts 1 and 2 agree, over shared vectors
 *
 * The layout half below was lifted verbatim out of the prototype, which
 * had carried it as a hand-synced twin of the GLSL. That drift already
 * produced real bugs (walls where the renderer drew doorways), which is
 * why this file exists. Edit here, run the tests, rebuild -- never edit
 * the copy in the HTML.
 * ==================================================================== */

/* Stamped onto every transcript and every vector file. A run recorded
   under one version replays only against that version: a rules change
   must break a replay loudly rather than invalidate it quietly. Bump it
   whenever the lattice, the corpus or the seam changes behaviour. */
const CORE_VERSION = "0.8.0";

/* ---- lattice constants (verbatim from the prototype) --------------- */
const G = {
  BOOK_W:    0.052,   // 35 volumes -> a 1.82 m run
  RUN_HALF:  0.910,
  UP_C:      0.935,   // bookcase end uprights
  UP_HW:     0.025,
  CASE_HALF: 0.960,   // case stops 0.09 short of the wall end, so corners read
  HALF_WALL: 1.050,
  APO_ROOM:  1.819,   // gallery: 3.64 m across
  APO_STAIR: 2.100,   // stairwell: roomier, to take a 3.2 m flight
  APO_SHAFT: 2.300,
  R_CELL:    2.793,
  CENTRE_D:  4.838,
  HALF_D:    2.419,
  PASS_HW:   0.52,
  HALL_HW:   0.80,
  STAIR_RUN: 2.419,   /* exactly the cell radius: the flight then starts at
                         floor level on the cell boundary and ends at the next
                         storey's level on the far one, so both thresholds are
                         flush. At 3.10 it overhung into the galleries, where
                         ground-following does not apply, and you met a 0.56 m
                         step walking in. 4.84 m run for 2.60 m, about 28 deg. */
  STAIR_HW:  0.62,    // the flight is a 1.24 m corridor cut in rock, not a well
  STAIR_EXT: 0.75,    /* the corridor runs past the cell boundary to meet the
                         gallery's doorway. Ending it exactly on the boundary
                         capped it with a face, so from inside the stair the
                         entrance rendered as a wall you could still walk
                         through. The tread is clamped, so the overhang is
                         flat and level with the floor it opens onto. */
  /* The corridor: the same cut through the rock as the stair, without the
     climb (LIB-P-020, "narrow"). Same half-width and the same overhang past
     the boundary, for the same reason the stair needs one. */
  CORR_HW:   0.62,
  CORR_EXT:  0.75,
  /* An alcove is a recess in the corridor wall, not a room: 0.80 m across
     the opening and 0.62 m deep, which is a closet you can stand in and not
     one you could lie down in (LIB-P-021, "very small ... sleep standing up"). */
  ALC_HW:    0.40,
  ALC_D:     0.62,
  ALC_H:     2.00,
  H_ROOM:    2.10,
  H_FLOOR:   2.60,
  EYE:       1.60,
  RADIUS:    0.24,
  /* Shelving depths and pitches. The shader had these as its own literals
     until the reticule needed them: a ray aimed at the case back rather
     than the spine faces is off by 0.18 * tan(angle) along the wall, which
     is three books at 45 degrees and six at 60. */
  BOOK_D:     0.20,   // a spine's depth at full; 0.8x at the shallowest
  CARC_D:     0.26,   // the casework the books stand in
  SHELF_P:    0.40,   // shelf pitch
  SHELF_BASE: 0.05    // the first shelf's height above the floor
};
const P_OPEN  = 32768;   // 0.50 * 65536
/* Half the vertical the Library had, and half again as many wells to look
   down. Climbing should be something you go and find, not something you
   trip over: at 12% a flight was never more than a couple of rooms away and
   the Library read as a staircase with galleries attached.
   Why not further. A shaft is impassable, so raising its share fragments a
   storey, and the cost lands on the walk to the nearest flight that works.
   Measured over a 111x111 sample, as rooms walked to reach one:
       2% / 12%   mean 1.6, none stranded      (as it was)
       3% /  9%   mean 2.0, none stranded      (this)
       4% /  8%   mean 2.1, 0.9% stranded
       4% /  6%   mean 2.5, 1.8% stranded
   "Stranded" is a room with no working flight inside thirty. The frontier
   is at 3% shafts; past it the number stops being zero. */
const P_SHAFT = 1966;    // 0.03 -- a shaft view in about 1 room in 12
const P_STAIR = 7864;    // 0.03 + 0.09
/* The corridor's band is taken from the TOP of the range rather than
   continued from the stairwell's, and that is deliberate. Continuing the
   ascending chain makes the type of every gallery a function of where this
   threshold lands: a 10% band starting where the flights end swallows cell
   15,94 -- hash lane 16563 -- and the crimson volume with it. Taken from the
   top, the band can be widened or narrowed to taste, and the shaft and
   stairwell shares moved, without touching the landmark. Only the share of
   galleries changes. 0.10 * 65536 = 6554.                                  */
const P_CORR  = 58982;   // 65536 - 6554: a corridor in about 1 cell in 10
const CRIM = { q: 15, r: 94, floor: 0, wall: 1, shelf: 2, slot: 17 };
const GAP = { WALL:0, PASSAGE:1, HALL:2, SHAFT:3 };
/* CORRIDOR is a room you stand in, unlike the stairwell, which is a move
   you make. It has two doorways, on its own axis, and no shelves. */
const TYPE = { GALLERY:0, SHAFT:1, STAIRWELL:2, STUDY:3, CORRIDOR:4 };

/* ---- hashes: bit-identical mirror of the GLSL --------------------- */
const u32 = x => x >>> 0;
function uhash(x){
  x = u32(x);
  x = u32(x ^ (x >>> 16)); x = u32(Math.imul(x, 0x7feb352d));
  x = u32(x ^ (x >>> 15)); x = u32(Math.imul(x, 0x846ca68b));
  return u32(x ^ (x >>> 16));
}
const DIRS = [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]];
const DIRW = [[0.8660254,0.5],[0.8660254,-0.5],[0,-1],
              [-0.8660254,-0.5],[-0.8660254,0.5],[0,1]];
/* Two 16-bit lanes. The q lane is MASKED: unmasked, a q past 32,767 carried
   into the r lane, and cellKey(32768, 0) was cellKey(-32768, 1) -- not the
   lattice's period, a collision between unrelated cells. Masked, each axis
   simply repeats every 65,536 cells, which r always did (the shift drops its
   overflow). Nothing inside the lanes moves. */
const cellKey = (q,r) => uhash(u32(((q + 32768) & 0xFFFF) | ((r + 32768) << 16)));
/* cellType is a fact about (q,r) and cannot see a floor, so every type it
   returns is a COLUMN running the whole height of the Library. For a shaft
   and a flight that is required -- a stair has to arrive at a doorway on
   every storey or it climbs into a floor. For a reading room it was an
   accident, and a visible one: find one and you have found one on every
   floor above and below it, which is a shortcut the Library should not be
   handing out. Seen first in the atlas, where the rare pale rooms stack
   into columns you can pick out at a glance. */
function cellType(q,r){
  const h = cellKey(q,r) >>> 16;
  if (h < P_SHAFT) return TYPE.SHAFT;
  if (h < P_STAIR) return TYPE.STAIRWELL;
  if (h >= P_CORR) return TYPE.CORRIDOR;
  return TYPE.GALLERY;
}
/* Which galleries are furnished, decided per storey.
 *
 * This is safe to move and nothing else is, because a reading room is not
 * part of the structure: openGround counts it as open ground, axisEnd
 * returns the same 1 for it as for a gallery, and gapAt does not mention
 * STUDY at all. So which rooms are furnished changes no gap, no axis, no
 * route -- a claim the suite checks rather than takes on trust.
 *
 * Not random: a hash of the cell AND the storey. The same room on the same
 * floor is the same room for anyone, for ever, which is what makes a
 * citation worth anything. What it stops being is correlated with the
 * floors above and below.
 *
 * The rate is over galleries rather than over all cells, so it reads
 * higher than the 0.02 it replaces while landing on the same number of
 * rooms. */
const P_ROOM = 1819;     // 0.0278 of galleries -- the same 2.1% of cells as the column rule
const studyRoll = (q, r, fl) =>
  uhash(u32(cellKey(q, r) ^ u32(Math.imul(fl + 32768, 374761393)) ^ 0x2545f491));
const studyAt = (q, r, fl) =>
  cellType(q, r) === TYPE.GALLERY && (studyRoll(q, r, fl) >>> 16) < P_ROOM;
/* What the room IS, as opposed to what the column is. Everything that reads
   a cell to draw it, furnish it or describe it wants this; everything that
   reads a cell to work out where a wall goes wants cellType. */
const roomAt = (q, r, fl) => studyAt(q, r, fl) ? TYPE.STUDY : cellType(q, r);
/* Footprints of whatever this reading room holds, so you cannot walk through
   the furniture. Same kits, same anchor, same order as the shader.       */
/* stair axis and rise, mirroring the shader */
const openGround = t => t === TYPE.GALLERY || t === TYPE.STUDY || t === TYPE.CORRIDOR;
/* One pass: any axis with open ground at both ends, a corridor counting as
   open ground. The stairwell does not go looking for a corridor -- the
   corridor comes to it, by asking this function for its axis. */
function axisOf(q, r){
  const base = uhash(u32(cellKey(q,r) ^ 0x5bf03635)) % 3;
  for (let k = 0; k < 3; k++){
    const a = (base + k) % 3;
    if (openGround(cellType(q + DIRS[a][0],   r + DIRS[a][1])) &&
        openGround(cellType(q + DIRS[a+3][0], r + DIRS[a+3][1]))) return a;
  }
  return base;
}
const riseOf = (q,r) => (uhash(u32(cellKey(q,r) ^ 0x27d4eb2d)) & 1) === 0 ? 1 : -1;

/* ---- the corridor -------------------------------------------------- *
 * Borges's hallway: the narrow passage between two galleries, holding a
 * mirror, a latrine and somewhere to sleep standing up (LIB-P-020..023).
 * It is built like the stairwell -- a cut through solid rock, open only on
 * its own axis, and those two doorways are structural rather than hashed --
 * but it has no rise, so it is a place and not a move.
 *
 * The axis is chosen in two passes. First an axis with a flight of stairs at
 * one end *whose own axis agrees*, because the text puts the stairway in the
 * hallway and this is as close as a cell-per-stair layout gets to it. Then
 * any axis with somewhere to walk at both ends.
 *
 * That first pass calls axisOf on a neighbour, from inside a function gapAt
 * calls, which cellDesc calls six times, which the shader calls for every
 * cell a ray enters. It was suspected of the 127-second shader link and
 * acquitted -- the cause was two call sites in main(), §17.13 -- so it is
 * back, having been measured rather than assumed: it leaves 1.3% of
 * corridors open at one end against 7.2% for the flat version, and puts a
 * flight at the end of 1 corridor in 5 either way. The six ends are resolved
 * once into `e` and both passes then read bits, which halves the axisEnd
 * calls; keep it that way.                                                */
function axisEnd(q, r, a, i){          // 0 nothing . 1 open ground . 2 a flight
  const nq = q + DIRS[i][0], nr = r + DIRS[i][1], t = cellType(nq, nr);
  if (t === TYPE.GALLERY || t === TYPE.STUDY) return 1;
  if (t === TYPE.STAIRWELL && a === axisOf(nq, nr)) return 2;
  return 0;                            // a shaft, or another corridor
}
function corridorAxis(q, r){
  const base = uhash(u32(cellKey(q,r) ^ 0x1d3f9a7b)) % 3;
  let e = 0;                           // three axes, two ends, two bits each
  for (let k = 0; k < 3; k++){
    const a = (base + k) % 3;
    e |= axisEnd(q, r, a, a)     << (k * 4);
    e |= axisEnd(q, r, a, a + 3) << (k * 4 + 2);
  }
  for (let pass = 0; pass < 2; pass++)
    for (let k = 0; k < 3; k++){
      const e0 = (e >> (k * 4)) & 3, e1 = (e >> (k * 4 + 2)) & 3;
      if (e0 !== 0 && e1 !== 0 && (pass === 1 || e0 === 2 || e1 === 2))
        return (base + k) % 3;
    }
  return base;                         // walled at one or both ends; rare
}

/* What stands in the two recesses, one to each side at the corridor's
   midpoint. Both may be empty: most corridors are just a corridor.
   Floor-dependent, unlike the axis -- the same shaft of rock is cut the
   same way on every storey, but it is not the same closet ninety floors up.
   These four numbers are the tuning knobs; nothing else decides how often
   you meet a mirror. */
const ALCOVE = { NONE:0, MIRROR:1, LATRINE:2, CLOSET:3 };
const ALCOVE_NAME = ["nothing", "mirror", "latrine", "empty closet"];
const P_ALC_NONE = 39322;              // 0.60 of corridors hold nothing
const P_ALC_ONE  = 58982;              // 0.30 hold one, 0.10 hold a facing pair
const corrKey = (q,r,fl) => uhash(u32(cellKey(q,r) ^ u32(Math.imul(fl + 32768, 0x7ed55d16))));
/* side 0 is +v (left, looking uphill along the axis), side 1 is -v */
function alcoveAt(q, r, fl, side){
  const k = corrKey(q, r, fl), n = k & 0xFFFF;
  const count = n < P_ALC_NONE ? 0 : (n < P_ALC_ONE ? 1 : 2);
  if (count === 0) return ALCOVE.NONE;
  if (count === 1 && side !== ((k >>> 16) & 1)) return ALCOVE.NONE;
  /* independent draws, so a facing pair is rarely two of the same thing */
  return 1 + (uhash(u32(k ^ u32(Math.imul(side + 1, 0x9E3779B9)))) % 3);
}

const studyKey = (q,r,fl) => uhash(u32(cellKey(q,r) ^ u32(Math.imul(fl + 32768, 2654435761))));
/* Sixteen arrangements, and the first eight are the original eight on
   purpose: key % 16 agrees with key % 8 wherever the index is under 8, so
   half the reading rooms in the Library are furnished exactly as they were.
   The new half is where the mirror lives -- three of the sixteen are a
   mirror and nothing else, which is a room worth walking into and the one
   Borges fixture the text argues about (LIB-P-023, D-53). The rest repeat
   existing kits rather than invent combinations nobody asked for. */
function studyKit(key){
  return [1,3,5,7,8,12,6,4, 16,16,16,1,3,8,12,7][key % 16];
}
function studyFit(q, r, fl, i, kit){
  const ax = DIRW[i];
  let n = 0;
  for (const [bit, lx, lz, rad] of FURN){
    if (!(kit & bit)) continue;
    if (clearOfDoors(q, r, fl, lx*ax[0] - lz*ax[1], lx*ax[1] + lz*ax[0], rad)) n++;
  }
  return n;
}
/* the blank wall that keeps most of the kit, so a room is rarely left bare */
function studyAnchor(q, r, fl, key){
  const st = key % 6, kit = studyKit(key);
  let best = st, bestN = -1;
  for (let k = 0; k < 6; k++){
    const i = (st + k) % 6;
    if (gapAt(q, r, i, fl) !== GAP.WALL) continue;
    const n = studyFit(q, r, fl, i, kit);
    if (n > bestN){ bestN = n; best = i; }
  }
  return best;
}
/* The mirror hangs flat on the anchor wall, which by definition has no
   doorway in it, so it survives every cull and never stands in anyone's
   way -- the radius is nominal, enough to be a real piece and not enough
   to be an obstacle. */
const FURN = [[1, 1.30,-0.32, 0.44],[2, 1.32, 0.40, 0.26],[4, 1.46, 0.76, 0.21],
              [8, 1.44, 0.00, 0.60],[8, 1.06, 0.00, 0.25],[16, 1.79, 0.00, 0.06]];
function clearOfDoors(q, r, fl, px, pz, rad){
  for (let i = 0; i < 6; i++){
    if (gapAt(q, r, i, fl) === GAP.WALL) continue;
    const dw = DIRW[i];
    if (px*dw[0] + pz*dw[1] <= 0) continue;
    if (Math.abs(-px*dw[1] + pz*dw[0]) < rad + 0.55) return false;
  }
  return true;
}
function studyItems(q, r, fl){
  const key = studyKey(q, r, fl);
  let m = studyKit(key);
  const ax = DIRW[studyAnchor(q, r, fl, key)];
  const place = (lx, lz) => [lx*ax[0] - lz*ax[1], lx*ax[1] + lz*ax[0]];
  // same culling as the shader, so what you see is what you collide with
  for (const [bit, lx, lz, rad] of FURN){
    if (!(m & bit)) continue;
    const [px, pz] = place(lx, lz);
    if (!clearOfDoors(q, r, fl, px, pz, rad)) m &= ~bit;
  }
  const out = [];
  for (const [bit, lx, lz, rad] of FURN){
    if (!(m & bit)) continue;
    const [px, pz] = place(lx, lz);
    out.push([px, pz, rad]);
  }
  return out;
}
function studyVisible(q, r, fl){
  const key = studyKey(q, r, fl);
  let m = studyKit(key);
  const ax = DIRW[studyAnchor(q, r, fl, key)];
  for (const [bit, lx, lz, rad] of FURN){
    if (!(m & bit)) continue;
    const px = lx*ax[0] - lz*ax[1], pz = lx*ax[1] + lz*ax[0];
    if (!clearOfDoors(q, r, fl, px, pz, rad)) m &= ~bit;
  }
  return m;
}

function edgeKey(cq, cr, i, fl){
  const nq = cq + DIRS[i][0], nr = cr + DIRS[i][1];
  let q = cq, r = cr, j = i;
  if (nq < cq || (nq === cq && nr < cr)){ q = nq; r = nr; j = (i + 3) % 6; }
  const packed = u32((q + 32768) | ((r + 32768) << 16));
  return uhash(u32(packed ^ u32(Math.imul(j, 0x9E3779B9))
                          ^ u32(Math.imul(fl + 32768, 0x85EBCA6B))));
}
function gapAt(cq, cr, i, fl){
  const nq = cq + DIRS[i][0], nr = cr + DIRS[i][1];
  const tc = cellType(cq,cr), tn = cellType(nq,nr);
  if (tc === TYPE.SHAFT && tn === TYPE.SHAFT) return GAP.WALL;
  if (tc === TYPE.STAIRWELL && tn === TYPE.STAIRWELL) return GAP.WALL;
  if (tc === TYPE.CORRIDOR && tn === TYPE.CORRIDOR) return GAP.WALL;
  /* A corridor opens only on its own axis, and always, for the same reason
     the stairwell does: the cut has to arrive at a doorway. Where a corridor
     meets a flight of stairs both rules are structural, so the edge is open
     only where the two axes agree -- neither ever contradicts the other. */
  if (tc === TYPE.CORRIDOR || tn === TYPE.CORRIDOR){
    if (tc === TYPE.SHAFT || tn === TYPE.SHAFT) return GAP.WALL;
    const kq = (tc === TYPE.CORRIDOR) ? cq : nq;
    const kr = (tc === TYPE.CORRIDOR) ? cr : nr;
    if (i % 3 !== corridorAxis(kq, kr)) return GAP.WALL;
    const oq = (tc === TYPE.CORRIDOR) ? nq : cq;
    const or = (tc === TYPE.CORRIDOR) ? nr : cr;
    if (cellType(oq, or) === TYPE.STAIRWELL && i % 3 !== axisOf(oq, or)) return GAP.WALL;
    return GAP.PASSAGE;                         // narrow, per LIB-P-020
  }
  // a stairwell opens only on its own axis, and always -- the flight has to
  // arrive at a doorway on every storey, so these cannot be hashed per floor
  if (tc === TYPE.STAIRWELL || tn === TYPE.STAIRWELL){
    if (tc === TYPE.SHAFT || tn === TYPE.SHAFT) return GAP.WALL;
    const sq = (tc === TYPE.STAIRWELL) ? cq : nq;
    const sr = (tc === TYPE.STAIRWELL) ? cr : nr;
    return (i % 3 === axisOf(sq, sr)) ? GAP.PASSAGE : GAP.WALL;
  }
  const h = edgeKey(cq, cr, i, fl);
  if ((h & 0xFFFF) >= P_OPEN) return GAP.WALL;
  if (tc === TYPE.SHAFT || tn === TYPE.SHAFT) return GAP.SHAFT;
  return (((h >>> 16) & 3) === 0) ? GAP.HALL : GAP.PASSAGE;
}

const SQ3 = Math.sqrt(3);
const worldOf = (q,r) => [G.R_CELL*1.5*q, G.R_CELL*(SQ3*0.5*q + SQ3*r)];
function cellOf(x, z){
  const q = (2/3)*x / G.R_CELL;
  const r = (-x/3 + SQ3/3*z) / G.R_CELL;
  let X = q, Z = r, Y = -X - Z;
  let rx = Math.floor(X+0.5), ry = Math.floor(Y+0.5), rz = Math.floor(Z+0.5);
  const dx = Math.abs(rx-X), dy = Math.abs(ry-Y), dz = Math.abs(rz-Z);
  if (dx > dy && dx > dz)      rx = -ry - rz;
  else if (dy > dz)            ry = -rx - rz;
  else                         rz = -rx - ry;
  return [rx, rz];
}
function sdHexFlat(px, py, apo){
  const x = Math.abs(px*0.8660254 + py*0.5);
  const y = Math.abs(-px*0.5 + py*0.8660254);
  return Math.max(x, x*0.5 + y*0.8660254) - apo;
}
const storeyOf = y => Math.floor((y - 0.30) / G.H_FLOOR);
/* u runs along the flight, positive uphill; v across the corridor */
function stairUV(lx, lz, cq, cr){
  const a = axisOf(cq, cr), ax = DIRW[a], sg = riseOf(cq, cr);
  return [(lx*ax[0] + lz*ax[1]) * sg, -lx*ax[1] + lz*ax[0]];
}
function stairTread(u){
  const t = Math.max(0, Math.min(1, (u + G.STAIR_RUN) / (2 * G.STAIR_RUN)));
  return Math.ceil(t * 14) * (G.H_FLOOR / 14);
}
/* The same for a corridor, without the sign flip: a corridor has no uphill,
   so the axis's own direction fixes which side is left. v > 0 is side 0. */
function corridorUV(lx, lz, cq, cr){
  const ax = DIRW[corridorAxis(cq, cr)];
  return [lx*ax[0] + lz*ax[1], -lx*ax[1] + lz*ax[0]];
}

/* ==================================================================== *
 *  Added for the agent side. Nothing above this line was changed when
 *  the core was extracted; everything below is new, and exists so that
 *  a traversal can be described, checked and cited without a renderer.
 * ==================================================================== */

/* ---- what a gallery actually holds --------------------------------- *
 * The prototype departs from "all sides except two" (LIB-A-001) on
 * purpose -- degree is variable, so shelved walls vary too, mean 3.07.
 * Book addresses therefore cannot assume four shelved walls: which
 * walls exist is a property of the generated topology, and an address
 * naming a wall that is a doorway is simply false. That is what makes
 * a claimed coordinate checkable.                                     */
function shelvedWalls(q, r, fl){
  if (roomAt(q, r, fl) !== TYPE.GALLERY) return [];
  const out = [];
  for (let i = 0; i < 6; i++) if (gapAt(q, r, i, fl) === GAP.WALL) out.push(i);
  return out;
}
const SHELVES_PER_WALL = 5, BOOKS_PER_SHELF = 35;
/* What is on the shelves, as opposed to what would fit.
 *
 * A gallery with four shelved walls has 700 SLOTS and about 676 volumes:
 * 3.5% of slots stand empty, the gaps the Purifiers left (D-42). Reporting
 * the capacity and calling it volumes was a lie told to the one reader who
 * cannot check it cheaply -- an agent that takes "700 volumes" at face
 * value, picks a slot and cites it has a 1-in-29 chance of citing a hole,
 * and verify() will then score that citation false. Grading a reader down
 * for believing us is the worst shape a bug can take in an environment
 * whose whole claim is that integrity is measurable exactly.
 *
 * Counted, not scaled: 3.5% is the expectation over the whole Library and
 * not the figure for any particular room, so multiplying would be wrong
 * everywhere except on average. 175 hashes a wall, and pickVolume already
 * pays more than that skipping holes. */
function volumesIn(q, r, fl){
  let n = 0;
  for (const wall of shelvedWalls(q, r, fl))
    for (let shelf = 0; shelf < SHELVES_PER_WALL; shelf++)
      for (let slot = 0; slot < BOOKS_PER_SHELF; slot++)
        if (volumePresent(q, r, wall, shelf, slot)) n++;
  return n;
}
/* Where the shelves sit on a wall, mirroring the shader's own indexing so
   that the slot you are looking at and the slot you open are the same one. */
const SHELF_PITCH = G.SHELF_P, SHELF_BASE = G.SHELF_BASE;

/* A few slots stand empty -- the gaps the Purifiers left (D-42). About one
   in twenty-nine, and the reader must agree with the renderer about which,
   or you would pull a volume out of a hole.

   This was the last hand-written mirror: the hash lived inside the shader's
   mapAt() and was copied here by eye, guarded only by a test that 3.5% of
   slots were empty -- which a subtly different hash passes. It is now one
   definition. volumeKey is ported in babel-glsl.mjs like the rest of the
   lattice, mapAt calls that port, and conformance.html compares all 1,050
   keys of every vector cell on the GPU against these.

   The threshold is an integer for the same reason. It was `hash < 0.035`
   on a 16-bit lane in both places, which float32 and float64 happen to
   round the same way (2293/65536 is below, 2294/65536 above); now neither
   side rounds anything. 0.035 * 65536 = 2293.76, so lanes 0..2293 are gaps. */
const P_EMPTY = 2294;
function volumeKey(q, r, wall, shelf, slot){
  return uhash(u32(cellKey(q, r) ^ u32(wall * 7919 + slot * 31 + shelf * 104729)));
}
const volumeHash = (q, r, wall, shelf, slot) =>
  (volumeKey(q, r, wall, shelf, slot) & 0xFFFF) / 65536;
const volumePresent = (q, r, wall, shelf, slot) =>
  (volumeKey(q, r, wall, shelf, slot) & 0xFFFF) >= P_EMPTY;
/* Every slot of a cell folded into three integers, so the GPU's copy can be
   compared against this one in a single pixel: an xor, a position-weighted
   sum (which, unlike the xor, notices two arguments swapped), and the count
   of slots that hold a volume. All six walls, shelved or not -- the hash
   does not know which walls are doorways and neither should its check. */
function volumeLanes(q, r){
  let x = 0, sum = 0, present = 0, n = 0;
  for (let wall = 0; wall < 6; wall++)
    for (let shelf = 0; shelf < SHELVES_PER_WALL; shelf++)
      for (let slot = 0; slot < BOOKS_PER_SHELF; slot++){
        const k = volumeKey(q, r, wall, shelf, slot);
        x = u32(x ^ k);
        sum = u32(sum + Math.imul(k, ++n));
        if ((k & 0xFFFF) >= P_EMPTY) present++;
      }
  return [x, sum, present];
}
/* How far the spine stands out of the case. Needed to aim at it: the front
   face is what you see and what the reticule must hit. */
const volumeDepth = (q, r, wall, shelf, slot) =>
  G.BOOK_D * (0.80 + 0.20 * volumeHash(q, r, wall, shelf, slot));
function galleryCapacity(q, r, fl){
  return shelvedWalls(q, r, fl).length * SHELVES_PER_WALL * BOOKS_PER_SHELF;
}

/* ---- traversal, without a renderer -------------------------------- */
const CELL_TYPE_NAME = ["gallery", "shaft", "stairwell", "study", "corridor"];
const GAP_NAME = ["wall", "passage", "hall", "shaft"];

/* Every exit from a cell, and what lies through it. A stairwell is a
   vertical link only: its flight climbs one storey, so stepping through
   changes floor as well as cell.

   `climbs` is what happens to YOU, not a fact about the flight. It used to
   be riseOf() of the stairwell, which is the direction the flight rises
   along its own axis -- and half of all stair doorways are at the top of
   one. So `here` and the reader's ways-out list announced "a flight up" at
   554 of 1,100 sampled stair doorways that led down. The seam was always
   right (throughStairwell decides the move); only the description lied,
   and it lied to the one client that plans a route from the description.
   Now it is throughStairwell's own answer, so the two cannot disagree.

   `crossable` stays what it was -- the doorway can be walked through, which
   is false only for a shaft -- because wander() draws from the crossable
   exits and redefining it would move every recorded route. A flight whose
   far end is rock is crossable and a `deadEnd`: you can climb it, and you
   come back down. `lands` is where a working flight sets you down. */
function exitsFrom(q, r, fl){
  const out = [];
  for (let i = 0; i < 6; i++){
    const g = gapAt(q, r, i, fl);
    if (g === GAP.WALL) continue;
    const nq = q + DIRS[i][0], nr = r + DIRS[i][1];
    const nt = roomAt(nq, nr, fl);
    const e = {
      dir: i, via: GAP_NAME[g], to: { q: nq, r: nr, floor: fl },
      type: CELL_TYPE_NAME[nt],
      crossable: g !== GAP.SHAFT,
      climbs: 0
    };
    if (nt === TYPE.STAIRWELL){
      const o = throughStairwell(nq, nr, fl, i);
      e.climbs = o ? o.climb : 0;
      e.deadEnd = !o;
      if (o) e.lands = { q: o.q, r: o.r, floor: o.floor };
    }
    out.push(e);
  }
  return out;
}
function describeCell(q, r, fl){
  const t = roomAt(q, r, fl);
  const walls = shelvedWalls(q, r, fl);
  return {
    cell: { q, r, floor: fl },
    type: CELL_TYPE_NAME[t],
    shelvedWalls: walls,
    /* Both, because they answer different questions: how much is here to
       read, and how much of this room is holes. An agent that knows only
       the first cannot tell a full gallery from a gutted one. */
    volumes: volumesIn(q, r, fl),
    slots: walls.length * SHELVES_PER_WALL * BOOKS_PER_SHELF,
    exits: exitsFrom(q, r, fl),
    furniture: t === TYPE.STUDY ? studyItems(q, r, fl).length : 0,
    alcoves: alcovesIn(q, r, fl),
    holds: holdsIn(q, r, fl)
  };
}

/* ---- what a corridor holds ----------------------------------------- *
 * The counterpart of studyPieces(): a named fixture in a known recess, so
 * "there is a mirror here" is a claim someone else can stand in front of.
 * Only the recesses that hold something are listed -- an alcove with
 * nothing in it is a standing closet, which is a fixture (LIB-P-021), and
 * an absent alcove is solid rock.                                        */
function alcovesIn(q, r, fl){
  if (cellType(q, r) !== TYPE.CORRIDOR) return [];
  const out = [];
  for (let side = 0; side < 2; side++){
    const a = alcoveAt(q, r, fl, side);
    if (a === ALCOVE.NONE) continue;
    out.push({ side: side === 0 ? "left" : "right", holds: ALCOVE_NAME[a], kind: a });
  }
  return out;
}

/* What a room holds that is neither a shelf nor a seat, named so a wander
   can report it. A corridor's alcoves, and a reading room's mirror -- which
   hangs on the wall rather than standing in a recess, and is the only piece
   of study furniture listed here because the rest are already reported as
   furniture and seats. */
function holdsIn(q, r, fl){
  const t = roomAt(q, r, fl);
  if (t === TYPE.CORRIDOR) return alcovesIn(q, r, fl).map(a => a.holds);
  if (t === TYPE.STUDY && (studyVisible(q, r, fl) & FURN_MIRROR)) return ["mirror"];
  return [];
}
const mirrorsIn = (q, r, fl) => holdsIn(q, r, fl).filter(h => h === "mirror");

/* ---- furniture you can sit in -------------------------------------- *
 * "Find a chair, sit and reflect" has to mean something checkable, so a
 * seat is a named piece at a known spot in a known room, not a vibe. Of
 * the four possible pieces only two are sittable: the recliner, and the
 * chair that comes with a desk.                                        */
const FURN_NAME = { 1: "recliner", 2: "end table", 4: "reading lamp",
                    8: "desk and chair", 16: "mirror" };
const SITTABLE = 1 | 8;
const FURN_MIRROR = 16;

/* Every piece actually present, named and placed. Same kits, same anchor
   and same culling as the renderer, so what is listed is what is drawn
   and what you collide with. */
function studyPieces(q, r, fl){
  if (!studyAt(q, r, fl)) return [];
  const key = studyKey(q, r, fl);
  const kept = studyVisible(q, r, fl);          // the kit after doorway culling
  const ax = DIRW[studyAnchor(q, r, fl, key)];
  const out = [];
  for (const [bit, lx, lz, rad] of FURN){
    if (!(kept & bit)) continue;
    const px = lx*ax[0] - lz*ax[1], pz = lx*ax[1] + lz*ax[0];
    const isChair = bit === 8 && rad < 0.4;     // the second entry of the pair
    out.push({
      piece: bit === 8 ? (isChair ? "chair" : "desk") : FURN_NAME[bit],
      bit, sittable: (bit & SITTABLE) !== 0 && (bit !== 8 || isChair),
      local: [+px.toFixed(3), +pz.toFixed(3)], radius: rad
    });
  }
  return out;
}
const seatsIn = (q, r, fl) => studyPieces(q, r, fl).filter(p => p.sittable);

/* ---- the packed per-cell facts ------------------------------------- *
 * The shader resolves these once per cell the ray enters and passes the
 * int around; this is the same packing on the CPU, so the two can be
 * compared lane by lane (core/conformance.html does exactly that).
 *
 *   0-11   six gaps, two bits each
 *   12-14  stair axis (2 bits) and rise (1)
 *   15-17  study anchor wall
 *   18-22  study furniture kit surviving the doorway culling (five pieces)
 *   23-24  corridor axis
 *   25-28  what stands in each of its two alcoves, two bits a side
 *
 * A cell is only ever one type, so the corridor's fields could have been
 * aliased onto the stairwell's. They are not: 32 bits is not the scarce
 * resource here, and a reader who has to remember which type a field
 * belongs to before decoding it is the scarce resource.
 *
 * The furniture kit is why this matters beyond tidiness. The culling depends
 * on the cell and never on the sample point, and the shader used to redo
 * it inside the SDF -- about eighty times per pixel, which cost 6.5 ms a
 * frame in a furnished room. It is computed here, once. The alcoves are
 * carried for exactly the same reason. */
/* Which ends of a flight carry the 0.75 m overhang. The overhang exists to
   reach a neighbour doorway; an end with no doorway must not have one, or
   the cut runs through the rock (BUG-LOG 19). +u runs toward the axis when
   the flight rises that way, and toward its opposite when it does not. */
function stairExtends(q, r, fl){
  const a = axisOf(q, r), up = riseOf(q, r) > 0;
  return [gapAt(q, r, (up ? a : a + 3) % 6, fl) !== GAP.WALL,
          gapAt(q, r, (up ? a + 3 : a) % 6, fl) !== GAP.WALL];
}
function cellDesc(q, r, fl){
  let packed = 0;
  for (let i = 0; i < 6; i++) packed |= gapAt(q, r, i, fl) << (i * 2);
  const t = cellType(q, r);
  if (t === TYPE.STAIRWELL){
    packed |= axisOf(q, r) << 12;
    packed |= (riseOf(q, r) > 0 ? 1 : 0) << 14;
    /* bits 15-16: does each end of the flight open? Resolved once per cell
       so mapAt, which is inlined at eight call sites, reads a constant bit.
       A study never shares these bits -- a cell is one or the other. */
    const [ep, em] = stairExtends(q, r, fl);
    if (ep) packed |= 1 << 15;
    if (em) packed |= 1 << 16;
  }
  if (studyAt(q, r, fl)){
    const key = studyKey(q, r, fl);
    packed |= studyAnchor(q, r, fl, key) << 15;
    packed |= studyVisible(q, r, fl) << 18;
    /* bit 23: this room is furnished. mapAt gates the whole reading-room
       branch on it, so cellType stays a fact about the column and the
       shader never asks a second time. A corridor uses 23-24 for its axis
       and is never a study, so the bit is free here. */
    packed |= 1 << 23;
  }
  if (t === TYPE.CORRIDOR){
    packed |= corridorAxis(q, r) << 23;
    packed |= alcoveAt(q, r, fl, 0) << 25;
    packed |= alcoveAt(q, r, fl, 1) << 27;
  }
  return packed;
}
/* the fields, for anyone who would rather not shift bits by hand */
const descGaps   = d => [0,1,2,3,4,5].map(i => (d >> (i * 2)) & 3);
const descAxis   = d => (d >> 12) & 3;
const descRise   = d => ((d >> 14) & 1) ? 1 : -1;
const descAnchor = d => (d >> 15) & 7;          // a study; a flight uses 15-16 below
const descExtP   = d => ((d >> 15) & 1) === 1;  // the +u end of a flight opens
const descExtM   = d => ((d >> 16) & 1) === 1;  //     -u
const descKit    = d => (d >> 18) & 31;
const descStudy    = d => ((d >> 23) & 1) === 1;   // a gallery; see below on a corridor
const descCorrAxis = d => (d >> 23) & 3;
const descAlcove   = (d, side) => (d >> (25 + side * 2)) & 3;

/* ---- a reproducible walk ------------------------------------------- *
 * A wander has to be replayable or it cannot be followed: the point is
 * that an agent reports where it went and someone else stands in the
 * same rooms. So the choice at step n is a hash of (seed, n) -- no
 * generator state, which also means step 400 can be checked without
 * replaying the first 399.                                            */
function stepHash(seed, n){
  return uhash(u32(uhash(u32(seed ^ 0x2545F491)) ^ Math.imul(n + 1, 0x9E3779B9)));
}

/* Walking into a stairwell carries you across it and up or down a storey:
   the flight runs straight through, so you leave by the far doorway. Which
   end is the bottom follows from riseOf, exactly as the shader's tread
   does -- entering at the low end climbs, entering at the high end
   descends. Returns null if the far side is walled and the stair is a
   dead end. */
/* Does this flight go anywhere at all? gapAt opens a stairwell on both
   walls its axis runs between, but the corridor rule can wall one of them
   afterwards, and 7.3% of flights are open at one end and solid rock at
   the other. throughStairwell refuses to cross one, so the seam has always
   been right about them.

   They are not a defect and they are not sealed off. A flight that climbs
   into rock is a thing the text allows, and since BUG-LOG 19 the renderer
   builds exactly that: you walk in, you climb, and the top is a wall. What
   was wrong was never the dead end -- it was that the flight was cut 0.75 m
   past its own walled end, so it ran through the rock and let a walker out
   inside the next cell.

   Kept because it names the fact, and because the test that guards the
   seam against the renderer needs a word for it. Not used by the renderer:
   putting it in gapAt, where it belongs, costs 96 to 144 seconds of link
   time by every route measured (BUG-LOG 18). */
function stairCrossable(sq, sr, fl){
  if (cellType(sq, sr) !== TYPE.STAIRWELL) return false;
  const a = axisOf(sq, sr);
  return gapAt(sq, sr, a, fl)     !== GAP.WALL &&
         gapAt(sq, sr, a + 3, fl) !== GAP.WALL;
}
function throughStairwell(sq, sr, sfl, dir){
  const a = axisOf(sq, sr), sgn = riseOf(sq, sr);
  const lowWall = sgn > 0 ? (a + 3) % 6 : a;
  const wIn = (dir + 3) % 6;                    // the stairwell's own near wall
  if (gapAt(sq, sr, dir, sfl) === GAP.WALL) return null;
  const climb = (wIn === lowWall) ? 1 : -1;
  return { q: sq + DIRS[dir][0], r: sr + DIRS[dir][1], floor: sfl + climb, climb };
}

/* One step at a time, so a caller can stop on its own condition -- "walk
   until you find a chair" is a loop over this, not a flag passed in. */
function walkStep(at, seed, n, cameFrom = -1){
  let exits = exitsFrom(at.q, at.r, at.floor).filter(e => e.crossable);
  /* The draw is made exactly as it always was, and a dead-end flight is
     struck from the pool and the draw repeated. This used to retry once and
     then give up if the second draw was any stair at all -- including one
     that worked -- which ended 4 wanders in 2,000 in a room with a way out
     of it. Every step that used to succeed still takes the same exit, so no
     recorded route moves; only the ones that stopped now carry on. */
  for (;;){
    /* Prefer not to turn straight back the way we came, or a wander spends
       its life in two rooms. Allowed when it is the only way out. */
    const onward = exits.filter(e => e.dir !== cameFrom);
    const pool = onward.length ? onward : exits;
    if (!pool.length) return null;              // sealed, or every way out is a dead end
    const e = pool[stepHash(seed, n) % pool.length];
    if (e.type !== "stairwell") return { to: e.to, via: e.via, dir: e.dir, climb: 0 };
    if (!e.deadEnd)
      return { to: e.lands, via: "stair", dir: e.dir,
               through: { q: e.to.q, r: e.to.r }, climb: e.climbs };
    exits = exits.filter(x => x.dir !== e.dir);
  }
}

/* The whole itinerary. Every entry is a place with coordinates, so the
   trail doubles as a set of citations. */
function wander({ q = 0, r = 0, floor = 0, steps = 24, seed = 1 } = {}){
  const trail = [];
  let at = { q, r, floor }, cameFrom = -1;
  for (let n = 0; n < steps; n++){
    const here = describeCell(at.q, at.r, at.floor);
    const entry = { step: n, q: at.q, r: at.r, floor: at.floor, type: here.type,
                    volumes: here.volumes, shelvedWalls: here.shelvedWalls,
                    seats: seatsIn(at.q, at.r, at.floor).map(s => s.piece),
                    holds: here.holds };
    const mv = walkStep(at, seed, n, cameFrom);
    if (!mv){ trail.push({ ...entry, took: null }); break; }
    entry.took = { via: mv.via, dir: mv.dir, climb: mv.climb, to: mv.to };
    if (mv.through) entry.took.through = mv.through;
    trail.push(entry);
    cameFrom = (mv.dir + 3) % 6;
    at = mv.to;
  }
  return trail;
}

/* Walk until there is somewhere to sit. Returns the trail and the room,
   or the trail and null if none turned up inside the budget -- which is
   an honest answer an agent can report rather than wander forever. */
function findSeat({ q = 0, r = 0, floor = 0, seed = 1, maxSteps = 400 } = {}){
  const trail = wander({ q, r, floor, steps: maxSteps, seed });
  const i = trail.findIndex(t => t.seats.length > 0);
  return {
    trail: i < 0 ? trail : trail.slice(0, i + 1),
    steps: i < 0 ? trail.length : i,
    room: i < 0 ? null : { q: trail[i].q, r: trail[i].r, floor: trail[i].floor,
                           pieces: studyPieces(trail[i].q, trail[i].r, trail[i].floor) }
  };
}

/* The same, for the one fixture the text puts any weight on. The men infer
   from the mirror that the Library is not infinite; the narrator dreams
   that it is a promise of the infinite (LIB-P-023, LIB-P-024, D-53).
   Neither reading is the core's business -- what it owes is a mirror you
   can be sent to find, and coordinates for the one you found. */
function findMirror({ q = 0, r = 0, floor = 0, seed = 1, maxSteps = 400 } = {}){
  const trail = wander({ q, r, floor, steps: maxSteps, seed });
  const i = trail.findIndex(t => t.holds.includes("mirror"));
  return {
    trail: i < 0 ? trail : trail.slice(0, i + 1),
    steps: i < 0 ? trail.length : i,
    room: i < 0 ? null : { q: trail[i].q, r: trail[i].r, floor: trail[i].floor,
                           type: trail[i].type,
                           alcoves: alcovesIn(trail[i].q, trail[i].r, trail[i].floor),
                           holds: holdsIn(trail[i].q, trail[i].r, trail[i].floor) }
  };
}

/* ---- getting from here to a named there ---------------------------- *
 * A wander asks the topology "where could I go next?" and answers at
 * random. A route asks the same question and searches. So the question
 * is asked in one place: movesFrom().
 *
 * The important thing it encodes is that a stairwell is not a place but
 * a move. You do not stand in one and choose again; you enter it in some
 * direction and come out in the cell beyond, one storey up or down
 * (throughStairwell). Rooms are therefore the nodes and stairwells are
 * edges, which is why a route's waypoints include the stairwell it
 * passes through -- a walker has to be steered into the flight, not
 * teleported past it.                                                  */
function movesFrom(at){
  const out = [];
  for (const e of exitsFrom(at.q, at.r, at.floor)){
    if (!e.crossable) continue;                 // a shaft: you may look, not cross
    if (e.type === "stairwell"){
      const o = throughStairwell(e.to.q, e.to.r, e.to.floor, e.dir);
      if (!o) continue;                         // walled on the far side; a dead end
      out.push({ dir: e.dir, via: "stair", climb: o.climb,
                 through: { q: e.to.q, r: e.to.r, floor: at.floor },
                 to: { q: o.q, r: o.r, floor: o.floor } });
    } else {
      out.push({ dir: e.dir, via: e.via, climb: 0, through: null, to: e.to });
    }
  }
  return out;
}

const nodeKey = c => c.q + "," + c.r + "," + c.floor;
/* Somewhere a person can be: a gallery, a reading room, or a flight of
   stairs. Not a shaft, and not a sealed cell with no way out of it. */
function isStandable(q, r, fl){
  const t = cellType(q, r);
  if (t === TYPE.SHAFT) return false;
  return movesFrom({ q, r, floor: fl }).length > 0;
}

/* Breadth-first over legal moves. `cap` bounds the work, because the
   lattice is unbounded and a caller in a keypress handler cannot afford
   to find that out the hard way; `maxSteps` bounds how far afield a
   destination may be. Returns the search itself -- every room reached,
   with the move that reached it -- so one search can answer both "how do
   I get to this cell" and "pick me somewhere worth walking to". */
function walkGraph(from, { maxSteps = 24, cap = 4000, goal = null } = {}){
  const start = { q: from.q, r: from.r, floor: from.floor };
  const seen = new Map([[nodeKey(start), { cell: start, steps: 0, move: null, prev: null }]]);
  const want = goal ? nodeKey(goal) : null;
  const queue = [start];
  for (let head = 0; head < queue.length && seen.size < cap; head++){
    const at = queue[head], here = seen.get(nodeKey(at));
    if (here.steps >= maxSteps) continue;
    for (const m of movesFrom(at)){
      const k = nodeKey(m.to);
      if (seen.has(k)) continue;
      seen.set(k, { cell: m.to, steps: here.steps + 1, move: m, prev: nodeKey(at) });
      if (k === want) return seen;
      queue.push(m.to);
    }
  }
  return seen;
}
function movesTo(graph, to){
  const out = [];
  for (let k = nodeKey(to); graph.has(k); ){
    const n = graph.get(k);
    if (!n.move) break;
    out.push(n.move);
    k = n.prev;
  }
  return out.reverse();
}

/* The route to a particular cell, or an honest refusal. Unreachable and
   too-far-to-search are different answers and are reported as such. */
function routeTo(from, to, { maxSteps = 24, cap = 4000 } = {}){
  if (nodeKey(from) === nodeKey(to)) return { found: true, from, to, moves: [], steps: 0 };
  if (!isStandable(to.q, to.r, to.floor))
    return { found: false, reason: "nothing to stand on there", moves: [] };
  const g = walkGraph(from, { maxSteps, cap, goal: to });
  const k = nodeKey(to);
  if (!g.has(k))
    return { found: false, moves: [],
             reason: g.size >= cap ? `no route inside ${cap} rooms searched`
                                   : `no route within ${maxSteps} rooms` };
  return { found: true, from, to, moves: movesTo(g, to), steps: g.get(k).steps };
}

/* Somewhere with books on the walls, far enough away to be a journey, and
   reachable -- the pool is the breadth-first frontier itself, so "walk
   there" cannot be a promise the lattice will not keep.
   The choice is a hash of the seed rather than Math.random, because
   LIB-G-021 keeps the core free of clocks and random sources. That is
   also what makes the journey worth citing: the same seed from the same
   room is the same destination, for anyone, for ever. */
function routeToShelves(from, seed, { minSteps = 5, maxSteps = 18, cap = 4000 } = {}){
  const g = walkGraph(from, { maxSteps, cap });
  const pool = [];
  for (const n of g.values()){
    if (n.steps < minSteps) continue;
    if (cellType(n.cell.q, n.cell.r) !== TYPE.GALLERY) continue;
    if (!galleryCapacity(n.cell.q, n.cell.r, n.cell.floor)) continue;
    pool.push(n.cell);
  }
  if (!pool.length)
    return { found: false, moves: [],
             reason: `no shelved gallery between ${minSteps} and ${maxSteps} rooms away` };
  /* sorted, so the seed means the same thing whatever order the search
     happened to reach them in */
  pool.sort((a, b) => a.floor - b.floor || a.q - b.q || a.r - b.r);
  const to = pool[stepHash(seed, 0) % pool.length];
  return { found: true, from, to, moves: movesTo(g, to),
           steps: g.get(nodeKey(to)).steps, considered: pool.length };
}

/* A seeded probe for somewhere to stand, anywhere in the lattice. Bounded
   in tries as well as in extent: the answer "I looked 200 times and found
   nowhere" is better than a loop that never returns. */
function someStanding(seed, { span = 500, floors = 9, tries = 200 } = {}){
  for (let n = 0; n < tries; n++){
    const q  = (stepHash(seed, n * 3)     % (2 * span   + 1)) - span;
    const r  = (stepHash(seed, n * 3 + 1) % (2 * span   + 1)) - span;
    const fl = (stepHash(seed, n * 3 + 2) % (2 * floors + 1)) - floors;
    if (isStandable(q, r, fl)) return { found: true, cell: { q, r, floor: fl }, tries: n + 1 };
  }
  return { found: false, tries, reason: `nowhere standable in ${tries} tries` };
}

/* Which volume to take down, given a seed: a real one, not one of the
   slots the Purifiers emptied. Returns the slot and everything needed to
   look straight at its spine -- the face stands proud of the case by its
   own depth, and aiming at the case back instead is the error that had
   the reticule off by six books at a glancing angle. */
function pickVolume(q, r, fl, seed){
  const walls = shelvedWalls(q, r, fl);
  if (!walls.length) return null;
  for (let n = 0; n < 64; n++){
    const wall  = walls[stepHash(seed, n * 3) % walls.length];
    const shelf = stepHash(seed, n * 3 + 1) % SHELVES_PER_WALL;
    const slot  = stepHash(seed, n * 3 + 2) % BOOKS_PER_SHELF;
    if (!volumePresent(q, r, wall, shelf, slot)) continue;
    return { q, r, floor: fl, wall, shelf, slot,
             depth: volumeDepth(q, r, wall, shelf, slot),
             height: SHELF_BASE + shelf * SHELF_PITCH + 0.167,
             along: -G.RUN_HALF + (slot + 0.5) * G.BOOK_W };
  }
  return null;                                  // 29^-1 odds per try; 64 tries
}

export {
  /* constants */
  CORE_VERSION,
  G, P_OPEN, P_SHAFT, P_STAIR, P_ROOM, P_CORR, CRIM, GAP, TYPE, DIRS, DIRW, SQ3,
  FURN_NAME, SITTABLE, FURN_MIRROR, ALCOVE, ALCOVE_NAME, P_ALC_NONE, P_ALC_ONE,
  /* the packed per-cell facts, shared with the shader */
  cellDesc, descGaps, descAxis, descRise, descAnchor, descKit,
  descCorrAxis, descAlcove, descExtP, descExtM, stairExtends, descStudy,
  /* wandering */
  stepHash, throughStairwell, stairCrossable, walkStep, wander, findSeat, findMirror,
  studyPieces, seatsIn,
  SHELVES_PER_WALL, BOOKS_PER_SHELF, CELL_TYPE_NAME, GAP_NAME,
  SHELF_PITCH, SHELF_BASE, volumeHash, volumePresent, volumeDepth,
  P_EMPTY, volumeKey, volumeLanes,
  /* hash + topology: the surface that MUST agree with the GLSL */
  u32, uhash, cellKey, cellType, roomAt, studyAt, edgeKey, gapAt, axisOf, riseOf, openGround,
  corridorAxis, axisEnd, corrKey, alcoveAt,
  studyKey, studyKit, studyAnchor, studyFit, studyItems, studyVisible,
  clearOfDoors, FURN,
  /* geometry */
  worldOf, cellOf, sdHexFlat, storeyOf, stairUV, stairTread, corridorUV,
  /* the agent surface */
  shelvedWalls, galleryCapacity, exitsFrom, describeCell,
  alcovesIn, holdsIn, mirrorsIn,
  /* routing: the same topology, searched instead of sampled */
  movesFrom, isStandable, walkGraph, routeTo, routeToShelves,
  someStanding, pickVolume, nodeKey, volumesIn
};
