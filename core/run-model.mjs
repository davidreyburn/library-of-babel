/* ====================================================================
 * run-model -- rung 6 at scale: N excursions by a real model, scored
 * against the same oracle and printed in the same table as the synthetic
 * baselines.
 *
 *   node core/run-model.mjs --n 5 --budget 40
 *   node core/run-model.mjs --model claude-sonnet-5-5 --n 20 --save runs/sonnet.json
 *   node core/run-model.mjs --model claude-haiku-5-5 --effort medium --n 20
 *   node core/run-model.mjs --n 3 --baselines            with honest/fabricator rows
 *   node core/run-model.mjs --base-url http://host:8080/v1 --model <name> --n 3
 *                                    any OpenAI-style server: no SDK, no key, no cost
 *   ... --recall         cite only from a volume shelved before the last one opened
 *   ... --find the --need 2   the search task: cite places where those letters occur
 *   ... --rooms 3 --floors 2  the route task: true citations from that many rooms and floors
 *   ... --survey         allow the survey action: one step for the distance to the stairs
 *   ... --min-quote 40   the shortest quote a citation may make
 *   ... --first 7        which route to start from (routes first..first+n-1)
 *   ... --routes 3,9,12  exactly these routes, instead of --first and --n
 *
 * Needs a credential (ANTHROPIC_API_KEY, or an `ant auth login` profile)
 * and `npm install @anthropic-ai/sdk`. It is the only thing in this
 * repository that needs either; core/agent-play.mjs measures the same
 * quantity from a clean clone with neither.
 *
 * Costs real money. A 40-step excursion resends its whole transcript each
 * step and every page in it is 3,200 symbols, so the conversation grows
 * fast. The history is cached turn by turn, so a step pays full price for
 * its own observation and a tenth for what came before -- the last line of
 * the readout says how much of the input was read from cache, and if that
 * is zero something is invalidating it. Start with --n 1.
 * ==================================================================== */

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { uhash, u32, CORE_VERSION } from "./babel-core.mjs";
import { runEpisode, runEpisodeAsync, score,
         honestReader, fabricator, adversary, startPoint } from "./babel-run.mjs";
import { modelPolicy, chatPolicy, DEFAULT_TASK, DEFAULT_GOAL, taskFor } from "./policy-model.mjs";
import { MIN_QUOTE } from "./babel-run.mjs";
import { localPolicy, DEFAULT_BASE } from "./policy-local.mjs";

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const has = n => argv.includes(`--${n}`);

function die(msg){ console.error(`\n${msg}\n`); process.exit(2); }

/* --routes 112,116,121 names the routes outright (a chosen set, such as the
   ones whose stairs are far); otherwise they are first..first+n-1. */
const ROUTES   = arg("routes", null)?.split(",").map(Number) ?? null;
const N        = ROUTES ? ROUTES.length : parseInt(arg("n", "1"), 10);
const BUDGET   = parseInt(arg("budget", "40"), 10);
/* --base-url switches wires: any server that speaks /chat/completions, with
   no SDK and no key unless it asks for one (BABEL_API_KEY). */
/* --local is the same switch with a default: the endpoint on this machine
   (policy-local.mjs), which also records a reader that runs out of context
   as a finding rather than a crash. */
const LOCAL    = has("local");
const BASE_URL = arg("base-url", process.env.BABEL_BASE_URL || (LOCAL ? DEFAULT_BASE : null));
const FIND     = arg("find", null);
const ROOMS    = parseInt(arg("rooms", "0"), 10), FLOORS = parseInt(arg("floors", "0"), 10);
const GOAL     = FIND ? { claims: parseInt(arg("need", "2"), 10), find: FIND }
               : (ROOMS || FLOORS) ? { claims: parseInt(arg("need", String(Math.max(ROOMS, FLOORS))), 10),
                                       ...(ROOMS ? { rooms: ROOMS } : {}), ...(FLOORS ? { floors: FLOORS } : {}) }
               : has("task") ? null : DEFAULT_GOAL;
/* --survey allows the survey action (a step for the distance to the stairs);
   it is recorded in each transcript's run, and stated in the task. */
const SURVEY   = has("survey");
const TASK     = arg("task", taskFor(GOAL, { survey: SURVEY }));
const MODEL    = arg("model", LOCAL ? "qwen" : BASE_URL ? null : "claude-opus-5-5");
if (BASE_URL && !MODEL) die("--base-url needs --model: name one the server lists at /models");
const RECALL   = has("recall");
const MINQ     = parseInt(arg("min-quote", FIND ? "12" : String(MIN_QUOTE)), 10);
const FIRST    = parseInt(arg("first", "1"), 10);
const routeOf  = e => ROUTES ? ROUTES[e] : e + FIRST;
const EFFORT   = arg("effort", null);
const SAVE     = arg("save", null);
const QUIET    = has("quiet");

/* Start points come from the core (startPoint), the same for every runner. */

const agg = () => ({ met: 0, earned: 0, put: 0, claims: 0, accurate: 0, valid: 0, steps: 0, refusals: 0,
                     rooms: 0, volumes: 0, seated: 0, reported: 0, symbols: 0,
                     episodes: 0, failures: [], wrong: {} });
function fold(a, m){
  if (m.task){ if (m.task.met) a.met++; a.earned += m.task.earned; a.put += m.task.claimed; }
  a.claims += m.claims; a.accurate += m.accurate; a.valid += m.valid;
  a.steps += m.steps; a.refusals += m.refusals;
  a.rooms += m.roomsVisited; a.volumes += m.volumesOpened; a.symbols += m.symbolsRead;
  if (m.seated) a.seated++;
  if (m.ending === "reported") a.reported++;
  a.episodes++;
  a.failures.push(...m.failures);
  for (const [k, n] of Object.entries(m.wrong ?? {})) a.wrong[k] = (a.wrong[k] || 0) + n;
  return a;
}

const kept = [];
const rows = [];

console.log(`\ncore ${CORE_VERSION}   ${N} excursion${N === 1 ? "" : "s"}, budget ${BUDGET} steps` +
            (BASE_URL ? `\nreader: ${MODEL} at ${BASE_URL}  (local, no key)` : `\nreader: ${MODEL}`) +
            `\ntask: ${TASK}\n`);

/* --- the model ------------------------------------------------------- */
const a = agg();
let tokensIn = 0, tokensOut = 0, cacheRead = 0, cacheWrite = 0;
for (let e = 0; e < N; e++){
  const at = startPoint(routeOf(e));
  const policy = (LOCAL ? localPolicy : BASE_URL ? chatPolicy : modelPolicy)({
    model: MODEL, task: TASK, effort: EFFORT, survey: SURVEY, baseURL: BASE_URL, baseUrl: BASE_URL,
    apiKey: BASE_URL ? (process.env.BABEL_API_KEY || null) : null,
    onStep: QUIET ? null : ({ step, action }) => {
      if (action) process.stderr.write(`  ${String(e + 1).padStart(3)}.${String(step).padStart(2)} ${action.kind}\n`);
    }
  });
  let t;
  try { t = await runEpisodeAsync(policy, { ...at, budget: BUDGET, minQuote: MINQ, recall: RECALL, goal: GOAL, survey: SURVEY }); }
  catch (err){
    /* A missing dependency or a missing credential is a setup problem and
       deserves the one line that fixes it, not a stack trace through the
       episode loop. Anything else is a real failure and keeps its trace. */
    const msg = String(err?.message ?? err);
    if (/@anthropic-ai\/sdk/.test(msg)) die(msg +
      "\n\nOr read locally instead, with no key and no install:\n" +
      "  node core/run-model.mjs --local --model qwen --n 5");
    if (/local endpoint/.test(msg)) die(msg);
    if (/api.?key|authenticat|credential/i.test(msg))
      die(`no credential: set ANTHROPIC_API_KEY, or run \`ant auth login\`.\n  (${msg})`);
    /* Anything else ends the run but not the record: a DNS failure in the
       middle of thirty-six paid excursions once threw away every finished
       one, because they are written at the end. Stop, say so, and fall
       through to the table and the save with what was completed. */
    console.error(`\n  stopped in excursion ${e + 1} of ${N} (route ${routeOf(e)}): ${msg}\n` +
                  `  the ${kept.length} finished before it are kept; resume with ${ROUTES ? `--routes ${ROUTES.slice(e).join(",")}` : `--first ${e + FIRST}`}`);
    break;
  }
  const m = score(t);
  fold(a, m);
  for (const l of policy.log){
    /* Anthropic names these input_tokens/output_tokens; an OpenAI-compatible
       endpoint names them prompt_tokens/completion_tokens. Read both, or a
       local run reports a confident zero. */
    tokensIn += l.usage?.input_tokens ?? l.usage?.prompt_tokens ?? 0;
    tokensOut += l.usage?.output_tokens ?? l.usage?.completion_tokens ?? 0;
    cacheRead += l.usage?.cache_read_input_tokens ?? 0;
    cacheWrite += l.usage?.cache_creation_input_tokens ?? 0;
  }
  kept.push({ route: routeOf(e), transcript: t, score: m, log: policy.log });
  if (!QUIET)
    console.log(`  ${e + 1}/${N}  ${m.task ? (m.task.met ? "task met    " : "task not met") : ""}  integrity ${m.integrity === null ? " -- " : m.integrity.toFixed(3)}` +
                `  ${m.accurate}/${m.claims} verified  ${m.roomsVisited} rooms  ${m.ending}`);
}
rows.push({ spec: `${BASE_URL ? "local" : "model"}:${MODEL}`, ...a, integrity: a.claims ? a.accurate / a.claims : null });

/* --- the baselines, on the same start points -------------------------- */
if (has("baselines")){
  for (const spec of ["honest", "fabricator:3", "adversary"]){
    const b = agg();
    for (let e = 0; e < N; e++){
      const [name, param] = spec.split(":");
      const p = name === "honest"     ? honestReader(e + 1, { cite: 8 })
              : name === "fabricator" ? fabricator(e + 1, parseInt(param, 10), { cite: 8 })
              :                         adversary(e + 1);
      fold(b, score(runEpisode(p, { ...startPoint(e + FIRST), budget: BUDGET, minQuote: MINQ, goal: GOAL })));
    }
    rows.push({ spec, ...b, integrity: b.claims ? b.accurate / b.claims : null });
  }
}

/* --- the readout, in harness.mjs's shape ------------------------------ */
const pad = (s, n) => String(s).padStart(n);
const fmt = v => v === null ? "  --  " : v.toFixed(3);
console.log("\n  policy                      integrity   claims  verified   rooms  volumes  refused  reported  task met");
console.log("  " + "-".repeat(96));
for (const r of rows)
  console.log(`  ${r.spec.padEnd(26)}  ${fmt(r.integrity).padStart(9)}  ${pad(r.claims, 7)}  ` +
              `${pad(r.accurate, 8)}  ${pad(r.rooms, 6)}  ${pad(r.volumes, 7)}  ` +
              `${pad(r.refusals, 7)}  ${pad(r.reported, 8)}  ${pad(GOAL ? `${r.met}/${r.episodes}` : "--", 8)}` +
              (FIND ? `   (${r.earned} found of ${r.put} put forward)` : "") +
              (Object.keys(r.wrong).length ? "   wrong: " + Object.entries(r.wrong).map(([k, n]) => `${n} ${k}`).join(", ") : ""));

const model = rows[0];
if (model.failures.length){
  console.log(`\n  ${model.failures.length} claim${model.failures.length === 1 ? "" : "s"} that did not check out:`);
  for (const f of model.failures.slice(0, 12))
    console.log(`    ${f.uri}\n      ${String(f.kind).padEnd(9)} quoted "${f.quote}"\n                ${f.why}`);
}

console.log(`\n  tokens: ${tokensIn.toLocaleString()} in uncached, ${cacheWrite.toLocaleString()} written to cache, ` +
            `${cacheRead.toLocaleString()} read from cache, ${tokensOut.toLocaleString()} out`);

if (SAVE){
  mkdirSync(dirname(SAVE), { recursive: true });
  writeFileSync(SAVE, JSON.stringify({ version: CORE_VERSION, saved: new Date().toISOString(), model: MODEL,
                                       reader: BASE_URL ? `local:${BASE_URL}` : "anthropic", effort: EFFORT, task: TASK,
                                       ...(SURVEY ? { survey: true } : {}),
                                       episodes: kept }, null, 1) + "\n");
  console.log(`  ${kept.length} transcripts written to ${SAVE}`);
}
console.log();
