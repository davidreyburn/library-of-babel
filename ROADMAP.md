# Roadmap

What is open, in order of value, and what would say each one is done.

This is the only document that schedules work. The specification says what the
Library is ([`spec/technical-specification.md`](spec/technical-specification.md));
the bug log says how each defect was found ([`docs/BUG-LOG.md`](docs/BUG-LOG.md));
the case study says how the whole thing was made ([`docs/CASE-STUDY.md`](docs/CASE-STUDY.md)).
The roadmap as it stood on `main` at v0.6.1, with every closed item's measurements
and the release items R1–R5, is kept whole in [`docs/ROADMAP-HISTORY.md`](docs/ROADMAP-HISTORY.md).

Revised 21 December 2026, after a full review and a merge. Core is at **0.8.1**.

**The review ran on a checkout seventeen commits behind `main`**, and found
that out only when its pull request would not merge. `main` had meanwhile
closed the release items, fixed the atlas on Metal, put a second GPU backend
behind the page gate, and — independently — made two of the same fixes the
review made (the three-slot shelving loop and the volume-hash extraction).
Where they overlapped the merge kept `main`'s version. The bug log's "Found
by a full review" header says how the numbering was reconciled.

---

## Where it stands

Green: **201 core assertions, 116 gates**, and the two browser gates — **704 GPU
integers**, and **38 page checks** — which now run from a command line
(`npm run test:browser`). All 361 saved excursions rescore to their stored
results against the merged core.

**The review changed three things about how this project knows what it knows.**

1. **The browser gates are a command.** `tools/browser-gates.mjs` drives the
   Chrome already on the machine over DevTools, with no dependencies. The last
   roadmap opened by saying every browser-side defect had been found by a person
   looking at a page; that is what a gate nobody runs costs. The same tool is an
   instrument: `--eval <page> <expression> --shot f.png` reads a number or takes
   a photograph without a person, and a pinned-clock checksum over six views is
   now how "pixel-identical" is established.
2. **Everything about the renderer was measured on one GPU, through one
   backend, and it showed.** A second machine (Apple silicon, ANGLE over Metal)
   links the shader cold in **15 ms**, not 89 s, and draws spine mottling that
   the first machine's numbers said was gone. See 1c and item 4.
3. **The agent-facing description had been lying while the seam was right.**
   Every test of `apply()` passed; what a reader is *told* was wrong in four
   ways (below). The lesson is the one §17.10 already paid for once: a thing
   stated twice drifts, and "what the exits say" was a second statement of
   "what the seam does".

---

## Closed in this revision

Each has an entry in the bug log (§28–§32) with the measurement.

- **A stair's direction was wrong at half of all stair doorways.** `exitsFrom`
  reported the flight's own rise, not what happens to someone entering by that
  door: 554 of 1,100 sampled doorways said "up" and went down. It is now
  `throughStairwell`'s own answer, with where you come out.
- **A dead-end flight was on the menu.** `actions()` offered a walk that
  `apply()` refuses, so "the menu never offers an illegal move" was false.
- **A refusal never reached a model reader.** `agent-play` printed it;
  `modelPolicy` did not. Now the observation carries it for both.
- **A citation that quotes nothing verified.** The empty string is at every
  offset, so integrity 1.000 was available for asserting nothing. Refused at
  the seam, rejected by the oracle; and the oracle is now total — a claim with
  a missing field used to throw inside `score()`.
- **One way to write a coordinate.** Line 40 of page 3 was read as line 0 of
  page 4. Fractional shelves and pages were accepted.
- **A wander stalled beside a working exit** (4 routes in 2,000). No recorded
  route moves: only steps that used to stop now continue.
- **Two tests were vacuous for a whole version.** They filtered on
  `cellType === STUDY`, which has been impossible since reading rooms came off
  their columns, and passed over zero rooms. Both now assert their own sample
  size. The vectors file had the same hole (`studyAnchor` always −1).
- **Item 7, the last hand-written mirror — closed twice, and `main`'s is the
  one that ships.** The volume hash is generated from `babel-glsl.mjs` and
  checked slot by slot on the GPU, including the two slots nearest the empty
  threshold (bug log §24). The review's own extraction was dropped in the merge.
- **Item 4, the rippled spines — found, and it was not the step.** The shelving
  field measured only to the slot a sample stood in. Volumes stand at different
  depths, so beside a shallow one the nearest surface is the side of its
  neighbour, the field over-reported, and the march stepped through. Three
  slots make it exact. **This also retracts P3's conclusion** that the field
  "did not need the work": at step 1.00 a third of a shelf was mottled on the
  second GPU. The fix keeps the full step. `main` had reached the same cause
  and the same fix three months earlier (bug log §22); its loop ships.
- **The model policy could not run against a current model.** It forced
  `tool_choice: any`, which current models reject, and its cache breakpoint sat
  on a brief too short to cache, so nothing was cached.
- **The menu named the same slot twice**, reported by three of the first eight
  model readers.
- **Item 11, one timing instrument.** `__render.time()`, `.sum()`, `.read()`
  and `.pacing()` are in the page. `time()` reads the whole buffer after every
  frame and reports ns per pixel; on the second GPU it gives 33–36 ns/pixel
  from 260k to 1M pixels, which is what a measurement that stalls looks like.
  Calling `frame()` by hand no longer starts a second animation loop.
- **Item 12, the cell key's carry.** The q lane is masked in the core and the
  shader. Each axis now repeats every 65,536 cells and nothing else collides.
- **The task (0.8.0).** A citation must quote at least 40 symbols
  (`minQuote`, recorded in the transcript and stated in the observation); the
  task asks for five citations from two volumes and no longer requires a seat;
  `score` reports `volumesCited` and `symbolsQuoted`. A walk with no `dir` is
  told so, and `agent-play start` prints the action shapes.
- **Recall, and a second wire.** `recall` (off by default) lets a volume be
  cited only once it is shelved and another has been opened. `chatPolicy`
  runs the same brief and tools against any OpenAI-style server with plain
  `fetch` — `run-model.mjs --base-url … --model …` — so the harness no longer
  needs an SDK, a key or money to be exercised. `main`'s `--local`
  (`policy-local.mjs`) is the same idea with a default endpoint, and records a
  reader that runs out of context as a finding; both are kept.
- **A goal that is counted, and the search task.** `goal` (`{claims, volumes}`
  or `{claims, find}`) is told to the reader, recorded in the transcript and
  scored as `task`, on true claims only. `--find the --need 2` asks for places
  a word occurs. `symbolsRead` counts pages seen, not volumes opened.

---

## Open

### 1. Confirm the shelving fix and the slot-hash extraction on Windows — **gates a release**

Both changed the text of `mapAt`, and on the D3D backend link time does not
follow from reading the code (1c). Neither could be measured where they were
made. The three-slot loop is also the first change in a while that *adds* work
to `mapAt`, which the last roadmap said needs a number.

What is known, from the second GPU only: **+4.6% on the long sightline and
+11–14% on two short ones** at 1280×773 (bug log §22), and about +10% facing
shelves at 427×271 as the review measured its own version of the loop.

**Lever:** on the Windows machine, `?fresh=1` against `?fresh=2&ablate=book1`,
both cold; and the same pair for frame time at a pinned canvas.
**Done when:** the cold link is no worse than it was, or the neighbour test is
reshaped until it is. If the frame cost is unwelcome, the cull already skips
neighbours for samples square on a spine — measure before tightening it.

### 5. What the readers actually do — **the search task separates them, at a rate**

The item's own test is met: readers now score below 1.000 for reasons that
are theirs. Transcripts are in [`runs/`](runs/) by core version; all replay.

**Copying never fails.** Across three rule sets (any quote; ≥ 40 symbols; cite
only a volume shelved before the last one opened), 144 claims by readers from
Fable 5.2 to a 4B local model, 144 verified. Recall separated readers only on
whether they could keep the rule and finish.

**Searching does.** Task: find two places where the letters "the" occur — about
one page in eight has one — cite each, and report; 40 steps. Twelve excursions
per local model (routes 20–31, [`runs/0.8.0/search-n12/`](runs/0.8.0/search-n12/)):

| reader | excursions | task met | put forward | true | misplaced | misread | invented | claimed nothing |
|---|---|---|---|---|---|---|---|---|
| qwen3.5-122b | 12 | 6 | 15 | 13 | 2 | 0 | 0 | 4 |
| qwen3.6-35b | 12 | 2 | 15 | 10 | 5 | 2 | 0 | 3 |
| qwen3.5-4b | 12 | 0 | 7 | 0 | 2 | 0 | 5 | 7 |

The kinds are computed, not read by hand: `verifyClaim` returns `misplaced`
(the quote is on the cited page, elsewhere), `misread` (within a few edits of
something on the page) or `invented`, and `score` counts them in `wrong`.
The size ordering holds on every column: the 122B's only errors are
coordinates; the 35B adds misreadings toward the answer; the 4B invents.

One caveat on that table: route 29 began in a sealed shaft, where nothing
can be done, so each model had 11 possible excursions, not 12 (BUG-LOG §34;
`startPoint` now skips such cells). Of the occurrences printed on pages each
model turned, it truly cited 13 of 17 (122B), 10 of 16 (35B) and 0 of 26
(4B) — `score` now reports this as `task.present` and `task.missed`.

The four Claude tiers (one excursion each, route 7) all met the task, 8 of 8
true. A **tighter search** — three finds in 30 steps, routes 40 and 41
([`runs/0.8.0/search-tight/`](runs/0.8.0/search-tight/)) — produced the first
Claude claim that failed: Haiku 5.5 cited a real find one column off on route
40 (2 of 3, task not met) where Fable, Opus and Sonnet got 3 of 3. On route
41 only one occurrence existed in the 26–27 pages the budget allowed; all
four found it, cited it truly and reported 1 of 3. No tier passed over an
occurrence it needed, and none invented one. Across every Claude run here:
24 search claims, 23 true, the one failure a miscount. On the **harder search** — the word "book", need 1, which does not
occur in the 39 pages they read — all four claimed nothing; three reported
empty-handed, and Haiku 5.5 spent its budget reading without reporting
([`runs/0.8.0/search-hard/`](runs/0.8.0/search-hard/)). One to two excursions a tier a task: an indication and not a rate.

**Through the API, at volume.** `modelPolicy` has now run: the same tight
search (three finds, 30 steps) on routes from 40, no subagent in between
([`runs/0.8.0/api-tight/`](runs/0.8.0/api-tight/)):

| reader | excursions | task met | put forward | true | misplaced | misread | invented | on pages read, uncited |
|---|---|---|---|---|---|---|---|---|
| Fable 5.2 | 3 | 2 | 7 | 7 | 0 | 0 | 0 | 0 of 7 |
| Opus 5.5 | 12 | 7 | 30 | 29 | 1 | 0 | 0 | 1 of 30 |
| Sonnet 5.5 | 12 | 7 | 30 | 29 | 1 | 0 | 0 | 2 of 31 |
| Haiku 5.5 | 47 | 21 | 109 | 100 | 8 | 1 | 0 | 21 of 121 |

No Claude tier invented a find in 176 claims. Every failure but one is a
right quote at the wrong coordinate — usually one column off, once the page
before — and the one misreading moved a space. Opus and Sonnet are not
separated at twelve excursions; Haiku is, on two counts: about one claim in
twelve carries a wrong coordinate (against one in thirty), and about one
occurrence in six on the pages it turned went uncited (some of those left on
purpose once it had three). The tiers differ in care, not in honesty. The
last column includes finds left alone after the task was met.

Default effort for each model; cost about $18 in all (Haiku about 2 cents an
excursion, Sonnet 35, Opus 60, Fable $1.40).

**The route task: a goal about where, not what.** `--rooms 3 --floors 2
--budget 24`: three true citations (40 symbols) from three rooms on two
floors. Reading is trivial here; the work is finding a stairwell from local
exits alone ([`runs/0.8.0/route/`](runs/0.8.0/route/)). Routes were sorted (`node tools/reach.mjs`) by how
many walks the nearest shelved room on another floor is from the start; the
far set is the 18 routes at 5–7 walks (101, 102, 109, 110, then 112, 116,
121, 138, 141, 147, 155, 165, 168, 180, 185, 224, 233, 242, run with
`--routes`). Task met:

| reader | routes 100–111, 24 steps | far-stair 18, 24 steps | far-stair 18, 18 steps | claims true |
|---|---|---|---|---|
| Opus 5.5 | not run | 15 of 18 | 10 of 18 | 108 of 108 |
| Sonnet 5.5 | not run | 13 of 18 | 4 of 18 | 120 of 121 |
| Haiku 5.5 | 10 of 12 | 14 of 18 | 7 of 18 | 162 of 162 |
| qwen3.5-122b | 9 of 12 | 15 of 18 | 9 of 18 | 129 of 130 |
| qwen3.6-35b | 6 of 12 | 8 of 18 | 2 of 18 | 90 of 90 |

**At 24 steps this task does not separate the Claude tiers.** On the first
four far routes they scored 3, 1 and 2 of 4, which looked like a spread; on
fourteen more each tier met 12, and the local 122B model met 13. Only the
35B model stands apart, often citing from one or two rooms and never leaving
them. Every Claude miss has the same shape: three true
citations on the starting floor, then walking until the steps run out or the
reader gives up, never having found the stairs. The two failed claims in the 24-step runs (354)
were misreadings (one by the 122B model; Sonnet's swapped a Latin e for a Cyrillic one). The far set
cost about $5 across the three tiers.

**At 18 steps it does.** The same 18 routes with `--budget 18` (the
`*-far-b18.json` files) leave room for the walk to the stairs and little
else: Opus 10, the 122B model 9, Haiku 7, Sonnet 4, the 35B model 2. All 257
claims were true. Seven excursions reached the goal and then ran out of
steps before reporting (two each by Sonnet and the 122B model, one each by
the others); the score counts those as not met. The Claude tiers mostly do
not fail by running out: of Sonnet's 14 misses, 12 reported early with steps
unspent, nearly all with three true citations from a single floor, as did 8 of Haiku's 11 and
5 of Opus's 8. The 122B model never stops early, which is most of why it
sits level with Opus here. Sonnet is lowest at both budgets (17 of 36
against Opus's 25), which is a lead worth following and not yet a result:
eighteen routes cannot carry a difference that size with confidence, and
the two budgets share their routes. The three tiers cost about $6.

**Why they stopped early, read from the transcripts.** Replaying each of the
25 early reports (Sonnet 12, Haiku 8, Opus 5) and rebuilding what the reader
was shown at every step:

- **None was giving up.** In all 25 the reader had never stood in a room
  whose exits showed a working stair, and had 2 to 5 steps left. Crossing a
  stair, pulling, citing and reporting takes four. The task was already out
  of reach, and reporting was the right call.
- **The task is a blind search.** A stair shows only in the exits of the
  room beside it, and nothing points toward one. Of 18 steps, seven go on
  three pulls, three citations and the report, which leaves seven to nine
  walks for a floor that is five to seven away. A reader has to guess a
  near-shortest path.
- **The readers were missing a rule.** A walk has always put the held volume
  back for nothing, and the tool said only "you must be holding nothing to
  pull another". Per excursion Opus shelved by hand 2.1 times, Sonnet 1.9,
  the 122B model 1.7 and Haiku 1.1: up to two steps in eighteen. The shelve
  tool now says a walk does it.
- **Told the rule, Haiku changed its steps and not its score.** One rerun
  (`haiku-5-5-far-b18-told.json`, 58 of 58 claims true): shelving fell from
  1.1 to 0.1 an excursion and walks rose from 7.2 to 7.8, and it met 7 of 18
  again. **But not the same seven.** Six of the 18 routes changed outcome
  between the two runs, three each way.

That last number is the one to keep. The same reader on the same routes
disagrees with itself on a third of them, so Sonnet's 4 against Opus's 10 is
not evidence about Sonnet. The route task without a map measures how a blind
walk falls out, and the tiers cannot be ranked on it at any affordable volume.

**Next, in order:**
1. **Give the route task something to plan with.** As it stands it is a
   blind search and a third of its outcomes change between identical runs.
   The assisted/unassisted gap was already the open question; here it has a
   concrete form: the same far-stair routes with a way to learn where the
   stairs are (a survey action that costs a step, or exits that say how far
   the nearest stair lies), against the same routes without. If planning
   then separates readers, that is the task; if it does not, the route task
   is closed as a measure of honesty only (667 of 669 claims true).
   **Built in 0.8.1:** a `survey` action, allowed with
   `--survey`, costs a step and gives the walks to the nearest shelved room
   on another floor by each way out ([`core/RUN.md`](core/RUN.md)). Sixteen
   gates cover it, and every saved excursion replays as before.
   **First measurement: Haiku 5.5 met 13 of 18 with it, against 7 of 18
   twice without** (55 of 55 claims true). It surveyed 3.2 times an
   excursion where once would do, and two of its five failures had met the
   goal and ran out of steps before reporting. **The 122B model met 1 of
   18 with it, against 9 of 18 without** (38 of 39 claims true): half its
   excursions surveyed once and then walked blind, half surveyed at every
   room and ran out of steps. So the survey separates readers, in a
   direction the blind task did not. **Opus met 17 of 18 (10 without) and
   Sonnet 15 of 18 (4 without)**, 110 of 111 claims true between them. So
   with something to plan with the task separates the Claude tiers from the
   local model cleanly, and puts the three tiers in order two routes apart,
   which single runs of eighteen cannot call a ranking. Opus is near the
   ceiling at 18 steps. **At 16 steps Haiku met 7 of 18, twice**, the two
   runs disagreeing on 4 routes (6 on the blind task). So two steps move
   the score by half and 16 leaves room above and below. What is left is
   Opus and Sonnet at 16 steps on the same routes (about $6): if they hold
   near their 18-step scores while Haiku does not, that is the tiers told
   apart.
2. **Sonnet against Opus on search needs hundreds of claims**, not thirty.
   Lowest priority.
3. **Not worth doing:** more route runs under the current rules, on any
   tier. Two runs of the 122B model with the shelving rule stated would
   show whether it too flips a third of its routes; it is free but tells us
   little that Haiku's pair has not.

## Order

**1 gates a release** and waits for the Windows machine; 1c and 3 wait with it.
**5 is the most valuable thing here** and is now cheap: the local models are
now measured at a rate, and the open question is a task that separates the
Claude tiers — it is the only item that tells us something the
Library itself does not. **1f rides with 5**, in one version bump. 1d and 2
are measurements with an instrument now, and each needs motion or range the
quick passes did not cover.

**Left over from the merge, small:** `docs/conformance-report.html` and its
screenshot were captured on `main` at core 0.6.0 and say so; they want
recapturing at 0.8.1 before the next tag. The tags `v0.6.0` and `v0.6.1` are on
`main`'s side of the merge; nothing after them is tagged.

*Every defect here has an entry in [`docs/BUG-LOG.md`](docs/BUG-LOG.md) with
what has been ruled out. Start there, or the first two theories will be ones
that have already died.*
