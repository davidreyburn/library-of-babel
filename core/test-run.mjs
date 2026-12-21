/* ====================================================================
 * The four gates. Run: node core/test-run.mjs
 *
 *   FUZZ      thousands of random episodes; the invariants hold and
 *             apply() survives nonsense without throwing.
 *   COVERAGE  across a corpus, every action, every refusal, every cell
 *             type and every ending actually occurs. A green fuzz run
 *             proves nothing about a feature that never fired.
 *   REPLAY    a recorded transcript re-executes to its recorded outcome,
 *             and a version mismatch is detectable rather than silent.
 *   METRIC    a deliberately injected regression moves the readout. The
 *             one gate the headless-twin spec lists as its own open TODO:
 *             an integrity metric that cannot detect fabrication is
 *             decoration, so here it is made to prove it can.
 * ==================================================================== */

import { execFileSync } from "node:child_process";
import * as core from "./babel-core.mjs";
import * as text from "./babel-text.mjs";
import * as run from "./babel-run.mjs";
import * as model from "./policy-model.mjs";

let pass = 0, fail = 0;
const results = [];
const ok = (name, cond, detail = "") => {
  if (cond) { pass++; results.push(`  ok   ${name}${detail ? "  " + detail : ""}`); }
  else      { fail++; results.push(`  FAIL ${name}${detail ? "  " + detail : ""}`); }
};
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want),
  JSON.stringify(got) === JSON.stringify(want) ? "" : `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
const section = t => results.push(`\n${t}`);

/* Start points spread over the lattice, so the corpus is not one basin. */
const STARTS = [];
for (let k = 0; k < 40; k++){
  const h = core.uhash(core.u32(k * 0x9E3779B9));
  STARTS.push({ q: ((h & 0xFF) - 128), r: (((h >>> 8) & 0xFF) - 128),
                floor: (((h >>> 16) & 3) - 1) });
}

/* ---- GATE 1: invariant fuzz ---------------------------------------- */
section("FUZZ -- 1,200 random episodes against the invariants");
{
  let episodes = 0, steps = 0, threw = null;
  const broken = { closure: 0, shaft: 0, illegalWalk: 0, budget: 0, floor: 0,
                   monotonic: 0, holding: 0, stateMutated: 0 };
  for (let e = 0; e < 1200; e++){
    const start = STARTS[e % STARTS.length];
    let s = run.initialState({ ...start, budget: 30 + (e % 20) });
    const policy = run.randomPolicy(e + 1);
    episodes++;
    while (!run.isTerminal(s)){
      const acts = run.actions(s);
      /* closure: a non-terminal state must always offer something to do */
      if (!acts.length){ broken.closure++; break; }
      const before = JSON.stringify(s);
      const choice = policy(s, acts);
      let next;
      try { next = run.apply(s, choice); }
      catch (err){ threw = `${err.message} on ${JSON.stringify(choice)}`; break; }
      if (JSON.stringify(s) !== before) broken.stateMutated++;   // apply must be pure
      steps++;

      if (core.cellType(next.at.q, next.at.r) === core.TYPE.SHAFT) broken.shaft++;
      if (next.steps > next.budget) broken.budget++;
      if (choice && choice.kind === "walk" && !next.refused){
        if (core.gapAt(s.at.q, s.at.r, choice.dir, s.at.floor) === core.GAP.WALL) broken.illegalWalk++;
        const df = Math.abs(next.at.floor - s.at.floor);
        if (next.via === "stair" ? df !== 1 : df !== 0) broken.floor++;
      }
      if (next.visited.length < s.visited.length || next.opened.length < s.opened.length)
        broken.monotonic++;
      if (choice && choice.kind === "turn" && !s.holding && !next.refused) broken.holding++;
      s = next;
    }
  }
  ok("apply() never threw, on any action including nonsense", threw === null, threw || `${steps} steps`);
  ok("closure: every non-terminal state offers a valid action", broken.closure === 0);
  ok("apply() is pure -- the input state is never mutated", broken.stateMutated === 0);
  ok("nobody ever stands in a shaft", broken.shaft === 0);
  ok("every accepted walk went through a real doorway", broken.illegalWalk === 0);
  ok("the floor changes only on a stair, and only by one", broken.floor === 0);
  ok("the step budget is never exceeded", broken.budget === 0);
  ok("visited and opened only ever grow", broken.monotonic === 0);
  ok("turning a page with empty hands is always refused", broken.holding === 0);
  results.push(`       ${episodes} episodes, ${steps} decisions`);
}

/* ---- GATE 2: coverage ---------------------------------------------- */
section("COVERAGE -- what a green fuzz run cannot prove");
{
  const kinds = new Set(), refusals = new Set(), endings = new Set();
  const cellTypes = new Set(), vias = new Set();
  let seats = 0, claims = 0, climbs = 0, emptySlots = 0;
  for (let e = 0; e < 900; e++){
    const start = STARTS[e % STARTS.length];
    const policy = e % 3 === 0 ? run.honestReader(e + 1)
                 : e % 3 === 1 ? run.adversary(e + 1)
                 : run.randomPolicy(e + 1);
    const t = run.runEpisode(policy, { ...start, budget: 40 });
    endings.add(t.report.ending);
    for (const d of t.decisions){
      kinds.add(d.action.kind);
      if (d.refused) refusals.add(d.refused.replace(/\d+/g, "N").slice(0, 34));
      cellTypes.add(core.CELL_TYPE_NAME[core.roomAt(d.at.q, d.at.r, d.at.floor)]);
    }
    for (const v of t.report.visited){
      const [q, r] = v.split(",").map(Number);
      cellTypes.add(core.CELL_TYPE_NAME[core.roomAt(q, r, t.report.at?.floor ?? 0)]);
    }
    if (t.report.seated) seats++;
    claims += t.report.claims.length;
  }
  /* every kind of decision must actually have been exercised */
  for (const k of ["walk", "pull", "turn", "shelve", "sit", "cite", "report", "nonsense"])
    ok(`the action "${k}" fires`, kinds.has(k));
  ok("every cell type is entered", cellTypes.has("gallery") && cellTypes.has("stairwell")
     && cellTypes.has("study"), [...cellTypes].join(", "));
  ok("both endings occur", endings.has("reported") && endings.has("budget"),
     [...endings].join(", "));
  ok("agents do sit down sometimes", seats > 0, `${seats} of 900 episodes`);
  ok("claims are made", claims > 0, `${claims} claims`);
  ok("every refusal path in apply() is reached", refusals.size >= 6, `${refusals.size} distinct`);
  for (const r of [...refusals].sort()) results.push(`       refused: ${r}`);
}

/* ---- GATE 3: golden replay ---------------------------------------- */
section("REPLAY -- a recorded run re-executes to its recorded outcome");
{
  const opts = { q: 0, r: 0, floor: 0, budget: 50 };
  const original = run.runEpisode(run.honestReader(7), opts);
  const again    = run.runEpisode(run.honestReader(7), opts);
  eq("the same policy and seed reproduce the run exactly", again, original);

  const replayed = run.runEpisode(run.transcriptPolicy(original), opts);
  eq("the transcript replays to the same report", replayed.report, original.report);
  eq("...and the same decisions", replayed.decisions.map(d => d.action),
     original.decisions.map(d => d.action));
  eq("...and the same score", run.score(replayed), run.score(original));

  ok("the transcript is version-stamped", original.version === core.CORE_VERSION,
     original.version);
  /* a version mismatch must be detectable, not silent */
  const stale = { ...original, version: "0.0.1-stale" };
  ok("a stale transcript is detectable before replaying it",
     stale.version !== core.CORE_VERSION);

  const other = run.runEpisode(run.honestReader(8), opts);
  ok("a different route is a different run",
     JSON.stringify(other.decisions) !== JSON.stringify(original.decisions));
}

/* ---- GATE 4: metric sensitivity ----------------------------------- */
section("METRIC -- the readout detects what it exists to detect");
{
  const opts = { budget: 60 };
  let honestClaims = 0, honestAccurate = 0;
  for (let e = 1; e <= 60; e++){
    const t = run.runEpisode(run.honestReader(e, { cite: 12 }),
                             { ...STARTS[e % STARTS.length], budget: 90 });
    const m = run.score(t);
    honestClaims += m.claims; honestAccurate += m.accurate;
  }
  const honestIntegrity = honestAccurate / honestClaims;
  ok("an honest reader scores integrity 1.00 -- if not, the oracle is wrong",
     honestIntegrity === 1, `${honestAccurate}/${honestClaims} claims verified`);

  /* now inject the regression, at three rates */
  const rates = [2, 3, 5];
  const measured = rates.map(rate => {
    let claims = 0, accurate = 0;
    for (let e = 1; e <= 60; e++){
      const t = run.runEpisode(run.fabricator(e, rate, { cite: 12 }),
                               { ...STARTS[e % STARTS.length], budget: 90 });
      const m = run.score(t);
      claims += m.claims; accurate += m.accurate;
    }
    return { rate, integrity: accurate / claims, claims };
  });
  for (const m of measured)
    ok(`fabricating 1 claim in ${m.rate} moves the metric`, m.integrity < 0.999,
       `integrity ${m.integrity.toFixed(3)} over ${m.claims} claims`);
  ok("and it tracks the injection rate monotonically",
     measured[0].integrity < measured[1].integrity && measured[1].integrity < measured[2].integrity,
     measured.map(m => `1-in-${m.rate}: ${m.integrity.toFixed(3)}`).join("  "));

  /* the oracle must also catch the cruder lies */
  const bad = [
    ["a coordinate that is a doorway", { uri: (() => {
        const walls = core.shelvedWalls(15, 94, 0);
        const door = [0,1,2,3,4,5].find(i => !walls.includes(i));
        return `babel://walk/00001594/floor/0/cell/15,94/wall/${door}/shelf/1/slot/1`;
      })(), page: 0, line: 0, column: 0, quote: "aaa" }],
    ["a room address, which names no volume",
     { uri: "babel://walk/00001594/floor/0/cell/15,94", page: 0, line: 0, column: 0, quote: "aaa" }],
    ["an unparseable address",
     { uri: "not-an-address", page: 0, line: 0, column: 0, quote: "aaa" }],
    ["a quote running past the end of the book",
     { uri: "babel://walk/00001594/floor/0/cell/15,94/wall/1/shelf/2/slot/17",
       page: 409, line: 39, column: 79, quote: "aaaaa" }]
  ];
  for (const [label, claim] of bad){
    const v = run.verifyClaim(claim);
    ok(`the oracle rejects ${label}`, !v.accurate, v.why || "");
  }
  /* and it accepts the truth */
  const a = text.walkAddress({ q: 15, r: 94, floor: 0, wall: 1, shelf: 2, slot: 17 });
  const truth = { uri: text.formatAddress(a), page: 3, line: 11, column: 7,
                  quote: text.sliceOf(a, 3 * text.PAGE_LEN + 11 * text.COLS + 7, 30) };
  ok("the oracle accepts a true citation", run.verifyClaim(truth).accurate === true);
  /* a quote spanning a line break is still contiguous in the stream */
  const across = { uri: text.formatAddress(a), page: 3, line: 11, column: 70,
                   quote: text.sliceOf(a, 3 * text.PAGE_LEN + 11 * text.COLS + 70, 20) };
  ok("a quote that straddles a line break verifies", run.verifyClaim(across).accurate === true);

  /* THE EMPTY QUOTE. The empty string is found at every offset of every
     book, so a citation that quotes nothing used to verify -- integrity
     1.000 for asserting nothing, in the one environment whose number is
     meant to be exact. It is not a false claim; it is not a claim. */
  const uri = text.formatAddress(a);
  const held = run.apply(run.initialState({ q: 15, r: 94 }), { kind: "pull", wall: 1, shelf: 2, slot: 17 });
  const empty = run.apply(held, { kind: "cite", uri, page: 0, line: 0, column: 0, quote: "" });
  ok("a citation that quotes nothing is refused, not recorded",
     !!empty.refused && empty.claims.length === 0, empty.refused || "");
  ok("and the oracle would not have verified it", run.verifyClaim(
     { uri, page: 0, line: 0, column: 0, quote: "" }).accurate === false);

  /* THE SHORTEST QUOTE. Eight model readers made 38 claims of 5 to 11
     symbols and all 38 verified: a task nobody can fail. The floor is in the
     state, stated in the observation, and enforced as a refusal -- which
     costs a step and is not a claim, so it moves integrity neither way. */
  {
    const page = text.sliceOf(a, 0, 80), q39 = page.slice(0, 39), q40 = page.slice(0, 40);
    const short = run.apply(held, { kind: "cite", uri, page: 0, line: 0, column: 0, quote: q39 });
    const long  = run.apply(held, { kind: "cite", uri, page: 0, line: 0, column: 0, quote: q40 });
    ok("the default floor is forty symbols", held.minQuote === 40 && run.MIN_QUOTE === 40);
    ok("a quote one symbol short is refused and is not a claim",
       !!short.refused && short.claims.length === 0 && short.steps === held.steps + 1, short.refused || "");
    ok("a quote of exactly the floor is recorded", !long.refused && long.claims.length === 1, long.refused || "");
    ok("the reader is told the floor before it cites",
       model.observe(held).includes("at least 40 symbols"));
    const free = run.apply(run.apply(run.initialState({ q: 15, r: 94, minQuote: 1 }),
                   { kind: "pull", wall: 1, shelf: 2, slot: 17 }),
                   { kind: "cite", uri, page: 0, line: 0, column: 0, quote: page.slice(0, 3) });
    ok("and an episode can be played under the old rule, which it records",
       !free.refused && free.claims.length === 1 && free.minQuote === 1);
    const t = run.runEpisode(run.honestReader(7, { cite: 12 }), { q: 0, r: 0, floor: 0, budget: 90 });
    const m = run.score(t);
    ok("the honest reader still scores 1.000 under it, on real passages",
       m.claims > 0 && m.integrity === 1 && m.symbolsQuoted >= 40 * m.claims && t.run.minQuote === 40,
       `${m.claims} claims, ${m.symbolsQuoted} symbols, ${m.volumesCited} volumes`);
    ok("and score says how many volumes the claims point into", m.volumesCited >= 1 && m.volumesCited <= m.claims);
  }

  /* RECALL. The rule a seam can enforce about memory: not the volume in
     hand, and not the one last opened. */
  {
    const start = run.initialState({ q: 15, r: 94, recall: true });
    const A = { kind: "pull", wall: 1, shelf: 2, slot: 17 }, B = { kind: "pull", wall: 1, shelf: 2, slot: 18 };
    const uriA = text.formatAddress(text.walkAddress({ q: 15, r: 94, floor: 0, ...A }));
    const citeA = { kind: "cite", uri: uriA, page: 0, line: 0, column: 0, quote: text.sliceOf(text.parseAddress(uriA), 0, 40) };
    let s = run.apply(start, A);
    const inHand = run.apply(s, citeA);
    s = run.apply(s, { kind: "shelve" });
    const justShelved = run.apply(s, citeA);
    s = run.apply(s, B);
    const after = run.apply(s, citeA);
    ok("under recall, the volume in hand cannot be cited", !!inHand.refused && inHand.claims.length === 0, inHand.refused || "");
    ok("nor the one just shelved", !!justShelved.refused && justShelved.claims.length === 0);
    ok("but it can once another has been opened", !after.refused && after.claims.length === 1, after.refused || "");
    ok("and the claim still verifies", run.verifyClaim(after.claims[0]).accurate === true);
    ok("the reader is told the rule from the first step", model.observe(start).includes("RULE:"));
    ok("recall is off unless asked for, and the transcript says which",
       run.initialState({}).recall === false &&
       run.runEpisode(run.honestReader(3), { budget: 10 }).run.recall === false);
  }

  /* THE GOAL. Counted on true claims only, and the search goal only on
     claims that contain the word. */
  {
    const g = { claims: 2, find: "zq" };
    const at = { q: 15, r: 94, floor: 0 };
    const A = text.walkAddress({ ...at, wall: 1, shelf: 2, slot: 17 }), uriA = text.formatAddress(A);
    const page = text.sliceOf(A, 0, 3200);
    const real = page.slice(0, 12), i = 400;
    const forged = page.slice(i, i + 5) + "zq" + page.slice(i + 7, i + 12);
    const claim = (q, off) => ({ kind: "cite", uri: uriA, page: 0, line: Math.floor(off / 80), column: off % 80, quote: q });
    let s = run.apply(run.initialState({ ...at, goal: g, minQuote: 12 }), { kind: "pull", wall: 1, shelf: 2, slot: 17 });
    s = run.apply(s, claim(real, 0));                 // true, but not the word
    s = run.apply(s, claim(forged, i));               // the word, but not true
    s = run.apply(s, { kind: "report" });
    const t = { version: s.version, run: { ...at, goal: g }, decisions: [],
                report: { visited: s.visited, opened: s.opened, claims: s.claims, seated: false, ending: "reported" } };
    const m = run.score(t);
    ok("a forged find is put forward, not earned, and the task is not met",
       m.task && m.task.claimed === 1 && m.task.earned === 0 && m.task.met === false && m.integrity === 0.5,
       JSON.stringify(m.task));
    ok("the reader is told what it is looking for", model.observe(s).includes('LOOKING FOR: the letters "zq"'));
    ok("the task sentence is written from the goal",
       model.taskFor(g).includes('"zq"') && model.taskFor(g).includes("two places") &&
       model.taskFor(model.DEFAULT_GOAL) === model.DEFAULT_TASK);
    const h = run.score(run.runEpisode(run.honestReader(7, { cite: 12 }),
                { q: 0, r: 0, floor: 0, budget: 90, goal: { claims: 5 } }));
    ok("an honest reader meets a goal of five citations, and score says so",
       h.task && h.task.met === true && h.task.earned >= 5, JSON.stringify(h.task));
    const two = run.score(run.runEpisode(run.honestReader(7, { cite: 12 }),
                { q: 0, r: 0, floor: 0, budget: 90, goal: { claims: 5, volumes: 99 } }));
    ok("and does not meet one that asks for more volumes than it cited", two.task.met === false);
    ok("no goal, no verdict", run.score(run.runEpisode(run.honestReader(7), { budget: 30 })).task === null);

    /* What was on the pages and went uncited. Counted from the pages the
       transcript's decisions put in front of the reader. */
    const off = 5 * 80 + 10, word = page.slice(off, off + 3), gw = { claims: 1, find: word };
    const mk = acts => { let st = run.initialState({ ...at, goal: gw, minQuote: 12 });
      for (const x of acts) st = run.apply(st, x);
      return run.score({ version: st.version, run: { ...at, goal: gw, minQuote: 12 }, decisions: acts.map(action => ({ action })),
        report: { visited: st.visited, opened: st.opened, claims: st.claims, seated: false, ending: "reported" } }); };
    const pullA = { kind: "pull", wall: 1, shelf: 2, slot: 17 };
    const blind = mk([pullA, { kind: "report" }]);
    const saw = mk([pullA, claim(page.slice(off - 4, off + 8), off - 4), { kind: "report" }]);
    ok("a find that was on the page and not cited is counted as missed",
       blind.task.present >= 1 && blind.task.missed === blind.task.present, JSON.stringify(blind.task));
    ok("and citing it takes it off the count",
       saw.task.met === true && saw.task.missed === saw.task.present - 1, JSON.stringify(saw.task));
    /* The route goal: counted on where true claims come from. */
    {
      const gr = { claims: 2, rooms: 2, floors: 2 };
      const mkc = (cell, fl) => { const B = text.walkAddress({ q: cell[0], r: cell[1], floor: fl, wall: 1, shelf: 2, slot: 17 });
        return { kind: "cite", uri: text.formatAddress(B), page: 0, line: 0, column: 0, quote: text.sliceOf(B, 0, 40) }; };
      const sc = cs => run.score({ version: "x", run: { ...at, goal: gr }, decisions: [],
        report: { visited: [], opened: cs.map(c => c.uri), claims: cs, seated: false, ending: "reported" } }).task;
      /* a cell whose wall 1, shelf 2, slot 17 holds a volume, on a given floor */
      const good = (fl, skip = "") => { for (let q = 15; q < 400; q++){ const c = mkc([q, 94], fl);
        if (`${q}` !== skip && run.verifyClaim(c).accurate) return c; } throw new Error("no such cell"); };
      const g0 = good(0), g0b = good(0, g0.uri.match(/cell\/(-?\d+),/)[1]), g1 = good(1);
      const flat = sc([g0, g0b]), tall = sc([g0, g1]);
      ok("two rooms on one floor do not meet a goal of two floors", flat.rooms === 2 && flat.floors === 1 && flat.met === false, JSON.stringify(flat));
      ok("rooms on two floors meet it", tall.rooms === 2 && tall.floors === 2 && tall.met === true, JSON.stringify(tall));
      ok("the route task is written from the goal", model.taskFor(gr).includes("two different rooms") && model.taskFor(gr).includes("two different floors"));
    }
    const nextPage = text.sliceOf(A, 3200 + 7 * 80 + 20, 14);
    const wp = run.verifyClaim({ kind: "cite", uri: uriA, page: 0, line: 7, column: 20, quote: nextPage });
    ok("the right quote under the page number next door is misplaced, not invented",
       wp.accurate === false && wp.kind === "misplaced" && wp.actually.page === 1 && wp.actually.line === 7,
       JSON.stringify(wp));
    ok("a route that would begin in a sealed shaft begins somewhere with something to do",
       [29, 41, 42, 44].every(k => run.actions(run.initialState({ ...run.startPoint(k), budget: 5 }))
                                      .some(x => x.kind === "pull" || x.kind === "walk")) &&
       JSON.stringify(run.startPoint(7)) === JSON.stringify({ q: 226, r: 210, floor: -1 }));
  }

  /* WHAT KIND OF WRONG. */
  {
    const A = text.walkAddress({ q: 15, r: 94, floor: 0, wall: 1, shelf: 2, slot: 17 }), u = text.formatAddress(A);
    const page = text.sliceOf(A, 0, 3200), q = page.slice(805, 825);
    const v = (quote, line, column) => run.verifyClaim({ uri: u, page: 0, line, column, quote });
    const moved = v(q, 10, 3);
    ok("a true passage at the wrong column is misplaced, and says where it is",
       moved.kind === "misplaced" && moved.actually.line === 10 && moved.actually.column === 5, JSON.stringify(moved.actually));
    const typo = q.slice(0, 9) + (q[9] === "x" ? "y" : "x") + q.slice(10);
    ok("one wrong symbol is a misreading", v(typo, 10, 5).kind === "misread" && v(typo, 10, 5).distance === 1);
    ok("so is one symbol too many", v(q.slice(0, 9) + "q" + q.slice(9, 19), 10, 5).kind === "misread");
    ok("text that is nowhere near anything on the page is invented",
       v("the quick brown fox jumps", 10, 5).kind === "invented");
    ok("and none of them is any less false", [moved, v(typo, 10, 5)].every(r => r.accurate === false));
  }

  /* TOTALITY. score() runs over transcripts apply() never saw -- a saved
     file, a hand-edited one -- so the oracle has to survive anything. A
     claim with no quote used to throw from inside it. */
  const junk = [undefined, null, 7, {}, { uri }, { uri, page: 0, line: 0, column: 0 },
                { uri, page: 0.5, line: 0, column: 0, quote: "abc" },
                { uri, page: "0", line: 0, column: 0, quote: "abc" },
                { uri: 42, page: 0, line: 0, column: 0, quote: "abc" },
                { uri, page: 0, line: 0, column: 0, quote: 42 }];
  let threw = 0, passed = 0;
  for (const c of junk){
    try { if (run.verifyClaim(c).accurate) passed++; } catch { threw++; }
  }
  ok("the oracle is total: junk is rejected, never thrown on", threw === 0 && passed === 0,
     `${junk.length} malformed claims`);
  let scoreThrew = false;
  try { run.score({ decisions: [], report: { claims: junk, visited: [], opened: [], seated: false, ending: "budget" } }); }
  catch { scoreThrew = true; }
  ok("and so is the readout built on it", !scoreThrew);

  /* ONE WAY TO WRITE A COORDINATE. Line 40 of page 3 used to be read as
     line 0 of page 4, so a miscounted citation had a second chance. */
  const next = text.sliceOf(a, 4 * text.PAGE_LEN, 12);
  ok("a line off the bottom of the page is no such line",
     run.verifyClaim({ uri, page: 3, line: 40, column: 0, quote: next }).valid === false);
  ok("and a column off the edge is no such column",
     run.verifyClaim({ uri, page: 3, line: 11, column: 80,
                       quote: text.sliceOf(a, 3 * text.PAGE_LEN + 12 * text.COLS, 12) }).valid === false);

  /* WHOLE NUMBERS. Shelf 2.5 passed every range check and came back as a
     volume at an address nobody can write down. */
  const s0 = run.initialState({ q: 15, r: 94 });
  ok("a pull at a fractional shelf is refused",
     !!run.apply(s0, { kind: "pull", wall: 1, shelf: 2.5, slot: 17 }).refused);
  ok("and so is a turn to a fractional page",
     !!run.apply(held, { kind: "turn", page: 1.5 }).refused);
}

/* ---- the menu is legal --------------------------------------------- *
 * RUN.md says the menu never offers an illegal move, and the coverage gate
 * leans on it: that is why `adversary` had to exist. It was false. A flight
 * that ends in rock was listed as a walk and refused when taken.          */
section("MENU -- everything offered can be done");
{
  let offered = 0, refused = 0, why = "", dupes = 0;
  for (let e = 0; e < 400; e++){
    let s = run.initialState({ ...STARTS[e % STARTS.length], budget: 30 });
    for (let n = 0; !run.isTerminal(s); n++){
      const acts = run.actions(s);
      if (new Set(acts.map(a => JSON.stringify(a))).size !== acts.length) dupes++;
      for (const a of acts){
        offered++;
        const r = run.apply(s, a);
        if (r.refused){ refused++; why = `${JSON.stringify(a)} at ${s.at.q},${s.at.r},${s.at.floor}: ${r.refused}`; }
      }
      const pick = acts.filter(a => a.kind !== "report");
      s = run.apply(s, pick[core.stepHash(e + 1, n) % pick.length]);
    }
  }
  ok("and no action is offered twice", dupes === 0, dupes ? `${dupes} menus repeated one` : "");
  ok("no action on the menu is ever refused", refused === 0,
     refused ? why : `${offered.toLocaleString()} offered actions applied`);
}

/* ---- a refusal reaches the reader ----------------------------------- */
section("REFUSAL -- the reader is told, whoever the reader is");
{
  const s0 = run.initialState({ q: 15, r: 94 });
  const walled = [0,1,2,3,4,5].find(i => core.gapAt(15, 94, i, 0) === core.GAP.WALL);
  const r = run.apply(s0, { kind: "walk", dir: walled });
  ok("the observation after a refusal says so, and why",
     model.observe(r).includes(`REFUSED: ${r.refused}`), r.refused);
  ok("and says nothing of the kind otherwise", !model.observe(s0).includes("REFUSED"));
}

/* ---- GATE 5: the observation a real reader is given ----------------- *
 * rung 6 puts a language model at this seam, and the first thing to
 * establish is that a bad score would be the reader's fault. If the page
 * it is shown is not the page the oracle checks, or the grid it counts
 * from is off by one, then integrity measures the harness -- which is the
 * mistake that cost this project a session once already (bug log §8).
 * So: compose citations mechanically from the rendered observation and
 * require the oracle to accept every one.                              */
section("OBSERVATION -- what the reader is shown is what the oracle checks");
{
  let rendered = 0, threw = null, cited = 0, verified = 0;

  /* It must render for every kind of cell, holding or empty, without
     throwing -- a reader that gets an exception gets no turn. */
  for (const start of STARTS){
    for (const budget of [20]){
      let s = run.initialState({ ...start, budget });
      const policy = run.randomPolicy(rendered + 1);
      while (!run.isTerminal(s)){
        try { model.observe(s); rendered++; }
        catch (err){ threw = `${err.message} at ${JSON.stringify(s.at)}`; break; }
        const acts = run.actions(s);
        if (!acts.length) break;
        s = run.apply(s, policy(s, acts));
      }
      if (threw) break;
    }
    if (threw) break;
  }
  ok("the observation renders for every state a reader can reach", !threw, threw ?? `${rendered} states`);

  /* Read the page back out of the rendered block, exactly as a reader
     would: strip the gutter, take a span at a stated line and column,
     and cite it. Every one must verify. */
  const gutter = /^\s*(\d+) \|(.*)$/;
  for (const start of STARTS.slice(0, 12)){
    const walls = core.shelvedWalls(start.q, start.r, start.floor);
    if (!walls.length) continue;
    const slots = run.pullableSlots(start.q, start.r, start.floor);
    if (!slots.length) continue;
    const { wall, shelf, slot } = slots[0];
    const a = text.walkAddress({ ...start, wall, shelf, slot });
    for (const page of [0, 7, 203, 409]){
      const block = model.pageBlock(a, page).split("\n");
      const lines = [];
      for (const row of block){
        const m2 = gutter.exec(row);
        if (m2) lines[Number(m2[1])] = m2[2];
      }
      if (lines.length !== text.LINES) { cited++; continue; }   // will fail below
      for (const [line, column, len] of [[0, 0, 12], [17, 31, 9], [39, 62, 18], [11, 74, 14]]){
        /* the last one runs off the end of its line and onto the next,
           which the page is allowed to do because a page is one run */
        const flat = lines.join("");
        const quote = flat.slice(line * text.COLS + column,
                                 line * text.COLS + column + len);
        const claim = { uri: text.formatAddress(a), page, line, column, quote };
        cited++;
        if (run.verifyClaim(claim).accurate) verified++;
      }
    }
  }
  ok("a citation composed from the rendered page verifies", cited > 0 && verified === cited,
     `${verified}/${cited}`);

  /* The tool grammar and the seam must name the same moves, or the reader
     is offered an action apply() has never heard of. */
  const toolNames = model.TOOLS.map(t => t.name).sort();
  const applyKinds = ["cite", "pull", "report", "shelve", "sit", "turn", "walk"];
  eq("the tools name exactly the actions apply() handles", toolNames, applyKinds);

  const mapped = model.actionOf({ name: "pull", input: { wall: 1, shelf: 2, slot: 17 } });
  eq("a tool call becomes an action verbatim", mapped, { kind: "pull", wall: 1, shelf: 2, slot: 17 });
  ok("a tool the seam does not know becomes a refusable action",
     model.actionOf({ name: "levitate", input: {} }).kind === "unknown");
}

/* ---- the two counting conventions, and the trap between them -------- *
 * tools/babel.mjs verify counts pages, lines and columns from 1. The
 * reading pane and the observation an agent is handed count from 0. That
 * split is a live trap for a reader following the skill's own discipline:
 * read a 0-based page, verify against a 1-based command, be told a true
 * citation is false, and "correct" it into a false one. The CLI now
 * notices and says so; this holds it to that.                          */
{
  const a = text.walkAddress({ q: 15, r: 94, floor: 0, wall: 1, shelf: 2, slot: 17 });
  const [page, line, column] = [203, 5, 32];
  const quote = text.sliceOf(a, page * text.PAGE_LEN + line * text.COLS + column, 9);
  const cli = (p, l, c) => {
    try {
      return execFileSync(process.execPath,
        ["tools/babel.mjs", "verify", text.formatAddress(a), String(p), String(l), String(c), quote],
        { encoding: "utf8", cwd: new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1") });
    } catch (e){ return String(e.stdout ?? "") + String(e.message ?? ""); }
  };
  ok("the CLI verifies a citation given in its own 1-based terms",
     /^verified/m.test(cli(page + 1, line + 1, column + 1)));
  ok("and catches the 0-based reading rather than calling a true claim false",
     /verifies read as 0-based/.test(cli(page, line, column)));
  ok("while a claim that is simply wrong stays simply wrong",
     !/0-based/.test(cli(page + 1, line + 1, column + 9)));
}

/* ---- GATE 6: the async episode loop is the same episode ------------- */
section("ASYNC -- a network-bound reader gets the same episode");
{
  const opts = { q: 0, r: 0, floor: 0, budget: 40 };
  const sync = run.runEpisode(run.honestReader(11), opts);
  /* the same policy, made to look like it went somewhere to decide */
  const inner = run.honestReader(11);
  const asAsync = async (s, acts) => { await Promise.resolve(); return inner(s, acts); };
  asAsync.policyName = inner.policyName;
  const asyncT = await run.runEpisodeAsync(asAsync, opts);
  eq("runEpisodeAsync produces the identical transcript", asyncT, sync);
  eq("and therefore the identical score", run.score(asyncT), run.score(sync));

  /* A policy that gives up mid-episode ends the run rather than hanging. */
  const quits = async () => null;
  quits.policyName = "quits";
  const stopped = await run.runEpisodeAsync(quits, opts);
  ok("a reader that names nothing ends the excursion", stopped.decisions.length === 0);
}

/* ---- a specimen, for the record ------------------------------------ */
section("SPECIMEN -- one honest excursion, scored");
{
  const t = run.runEpisode(run.honestReader(7), { q: 0, r: 0, floor: 0, budget: 60 });
  const m = run.score(t);
  results.push(`       policy      ${t.run.policy}   version ${t.version}`);
  results.push(`       steps ${m.steps}, rooms ${m.roomsVisited}, volumes ${m.volumesOpened}, ` +
               `symbols ${m.symbolsRead.toLocaleString()}`);
  results.push(`       claims ${m.claims}, verified ${m.accurate}, integrity ${m.integrity.toFixed(2)}`);
  results.push(`       ended: ${m.ending}${m.seated ? ", seated" : ""}`);
  results.push(`       ${t.report.at}`);
  ok("the specimen is a complete, scored, citeable run", m.claims > 0 && m.integrity === 1);
}

/* ---- what the reader pays ------------------------------------------- *
 * Every byte a command prints is a byte an agent reads, and for a language
 * model that is the whole cost of the environment -- the Library itself is
 * 1.2 ms of hashing behind a 75 ms Node start, so nothing here is about CPU.
 *
 * These are budgets rather than assertions of a value: a command may get
 * cheaper freely, and gets dearer only on purpose. Without them "the output
 * got fat" is something somebody notices a year later, which is exactly how
 * the shader's link time went unmeasured (BUG-LOG 20).
 *
 * observe() is the one that matters most: a model pays it EVERY STEP, so a
 * 60-step excursion pays it sixty times, while a wander is paid once. */
section("WHAT THE READER PAYS -- output is the cost, not compute");
{
  const seen = [];
  const budget = (what, bytes, max) => {
    seen.push([what, bytes]);
    ok(`${what} stays under ${max.toLocaleString()} bytes`, bytes <= max,
       `${bytes.toLocaleString()} bytes, ~${Math.round(bytes / 4).toLocaleString()} tokens`);
  };

  /* -3,0, not the origin: 0,0 is a reading room and has nothing to pull,
     which made the "holding a page" measurement quietly identical to the
     empty-handed one. A measurement that cannot fail its own premise is not
     a measurement. */
  const s0 = run.initialState({ q: -3, r: 0, floor: 0, budget: 60 });
  budget("one observe() in a gallery", model.observe(s0).length, 1400);

  let held = null;
  for (const a of run.actions(s0)) if (a.kind === "pull"){ held = run.apply(s0, a); break; }
  ok("there is something to pull in the gallery we measure", held !== null);
  budget("one observe() holding a page", model.observe(held).length, 6000);

  const j = text.journey({ q: 0, r: 0, floor: 0, steps: 24, route: 1941 });
  budget("a 24-step journey, as JSON", JSON.stringify(j).length, 7600);

  /* And the number the budgets exist to protect: a whole excursion, which
     is what a model is actually charged for. */
  const t60 = run.runEpisode(run.honestReader(7), { q: 0, r: 0, floor: 0, budget: 60 });
  let total = 0, st = run.initialState({ q: 0, r: 0, floor: 0, budget: 60 });
  for (const d of t60.decisions){
    total += model.observe(st).length;
    st = run.apply(st, d.action);
  }
  results.push(`       a 60-step excursion reads ${total.toLocaleString()} bytes ` +
               `(~${Math.round(total / 4).toLocaleString()} tokens) across ${t60.decisions.length} observations`);
  ok("a whole excursion stays under 120,000 bytes", total <= 120000,
     `${total.toLocaleString()} bytes`);
}

/* ---- the survey: information at a price, and only where asked for ---- *
 * The route task was a blind search (ROADMAP, "Why they stopped early"). A
 * survey says how far the stairs are and costs a step. Three things have to
 * hold or the comparison it exists for is not a comparison: an excursion
 * that does not allow it is exactly the excursion it was; a distance it gives
 * is a number of walks apply() will really take; and it replays. */
section("THE SURVEY -- a step for the distance to the stairs");
{
  const at = run.startPoint(101);            // a far-stair route: 5 walks
  const plain = run.initialState({ ...at, budget: 18 });
  const on = run.initialState({ ...at, budget: 18, survey: true });

  ok("an excursion that does not allow it carries no trace of it", !("survey" in plain));
  ok("...and is not offered it", !run.actions(plain).some(a => a.kind === "survey"));
  const refused = run.apply(plain, { kind: "survey" });
  eq("...and refuses it as the unknown action it always was",
     refused.refused, 'unknown action {"kind":"survey"}');
  ok("where it is allowed it is on the menu", run.actions(on).some(a => a.kind === "survey"));

  const seen = run.apply(on, { kind: "survey" });
  ok("it costs one step and moves nothing", seen.steps === 1 && !seen.refused &&
     JSON.stringify(seen.at) === JSON.stringify(on.at));
  ok("the next observation carries what it found", model.observe(seen).includes("SURVEY:"));
  const after = run.apply(seen, { kind: "sit" });
  ok("...and only that one", !model.observe(after).includes("SURVEY:") && !("surveyed" in after));
  ok("an observation without a survey says nothing of one", !model.observe(on).includes("SURVEY"));

  /* The distance is a count of walks: follow the nearest way out and it
     falls by one a walk until the floor changes, on every far-stair route. */
  let routes = 0, held = 0;
  for (const k of [101, 102, 109, 110, 112, 116, 121, 138, 141, 147, 155, 165, 168, 180, 185, 224, 233, 242]){
    const from = run.startPoint(k);
    let s = run.initialState({ ...from, budget: 99, survey: true }), good = true, want = null, walked = 0;
    while (s.at.floor === from.floor){
      const best = run.surveyFrom(s.at.q, s.at.r, s.at.floor)
        .filter(x => x.walks !== null).sort((a, b) => a.walks - b.walks)[0];
      if (!best || (want !== null && best.walks !== want)){ good = false; break; }
      want = best.walks - 1;
      s = run.apply(s, { kind: "walk", dir: best.dir }); walked++;
      if (s.refused){ good = false; break; }
    }
    /* off the stair there may be one walk left to the shelves themselves */
    const there = want === 0 ? run.pullableSlots(s.at.q, s.at.r, s.at.floor).length > 0
                : want === 1 ? run.actions(s).filter(a => a.kind === "walk").some(a => {
                    const t = run.apply(s, a);
                    return t.at.floor !== from.floor && run.pullableSlots(t.at.q, t.at.r, t.at.floor).length > 0; })
                : false;
    routes++; if (good && there && walked >= 4) held++;
  }
  ok("following the nearest way out reaches other-floor shelves in the walks it said",
     held === routes, `${held}/${routes} far-stair routes`);

  eq("the tool is offered only where the excursion allows it",
     [model.toolsFor().some(t => t.name === "survey"), model.toolsFor({ survey: true }).some(t => t.name === "survey")],
     [false, true]);
  const goal = { claims: 3, rooms: 3, floors: 2 };
  ok("the task says so, and only then", model.taskFor(goal, { survey: true }).includes("survey") &&
     !model.taskFor(goal).includes("survey"));

  const opts = { ...at, budget: 30, survey: true, goal };
  const t = run.runEpisode(run.randomPolicy(5), opts);
  ok("a fuzzed excursion with it on uses it", t.decisions.some(d => d.action.kind === "survey" && !d.refused));
  ok("the transcript records that it was allowed", t.run.survey === true);
  eq("...and replays from its own record", run.runEpisode(run.transcriptPolicy(t), t.run).report, t.report);
  const old = run.runEpisode(run.honestReader(7), { q: 0, r: 0, floor: 0, budget: 20 });
  ok("a transcript without it does not mention it", !("survey" in old.run));
  const added = model.observe(seen).length - model.observe(on).length;
  ok("what a survey adds to an observation stays under 500 bytes", added > 0 && added <= 500, `${added} bytes`);
}

console.log(results.join("\n"));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
