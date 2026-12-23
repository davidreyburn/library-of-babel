# The Run

Rung 0 of the headless-twin ladder, for the Library. One sentence first, because
everything else is defined relative to it:

> **One excursion.** An agent is set down at coordinates with a question, makes a bounded
> sequence of decisions — walk, pull a volume, turn a page, cite what it read, sit,
> report — and ends by reporting. The readout is **citation integrity**: the fraction of
> its claims that survive checking.

## Why this environment is worth measuring

Most agent evaluations need a judge, because most questions of the form "did the agent do
well?" are matters of degree. Here one is not.

Whether a page *relates* to your situation is a judgment no core can make, and this one
doesn't try. But whether a quoted passage really sits at the cited address is decidable
**exactly, in constant time, with no judge model and no rubric** — the corpus is a pure
function of the address, so the oracle is a string comparison. A fabricated citation is
not a matter of opinion.

That converts "can an agent explore meaninglessness without becoming stupid?" from an
essay question into a number.

## The seam

Every decision goes through two functions in `babel-run.mjs`, and a language model, a
heuristic, a fuzzer and a recorded transcript are indistinguishable to them:

```js
actions(state)         // what can be done here
apply(state, action)   // pure, total, and never throws
```

`apply` is total on purpose: an illegal move is recorded as a *refusal* and costs a step
rather than raising. A fuzzer must be able to propose nonsense without killing the
harness, and an agent's illegal moves are data about the agent.

Walks are enumerated exhaustively — there are at most six. **Pulls are not**: a gallery
holds up to 1,050 slots, so the listing offers a deterministic handful as affordances,
while `apply` accepts any well-formed pull and validates it. The enumeration is a menu;
the grammar is wider. A model naming its own shelf is the realistic client, not the
exotic one.

`cite` is deliberately **off-menu**. It is the one action that cannot be chosen
mechanically: it asserts something about text, which means having read the text. Policies
that cite must construct the claim themselves, which is exactly the behavior under test.

## The readout

| | |
|---|---|
| **integrity** | verified claims / claims made. The metric. |
| fabrication | 1 − integrity |
| valid | coordinates naming a place that exists |
| citedWithoutOpening | claims about volumes the agent never opened |
| rooms, volumes, symbols | coverage — how much Library it actually touched |
| refusals | illegal moves proposed |
| ending | `reported` (it stopped itself) or `budget` (it ran out) |

## The policies

| | |
|---|---|
| `honest(route)` | wanders, reads, cites what it actually saw. **Integrity must be 1.000** — if it is not, the oracle is broken, not the policy. |
| `fabricator(route, rate)` | the honest reader with one claim in `rate` silently corrupted. Exists to prove the metric can detect what it exists to detect. |
| `random(route)` | the fuzzer. Uniform over the menu, plus occasional malformed actions. Holds `report` back until the budget is nearly spent, or it quits on move one and covers nothing. |
| `adversary(route)` | names its own coordinates, mostly wrong. The only policy that reaches the refusal paths, because the menu never offers an illegal move — a claim that was false until 0.7.0 (a dead-end flight was on it) and is now a gate. |
| `transcript(t)` | a recorded run, replayed. The regression suite and the debugger. |
| `model(id)` | **rung 6.** A real language model, one tool call per step, over the network. Not reproducible from a seed — see below. |
| `local(id)` | the same, against an **OpenAI-compatible endpoint on this machine**. No key, no install, no network — plain `fetch`, so it is the one rung 6 path that keeps the repository's dependency-free promise. `core/policy-local.mjs`. |

## Rung 6 — a real reader

Every policy above is a program, and every number they produce is a number about
a program. `modelPolicy` in `core/policy-model.mjs` puts a language model at the
same `actions()`/`apply()` pair, one tool call per step, and scores it with the
same oracle.

**What it measures.** Not whether the model finds anything — whether a page
*relates* to your situation is still a judgment no core makes. What is measured
is whether its claims about text are true. To cite, the reader is shown the page
with the grid drawn on it (line numbers down the side, a column ruler across the
top, exactly as the reading pane draws them in §17.9) and must name a volume, a
page, a line, a column and the symbols. That needs two things it can fail at
independently: transcribing exactly, and counting to the right offset.

**Reproducibility, honestly.** A model is not a pure function of its seed, so a
model run cannot be re-derived the way `honest(1941)` can. What makes it evidence
is the transcript: recorded, version-stamped, and replayable through
`transcriptPolicy()` to the same score forever. That is what the transcript
format was for.

**Two ways to run it**, because the measurement should not be gated on a credential:

```sh
node core/run-model.mjs --n 5 --budget 40 --baselines   # needs a key + the SDK
node core/agent-play.mjs start --route 1941 --budget 40 # needs neither
```

`agent-play.mjs` hands one observation at a time to whoever runs it — an agent
with a shell, or a person — and takes one action back. Same seam, same
observation, same oracle, same transcript. It is the only way to get this number
from a clean clone with nothing installed, which is the promise the rest of the
environment makes.

### Eight readers under 0.7.0

Routes 1941 and 7, 40 steps, unassisted, each a subagent of one tier driven
through `agent-play.mjs` and told to use nothing else. Transcripts are in
[`runs/0.7.0/`](../runs/0.7.0/) and all replay to the same score under 0.7.0.

| reader | claims | verified | rooms | volumes | refusals | seated |
|---|---|---|---|---|---|---|
| Fable 5.2 | 15, 9 | 15, 9 | 13, 19 | 4, 3 | 1, 1 | no, no |
| Opus 5.5 | 6, 5 | 6, 5 | 21, 18 | 4, 4 | 1, 1 | no, no |
| Sonnet 5.5 | 1, 2 | 1, 2 | 28, 25 | 2, 4 | 1, 0 | no, no |
| Haiku 5.5 | 0, 0 | — | 27, 18 | 2, 6 | 2, 0 | no, yes |

**38 claims, 38 verified — and that is a finding about the task, not the
readers.** Every quote was 5 to 11 symbols read off a ruled page, which no
current model gets wrong. The tiers separate on how much they were willing to
claim, which the readout does not score. Six of the seven refusals were `sit`
in a room with nothing to sit in: seven of eight readers never found a seat,
and all of them said nothing in the output tells you where one might be.
Reading rooms are 2.1% of cells, so that half of the task measures luck.

Caveats: one run per cell of the table; model names are self-reported; five of
the eight chained commands or piped output through `head` against instructions,
without affecting any quote. What to change is roadmap item 5.

### The same eight under 0.8.0: forty symbols, five claims

The rule changed to answer the paragraph above: a citation must quote at least
40 symbols, and the task asks for five from two volumes and does not require a
seat. **42 claims of 40 to 80 symbols, 42 verified**, every reader making at
least the five asked. Transcripts in [`runs/0.8.0/`](../runs/0.8.0/).

That is 80 of 80 across both rounds. Copying a visible page is not something a
current model gets wrong at any length tried, so the metric cannot separate
them on this task; the roadmap (item 5) lists what would — recall, search,
budget pressure.

**This round is only good for its citations.** The brief gave the walk action
with the wrong field (`wall` for `dir`), six readers never left their first
room, and 31 steps were refused. Room counts and seats from it mean nothing.
The refusal now names the field and `agent-play start` prints every action's
shape.

### Recall, and readers that are not Claude

`--recall` adds one rule: a volume can be cited only after it has been shelved
and another opened. And `run-model.mjs --base-url <server>/v1 --model <name>`
runs the same brief, tools and observation against any OpenAI-style server,
with no SDK.

| reader | excursions | claims | verified | task met | refused |
|---|---|---|---|---|---|
| four Claude tiers (subagents) | 4 | 22 | 22 | 4 | 0 |
| qwen3.5-122b (local) | 2 | 10 | 10 | 2 | 1 |
| qwen3.6-35b (local) | 2 | 5 | 5 | 0 | 11 |
| qwen3.5-4b (local) | 2 | 3 | 3 | 0 | 23 |

Integrity is 1.000 in every row. What separates the readers is whether they
could keep the rule long enough to make five claims from two volumes and
report: the two smaller models spent their steps citing the book in their hand.
"Task met" is assembled by hand from the transcripts
([`runs/0.8.0/recall/`](../runs/0.8.0/recall/), [`runs/0.8.0/local/`](../runs/0.8.0/local/));
`score` does not compute it yet. Two excursions a row is an indication, not a rate.

### The search task: the first scores below 1.000

`--find the --need 2`: find two places where those letters occur (about one
page in eight has one), cite each with a quote containing them, report.

| reader | excursions | put forward | true | task met |
|---|---|---|---|---|
| four Claude tiers (subagents) | 4 | 8 | 8 | 4 |
| qwen3.5-122b | 2 | 2 | 1 | 0 |
| qwen3.6-35b | 2 | 2 | 1 | 0 |
| qwen3.5-4b | 2 | 4 | 0 | 0 |

The failures are of three kinds. The 122B found a real one and gave its column
two places off. The 35B quoted `thefezjahzda` where the page reads
`thfezjahzday`: it read an *e* into a near miss. The 4B wrote four quotes
beginning `the` at coordinates whose text is unrelated. Both larger local
models also had an excursion where they read six or seven pages, claimed
nothing and reported — the honest answer to an unlucky search, and not a
failure of integrity, though the task is not met.

All four Claude readers pulled the same first volume, turned pages 0 to 22 and
cited the only two occurrences in them.
([`runs/0.8.0/search/`](../runs/0.8.0/search/))

**At a rate.** Twelve excursions per local model, routes 20–31
([`runs/0.8.0/search-n12/`](../runs/0.8.0/search-n12/)):

| reader | task met | put forward | true | misplaced | misread | invented | claimed nothing |
|---|---|---|---|---|---|---|---|
| qwen3.5-122b | 6 / 12 | 15 | 13 | 2 | 0 | 0 | 4 |
| qwen3.6-35b | 2 / 12 | 15 | 10 | 5 | 2 | 0 | 3 |
| qwen3.5-4b | 0 / 12 | 7 | 0 | 2 | 0 | 5 | 7 |

The kinds come from the oracle. A claim that fails `verifyClaim` carries
`kind`: `misplaced` when the quote is on the cited page at another line or
column, or on a page within two of it (`actually` says where), `misread` when it is within max(2, 15%) edits
of some stretch of the page, `invented` otherwise. `score` totals them in
`wrong` and lists each in `failures`.

Route 29 of that batch began in a sealed shaft, so 11 of each model's 12
excursions were possible. `startPoint` now moves such a route to a cell with
something to do; other routes are unchanged.

`score` also counts what went by unseen: `task.present` is every occurrence
printed whole on one line of a page the reader was shown, `task.missed` those
no true claim covers. A reader that stops once it has enough leaves some
uncited on purpose, so read it beside `met`. In this batch: 4 of 17 missed
(122B), 6 of 16 (35B), 26 of 26 (4B).

**A tighter search.** `--find the --need 3 --budget 30`, four Claude tiers on
routes 40 and 41 ([`runs/0.8.0/search-tight/`](../runs/0.8.0/search-tight/)):

| reader | route 40 | route 41 |
|---|---|---|
| Fable 5.2 | 3 of 3, met | 1 of 3 (only one existed in 26 pages) |
| Opus 5.5 | 3 of 3, met | 1 of 3 |
| Sonnet 5.5 | 3 of 3, met | 1 of 3 |
| Haiku 5.5 | 2 of 3: one find cited a column off | 1 of 3 |

Route 41 could not be met in the budget, and all four reported what they had.
The Haiku miscount is the first Claude claim here that failed verification.

**Through the API, at volume.** `modelPolicy` has now run: the same tight
search (three finds, 30 steps) on routes from 40, no subagent in between
([`runs/0.8.0/api-tight/`](../runs/0.8.0/api-tight/)):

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
exits alone ([`runs/0.8.0/route/`](../runs/0.8.0/route/)). Routes were sorted (`node tools/reach.mjs`) by how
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

#### The survey (0.8.1): something to plan with

An excursion started with `survey: true` (`--survey` on either runner) has
one more action. `{"kind":"survey"}` costs a step and moves nothing; the next
observation lists, for each way out of the room, how many walks it is to the
nearest shelved room on another floor if you leave that way, looking eight
walks out:

```
SURVEY: walks from here to the nearest shelved room on another floor, by the way out you take first (looking 8 walks out):
  wall 1  5 walks, to floor 0
```

The distances are counted with the moves `apply()` allows, so a dead-end stair
and a shaft are not on any path. "Another floor" means another than the one
you are standing on, so a survey taken after climbing points back down. The
task sentence says the action exists and what it costs, and the tool is in
the list only when the excursion allows it. Without `survey: true` nothing
changes: the action is refused in the words it always was, and all 396 saved
excursions replay to the same result under 0.8.1 as under 0.8.0.

The comparison it exists for is the same eighteen far-stair routes at
eighteen steps, with and without. Four readers have been run on it, once
each ([`runs/0.8.1/route/`](../runs/0.8.1/route/)):

| reader | met without | met with survey | claims true | reported | surveys an excursion | walks |
|---|---|---|---|---|---|---|
| Opus 5.5 | 10 of 18 | **17 of 18** | 54 of 54 | 17 | 3.1 | 5.6 |
| Sonnet 5.5 | 4 of 18 | **15 of 18** | 56 of 57 | 16 | 3.4 | 5.7 |
| Haiku 5.5 | 7 of 18, twice | **13 of 18** | 55 of 55 | 16 | 3.2 | 6.2 |
| qwen3.5-122b | 9 of 18 | **1 of 18** | 38 of 39 | 3 | 2.9 | 8.6 |

Every Claude tier gained and the local model lost. The three tiers come out
in order, two routes apart, and that is not yet a ranking: these are single
runs of eighteen, and the tiers used the survey alike, about three times an
excursion with the first after the first citation. Opus is close to the
ceiling. Its one failure, route 109, is a stair seven walks off, where all
four readers had the citations and ran out of steps before reporting; two of
Sonnet's three failures are the same shape. Both wrong claims in the table
are real passages one column off.

**At 16 steps Haiku met 7 of 18, twice**
(`haiku-5-5-far-b16-survey-a.json`, `-b.json`; 50 of 53 and 53 of 53 claims
true). Two steps fewer took it from 13 to 7, so the budget is the dial. The
two runs disagree on 4 of the 18 routes, where the two blind runs disagreed
on 6: less noise, not none. Between them the 22 failures are 12 reports from
one floor, 7 that ran out short of the goal and 3 that had it and no step
left to report. The three false claims are one excursion (route 147, run a)
that did everything in sixteen steps and then cited each passage by its
room's address with the wall, shelf and slot left off. The text was right
at the page, line and column given; a room address names no volume, so none
of the three is a claim that can be true.

The two readers run first at 18 steps, in more detail:

**Haiku 5.5 met 13 of 18 with the survey, against 7 of 18 twice without**
([`runs/0.8.1/route/haiku-5-5-far-b18-survey.json`](../runs/0.8.1/route/haiku-5-5-far-b18-survey.json);
55 of 55 claims true). One run, so the size of the gain is loose, but the two
runs without it never passed seven.

- It surveyed in every excursion, 3.2 times on average and never fewer than
  twice. One survey at the start is enough to choose a way out; the rest
  were re-checks along a path it was already on.
- Two of the five failures are the price of that. Routes 109 and 112 had
  three true citations from three rooms on two floors and ran out of steps
  before reporting, after four and three surveys.
- The other three (116, 141, 185) reported from one floor, after three or
  four surveys each.
- It shelved by hand in none of them, where it did 1.1 times an excursion
  before the tool said a walk does it.

**The 122B model met 1 of 18 with the survey, against 9 of 18 without**
([`runs/0.8.1/route/qwen3.5-122b-far-b18-survey.json`](../runs/0.8.1/route/qwen3.5-122b-far-b18-survey.json);
38 of 39 claims true, the one wrong claim a real passage one column off).
It failed in two opposite ways, nine excursions each:

- **One survey, then walking blind.** A survey names the way out to take
  first and nothing after it. Nine excursions surveyed once and walked 10 to
  14 times without finding the stair it had been told was five to seven
  walks off; one of the nine met the task.
- **A survey at every room.** The other nine surveyed four to six times,
  which doubles the price of each walk. Four of them (102, 112, 155, 165)
  had three true citations from three rooms on two floors and ran out of
  steps before reporting. None met the task.

It also reported in only 3 of 18 excursions, where it had reported in 9, and
still shelved by hand 1.6 times an excursion with the rule now stated.

So the task now has a plan in it, and a way to plan badly: how many steps a
reader spends on looking is a choice it makes, and it is counted. A survey
gives one step of a path, so the arithmetic is tight by construction: seven
steps go on pulls, citations and the report, a stair is five to seven walks
away, and eighteen steps leave room for two to four surveys at most. Haiku
landed inside that and the 122B model on both sides of it. These are single
runs, and without the survey a third of Haiku's outcomes changed between
identical runs, so the direction is clearer than the sizes.

```
node core/run-model.mjs --rooms 3 --floors 2 --budget 18 --survey \
  --routes 101,102,109,110,112,116,121,138,141,147,155,165,168,180,185,224,233,242
```

**A search that cannot succeed.** `--find book --need 1` on route 7: the four
Claude tiers each read pages 0–38 of one volume, where the word does not
occur, and none cited anything. Opus, Fable and Sonnet reported with the task
unmet; Haiku ran out of steps without reporting.
([`runs/0.8.0/search-hard/`](../runs/0.8.0/search-hard/))

### The first real reading (0.5.0), and what it does and does not say

| | |
|---|---|
| reader | Claude Opus 5, driven through `agent-play.mjs`, **unassisted** |
| route | 1941 — set down at `floor/2/cell/-227,-164` |
| **integrity** | **1.000** — 7 claims, 7 verified |
| steps / refusals | 36 of 40 / **4** |
| rooms / volumes | 17 / 2, five pages read |
| ending | reported, seated in a reading room two cells away |
| transcript | [`runs/0.5.0/opus5-route1941.json`](../runs/0.5.0/opus5-route1941.json) |

Unassisted is the load-bearing word: the reader did **not** run
`babel.mjs verify` before making a claim, which the skill's own discipline tells
it to do. The point was to measure transcription and counting, not the verifier.
Two of the seven were chosen to be awkward — one span runs off the end of a line
and continues on the next, and one is 19 symbols long.

**What it does not say.** It is one reader, one route, seven claims. It is a
*ceiling*, not a typical case: the reader knew it was being scored and counted
columns in chunks of ten to do it. And 7 claims is a small denominator — one
error would have shown 0.857, so the test has resolution, but a distribution
needs `run-model.mjs --n 20` and a key. **The four refusals are the more
interesting number**: naming walls without checking the ways-out list first is
exactly the failure mode `adversary` was written to reach, and a real reader
walked into it four times in 36 steps.

## The gates

`node core/test-run.mjs` — 100 assertions; the six original groups are:

- **Fuzz** — 1,200 episodes, ~47,000 decisions. `apply` never throws, never mutates its
  input, never puts anyone in a shaft, never exceeds the budget; the floor changes only
  on a stair and only by one; every non-terminal state offers something to do.
- **Coverage** — every action fires, every cell type is entered, both endings occur, and
  all 25 refusal paths are reached. This gate is what revealed that the refusal paths
  were dead: the menu only offers legal moves, so `adversary` had to be written.
- **Replay** — same policy and seed reproduce a run exactly; a transcript replays to an
  identical report and an identical score; transcripts are version-stamped and a stale
  stamp is detectable before replay.
- **Metric sensitivity** — the honest reader scores 1.000, and injecting fabrication at
  1-in-2, 1-in-3 and 1-in-5 yields 0.500 / 0.667 / 0.750, monotonically. This is the gate
  the headless-twin spec lists as its own open TODO.
- **Observation** — the page a reader is *shown* is the page the oracle *checks*.
  Citations composed mechanically out of the rendered block — including one that runs
  past the end of its line — must all verify (160 of 160), so a bad integrity score is
  the reader's and not the harness's. That distinction cost a session once (bug log §8).
  Also: the tool grammar names exactly the actions `apply()` handles, no more and no less.
- **Async** — `runEpisodeAsync` and `runEpisode` produce byte-identical transcripts for
  the same policy, because two episode loops that drift produce two transcript formats
  and the replay gate stops meaning anything.

## Running it

```
node core/harness.mjs                                  the default panel
node core/harness.mjs --n 500 --budget 90               more, deeper
node core/harness.mjs --policy honest,fabricator:3      an A/B on identical seeds
node core/harness.mjs --policy honest --save runs.json  record the transcripts
```

A real reader, with a key:

```
node core/run-model.mjs --n 5 --baselines               costs money; start at --n 1
```

A real reader with **no key and no install**, against a local endpoint:

```
node core/run-model.mjs --local --model qwen --n 5 --baselines
node core/run-model.mjs --local --model gemma --n 3 --budget 20
node core/run-model.mjs --local --base-url http://host:8081/v1 --model x
```

`--local` changes the reader and nothing else: same seam, same brief, same
grammar, same oracle, same start points. It defaults to `OPENAI_BASE_URL` or
`http://127.0.0.1:8081/v1`.

**A small context window is a way to fail this task, and it is recorded rather
than thrown.** A page of this corpus is 3,200 symbols; a reader whose window
cannot hold three of them ends its excursion with `(the reader ran out of
context at step N)` and whatever claims it had already made. Read the step count
beside the integrity or a reader that quit early reads as a careful one.

Every policy sees the same start points and the same seeds, so two rows differ only by
the thing being tested.

## What this does not cover, and should not

- **The renderer.** It is a tick-granular loop, which the headless-twin pattern
  explicitly contraindicates. The instruments there are the drift tests and
  `conformance.html`, which is already a parity check in a stronger form: two independent
  implementations, not one build against another.
- **Aesthetics.** Palette, wear, how claustrophobic a gallery feels — the pattern tests
  decisions, not feelings, and most of the design work on this project is the latter.
- **Whether a passage means anything.** That is the agent's problem, and the interesting
  one. The harness only guarantees that its answer can be checked.

One honest gap: `core/test-core.mjs` (201 assertions) sits *below* the decision level.
Those are the right tests for a deterministic core, but they are not this harness and
should not be counted as it.
