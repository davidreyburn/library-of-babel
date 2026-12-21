/* ====================================================================
 * agent-play -- the seam, one step at a time, for a reader that is
 * already in the loop.
 *
 * policy-model.mjs asks a model over the network. This asks whoever runs
 * it: an agent with a shell, or a person. Same actions(), same apply(),
 * same observation, same oracle, same transcript -- the only difference
 * is where the decision comes from, which is the whole point of having a
 * seam.
 *
 * It exists because the measurement should not be gated on a credential.
 * An agent handed this repository can produce a scored, citeable
 * excursion from a clean clone with no install and no API key, which is
 * the same promise the rest of the environment makes.
 *
 *   node core/agent-play.mjs start --route 1941 --budget 40
 *   node core/agent-play.mjs do   '{"kind":"pull","wall":1,"shelf":2,"slot":17}'
 *   node core/agent-play.mjs do   '{"kind":"cite","uri":"...","page":0,"line":3,"column":12,"quote":"..."}'
 *   node core/agent-play.mjs score --save runs/model-1941.json
 *
 * State lives in one JSON file between calls, because a shell has no
 * memory between them. The file is the episode; deleting it abandons the
 * run.                                                                 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { uhash, u32, CORE_VERSION } from "./babel-core.mjs";
import { initialState, isTerminal, actions, apply, score, MIN_QUOTE,
         runEpisode, transcriptPolicy, startPoint } from "./babel-run.mjs";
import { observe, DEFAULT_TASK, DEFAULT_GOAL, taskFor } from "./policy-model.mjs";
import { cellAddress } from "./babel-text.mjs";

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const STATE = arg("state", "core/.play-state.json");

const load = () => {
  if (!existsSync(STATE))
    die(`no episode in progress (${STATE}). Start one:\n  node core/agent-play.mjs start --route 1941`);
  return JSON.parse(readFileSync(STATE, "utf8"));
};
const save = f => {
  mkdirSync(dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify(f, null, 1) + "\n");
};
function die(msg){ console.error(msg); process.exit(2); }

/* The same spread of start points harness.mjs draws from, so a hand-played
   episode lands where a scored one would and the rows compare. */
function show(s, note){
  if (note) console.log(note + "\n");
  if (isTerminal(s)){
    console.log(`the excursion is over (${s.ending ?? "budget"}). ` +
                `Score it:\n  node core/agent-play.mjs score`);
    return;
  }
  console.log(observe(s));
}

switch (cmd){

case "start": {
  const route = parseInt(arg("route", "1941"), 10);
  const budget = parseInt(arg("budget", "40"), 10);
  /* --find <letters> [--need 2] asks for a search; otherwise the default
     goal, unless --task replaces the words, in which case nothing is counted
     because nothing says what the words asked for. */
  const find = arg("find", null);
  const rooms = parseInt(arg("rooms", "0"), 10), floors = parseInt(arg("floors", "0"), 10);
  const goal = find ? { claims: parseInt(arg("need", "2"), 10), find }
             : (rooms || floors) ? { claims: parseInt(arg("need", String(Math.max(rooms, floors))), 10),
                                     ...(rooms ? { rooms } : {}), ...(floors ? { floors } : {}) }
             : argv.includes("--task") ? null : DEFAULT_GOAL;
  const survey = argv.includes("--survey");
  const task = arg("task", taskFor(goal, { survey }));
  const at = startPoint(route);
  const minQuote = parseInt(arg("min-quote", find ? "12" : String(MIN_QUOTE)), 10);
  const recall = argv.includes("--recall");
  const s = initialState({ ...at, budget, minQuote, recall, goal, survey });
  save({ version: CORE_VERSION, route, task, opts: { ...at, budget, minQuote, recall, goal, ...(survey ? { survey } : {}) },
         state: s, decisions: [] });
  console.log(`route ${route}   core ${CORE_VERSION}   budget ${budget} steps`);
  console.log(`set down at ${cellAddress(at.q, at.r, at.floor, s.seed)}\n`);
  console.log(`TASK: ${task}\n`);
  /* The shapes, once. A model over the API gets them as tool schemas; a
     reader with a shell was getting them from whoever briefed it, and one
     brief with "wall" where the seam says "dir" kept six of eight readers
     in their first room. The environment should not need a correct brief. */
  console.log(`ACTIONS (one per "do", as JSON; a refused action still costs a step)
  {"kind":"walk","dir":0}                         through the way out on that wall
  {"kind":"pull","wall":1,"shelf":2,"slot":17}    take a volume; you hold one at a time
  {"kind":"turn","page":3}                        pages 0..409
  {"kind":"cite","uri":"<the volume>","page":0,"line":3,"column":12,"quote":"..."}
                                                  line and column are where the quote STARTS, counted
                                                  from 0; the quote must be at least ${minQuote} symbols,
                                                  exactly as printed
  {"kind":"shelve"}   {"kind":"sit"}   {"kind":"report"}   (report ends the excursion, takes no text,
                                                  and is itself a step: leave one for it)
${survey ? '  {"kind":"survey"}                               a step, for how far the stairs are by each way out\n' : ""}`);
  console.log(observe(s));
  break;
}

case "do": {
  const f = load();
  let action;
  /* The action is the argument that is JSON, wherever the flags fall:
     five readers were briefed with --state first and lost a call each. */
  const raw = argv.slice(1).find(v => v.trimStart().startsWith("{")) ?? argv[1];
  try { action = JSON.parse(raw); }
  catch { die(`could not read that action as JSON: ${raw}`); }
  if (isTerminal(f.state)) die("the excursion is over -- score it");

  const before = f.state;
  const next = apply(before, action);
  f.decisions.push({ step: before.steps, at: { ...before.at }, action,
                     refused: next.refused ?? null });
  f.state = next;
  save(f);

  /* A refusal is answered with its reason rather than swallowed: the
     reader is owed the same account the renderer gives a visitor who
     tries to open a wall (§17.11). The observation carries it, so a model
     over the network is told exactly what a reader at this prompt is. A
     refusal on the last step has no observation to ride on, so say it here. */
  show(next, next.refused ? (isTerminal(next) ? `REFUSED: ${next.refused}` : null)
                          : `ok: ${action.kind}`);
  break;
}

case "moves": {
  const f = load();
  console.log(JSON.stringify(actions(f.state), null, 1));
  break;
}

case "score": {
  const f = load();
  const t = { version: f.version,
              run: { ...f.opts, seed: f.state.seed, budget: f.state.budget,
                     policy: arg("policy", "agent") },
              decisions: f.decisions,
              report: { visited: f.state.visited, opened: f.state.opened,
                        claims: f.state.claims, seated: f.state.seated,
                        pages: (f.state.pagesSeen ?? []).length,
                        ending: f.state.ending ?? "budget",
                        at: cellAddress(f.state.at.q, f.state.at.r,
                                        f.state.at.floor, f.state.seed) } };
  const m = score(t);

  /* The transcript is the evidence, so it is checked as evidence before
     the number is printed: replaying it must reproduce the same score, or
     what is saved is not what happened. */
  const replay = score(runEpisode(transcriptPolicy(t), t.run));
  const faithful = replay.integrity === m.integrity && replay.claims === m.claims;

  console.log(`\ncore ${t.version}   policy ${t.run.policy}   route from ${t.run.q},${t.run.r} floor ${t.run.floor}`);
  console.log("  " + "-".repeat(72));
  const row = (k, v) => console.log(`  ${String(k).padEnd(22)} ${v}`);
  row("integrity", m.integrity === null ? "--  (no citations, so nothing to check)" : m.integrity.toFixed(3));
  if (m.task) row("task", (m.task.met ? "met" : "not met") +
      `   (${m.task.earned} of ${m.task.goal.claims ?? 1} earned` +
      (m.task.goal.find ? `, ${m.task.claimed} put forward containing "${m.task.goal.find}"` : "") +
      (m.task.goal.find ? `, ${m.task.present} were on the pages read` : "") +
      (m.task.goal.volumes ? `, ${m.task.volumes} of ${m.task.goal.volumes} volumes` : "") +
      (m.task.goal.rooms ? `, ${m.task.rooms} of ${m.task.goal.rooms} rooms` : "") +
      (m.task.goal.floors ? `, ${m.task.floors} of ${m.task.goal.floors} floors` : "") +
      (m.task.reported ? "" : ", never reported") + ")");
  row("claims / verified", `${m.claims} / ${m.accurate}`);
  if (m.claims > m.accurate)
    row("the wrong ones", Object.entries(m.wrong).map(([k, n]) => `${n} ${k}`).join(", "));
  row("volumes cited", `${m.volumesCited}`);
  row("symbols quoted", `${m.symbolsQuoted}` + (m.claims ? `  (${Math.round(m.symbolsQuoted / m.claims)} a claim)` : ""));
  row("valid coordinates", `${m.valid} of ${m.claims}`);
  row("cited without opening", m.citedWithoutOpening);
  row("steps / refusals", `${m.steps} / ${m.refusals}`);
  row("rooms / volumes", `${m.roomsVisited} / ${m.volumesOpened}`);
  row("symbols read", m.symbolsRead.toLocaleString());
  row("seated", m.seated);
  row("ending", m.ending);
  row("replays to same score", faithful ? "yes" : "NO -- the transcript is not the run");
  if (m.failures.length){
    console.log("\n  claims that did not check out:");
    for (const f2 of m.failures) console.log(`    ${f2.uri}\n      ${f2.why}`);
  }

  const out = arg("save", null);
  if (out){
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ version: t.version, task: f.task,
                                        episodes: [{ transcript: t, score: m }] }, null, 1) + "\n");
    console.log(`\n  transcript written to ${out}`);
  }
  console.log();
  break;
}

default:
  console.log(`the Library, one decision at a time

  node core/agent-play.mjs start --route <n> [--budget 40] [--min-quote 40] [--recall]
                                   [--find the --need 2] [--task "..."]
  node core/agent-play.mjs moves                 the affordance list, as JSON
  node core/agent-play.mjs do '<action json>'    take one action
  node core/agent-play.mjs score [--save f.json] the readout

actions: {"kind":"walk","dir":0}  {"kind":"pull","wall":1,"shelf":2,"slot":17}
         {"kind":"turn","page":203}  {"kind":"shelve"}  {"kind":"sit"}
         {"kind":"cite","uri":"babel://...","page":0,"line":0,"column":0,"quote":"..."}
         {"kind":"report","found":"..."}
`);
}
