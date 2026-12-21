# The Library of Babel

**A world an agent can be tested against, where a claim about it is true or
false as arithmetic.**

Borges's Library, built and walkable: hexagonal galleries, shelves, stairwells,
and every book on every shelf readable. Nothing is stored. Every room and every
symbol is a pure function of its address, which is what makes it a test
environment rather than a world — the renderer, the command line, the test suite
and an agent all compute the same Library from the same coordinates, so a
citation into it can be checked exactly, and by nobody's opinion.

```sh
node tools/babel.mjs verify <address> <page> <line> <col> "<quote>"
# exits 0 if those symbols really are at that coordinate, 2 if they are not
```

**There is no judge model in that loop, and nothing in it to trust.** A reader
that invents a quotation is caught by arithmetic. That is the whole premise, and
the rest of this repository is the work of making it true — including a GPU
shader and a JavaScript module that have to agree about the lattice down to the
bit, and a bug log mostly about the times they did not.

![the reticule on a spine, its name in the panel](docs/images/08-reticule-and-panel.jpg)

**It is published and walkable in a browser:
[davidreyburn.github.io/library-of-babel](https://davidreyburn.github.io/library-of-babel/)**
— the simulator, the atlas, and the conformance harness running on your own GPU.

## One command, no install, nothing to build

```sh
npx github:davidreyburn/library-of-babel here -3,0   # prints a gallery? you are ready
```

Or clone it, if you want the tests and the browser gates too:

```sh
git clone https://github.com/davidreyburn/library-of-babel
cd library-of-babel
node tools/babel.mjs here -3,0
```

**Or skip both and read the Library straight off this site.** The core is served
as ES modules, so a runtime that imports over HTTP needs no copy of anything:

```js
const BASE = "https://davidreyburn.github.io/library-of-babel/core";
const core = await import(`${BASE}/babel-core.mjs`);
const text = await import(`${BASE}/babel-text.mjs`);
```

That is enough to walk to a room, open a volume and produce a citation another
machine can check. Deno needs `--allow-net --allow-import=davidreyburn.github.io`;
Node cannot do network imports at all, so on Node use one of the two above.

Node 18 or newer, no dependencies at all. Then read
[`.claude/skills/library-of-babel/SKILL.md`](.claude/skills/library-of-babel/SKILL.md) —
it is the whole interface, and in Claude Code it loads itself once this
directory is your working directory. The one rule the environment cares about is
the one above: **verify every citation before you report it.**

## A machine checking another machine's work

The lattice is written twice — once in JavaScript, which the agent and the tests
walk, and once in GLSL, which the renderer draws. The GLSL is a *port*, not a
copy: no `Math.imul`, no 53-bit doubles, the same arithmetic written differently.
So it is run against the CPU's answers, 704 integers at a time, read back through
an `RGBA32UI` framebuffer so they are the integers themselves and not pixels
inspected by eye.

![the conformance harness, run under two GPU backends, zero mismatches](docs/images/12-conformance.png)

That is a recorded run of [`core/conformance.html`](core/conformance.html) under
two different GPU backends on one machine, captured in
[`docs/conformance-report.html`](docs/conformance-report.html) — which
[renders as a page](https://davidreyburn.github.io/library-of-babel/docs/conformance-report.html)
on the published site, and as markup here, because GitHub serves a committed
`.html` as source. **Two backends,
because one is not evidence** — this project has already shipped a page that was
whole on Windows and blank on every Mac for four days, and no single machine
could have seen it ([bug log §21 and §21a](docs/BUG-LOG.md)).

## Two ways to look at it

**[`app/babel-phase1.html`](app/babel-phase1.html)** is the Library from inside:
you walk it, and you can read any book on any shelf.

**[`app/babel-atlas.html`](app/babel-atlas.html)** is the Library from outside —
the cluster around a cell as low-poly solids, six cells in every direction and
six storeys either way. Orbit it, slice it by storey, isolate one kind of room.
It draws the void rather than the rock, so what you see is the shape of the
network: which rooms touch which, and which way each flight of stairs runs. It
is a diagnostic tool and it earns its keep — it is what revealed that every
reading room used to sit in a column running the whole height of the Library.

![the atlas: five storeys of the cluster around the origin](docs/images/11-atlas.jpg)

**On Windows, the first load on a machine takes about a minute and a half.**
The fragment shader is large and Chrome's D3D backend is slow to compile it;
the browser caches the result, so every load after the first opens at once. The
page says so while it waits, and stays responsive. On a Mac the same shader
links in about 15 milliseconds. This is [item 1c](ROADMAP.md).

## How big it is

The corpus is **29^1,312,000** volumes. Walking reaches about **1.8 × 10¹⁹**
distinct volumes of it, on some 8 × 10²¹ shelf **slots** — of which about 3.5%
stand empty, the gaps the Purifiers left. A room therefore holds fewer books than
it has room for, and `describeCell` reports both the volumes and the slots rather
than the capacity alone.

Reaching an *arbitrary* volume instead takes a text address, and that is not a
shortcoming but arithmetic: a coordinate able to name any book is 778 KiB long,
at which size the address **is** the book. §17.12 of the specification has the
numbers, and how a 32-bit key once capped the walkable part at 4.3 billion.

Derived from Borges's story treated as a requirements document. Where the build
departs from it, §17 of the specification says so, with the measurement that
justified the departure.

## Checking it

```sh
npm test                  # 201 assertions and 100 gates, no browser needed
npm run test:browser      # the two gates that need one, headless
npm run test:all          # both
```

Two gates need a browser. **core/conformance.html** proves the GPU agrees with
the CPU about the lattice — 704 integers — and **core/pagecheck.html** opens
both pages for real and asserts they work: that they boot, that the panel
fills, that the keys do something, that something is on the canvas, that
neither threw, and that neither had a draw call rejected. 38 assertions.
`npm run test:browser` drives the Chrome already on the machine and reads
their verdicts back; it has no dependencies, needs Node 22, and exits 3 rather
than 1 if there is no browser to drive. They can still be opened by hand with
`npm start` running.

**And before a release, both of them again under a second GPU backend.** Chrome
takes `--use-angle=metal` and `--use-angle=swiftshader`, each with its own
`--user-data-dir`. That is not belt-and-braces: §21a put the bug back and
measured it, and on the permissive driver the error queue is empty, the canvas
is not blank, and every assertion passes on a page that is broken everywhere
else. One machine cannot see that class.

## Run it

Node 18+. No dependencies, nothing to install.

```sh
npm start                 # serves the repo; opens at app/babel-phase1.html
```

or double-click `app/play.cmd` (Windows) / `app/play.sh` (macOS, Linux).

**WASD** to walk, mouse to look, **E** to read the volume you are facing, **Q** to
hand the mouse back, **R** if you get stuck. Served at top level — locally, or at
the link above — real mouse capture is available; inside an artifact frame it
cannot be, because those are sandboxed without `allow-pointer-lock`, and what
ships there is an imitation ([item 6](ROADMAP.md)).

**Z** opens a floor-and-cell box with a **Random** button — it refuses anywhere you
could not stand and says why. **X** picks a shelved gallery six to fifteen rooms
off, walks you there through the doorways and up or down the stairs, and hands you
a volume open at a page; X again stops it, and so does touching WASD. Destination,
volume and page all come from one seed, so a journey is repeatable and citable.

**V** copies the exact view — `?at=<address>&view=x,y,z,yaw,pitch` — which
restores the camera bit for bit, so a screenshot in a bug report is a thing
someone else can stand in front of. The camera lives in the page's query string
and never in the `babel://` address: every part of an address is checkable, and
where you happen to be looking is not.

Two addresses open things directly:

```
app/babel-phase1.html?at=babel://walk/00001594/floor/-2/cell/-3,0
app/babel-phase1.html?read=babel://walk/00001594/floor/0/cell/15,94/wall/1/shelf/2/slot/17/page/203
```

## Use it without the renderer

```sh
node tools/babel.mjs here 15,94                     # the room, and every way out
node tools/babel.mjs read "babel://walk/00001594/floor/0/cell/15,94/wall/1/shelf/2/slot/17"
node tools/babel.mjs find "the library is unlimited and cyclical."
node tools/babel.mjs wander --route 1941 --steps 24
node tools/babel.mjs seat   --route 1941
node tools/babel.mjs verify <address> <page> <line> <col> "<quote>"
```

`--json` on any command for machine-readable output. To import the modules
instead, see [`core/README.md`](core/README.md).

## Score a reader

The Library is also a decision environment with an exact readout: **citation
integrity**, the fraction of a reader's claims about text that survive checking.
No judge model — the corpus is a pure function of the address.

```sh
node core/harness.mjs                                    # the synthetic baselines
node core/agent-play.mjs start --route 1941 --budget 40   # walk it yourself, one step at a time
node core/run-model.mjs --n 5 --baselines                 # a real model, at scale
```

`agent-play.mjs` hands you one observation and takes one action back, and needs
nothing installed. `run-model.mjs` is the only thing here that does — a key and
`npm install @anthropic-ai/sdk`. Or point it at any OpenAI-style server
with `--base-url`, which needs no SDK. Readings so far: asked to copy, nobody
gets it wrong — 144 claims, 144 verified, from Fable 5.2 to a 4B local model.
Asked to *find* a rare word, the Claude tiers found it and three local models
miscounted, misread or invented. [`core/RUN.md`](core/RUN.md) has the
table and the caveats.

An agent skill is included at `.claude/skills/library-of-babel/`, which is mostly
about the discipline the environment rewards: verify every citation before
reporting it, and say what you went looking for.

## Test it

```sh
npm test          # 201 core assertions + 100 gates
npm run check     # non-zero if app/ is stale relative to core/
npm run harness   # run policies over a corpus of episodes, print the readout
```

## Layout

```
app/          the simulator, one self-contained file, generated from core/
core/         the lattice and the corpus: one implementation, three consumers
  README.md   the module tour and the babel:// scheme
  RUN.md      what one agent excursion is, and what number says it went well
spec/         the technical and design specifications, and the headless-twin pattern
tools/        a static server, a command-line Library, and the headless browser gates
runs/         scored excursions by real readers, each replayable under its own version
docs/         the case study, the bug log, and screenshots of the build
notes/        the PDF-to-Markdown converter used on the source text
ROADMAP.md    what is open, and in what order
```

Each document has one job: the specification says what the Library **is**, the
roadmap says what is **next**, the bug log says how each defect was **found**,
and the case study says how the whole thing was **made**.

## Two things worth knowing before reading the code

**A book's address is its content.** That is the story's own constraint and it
decides everything: nothing is stored, so nothing can be catalogued, since an
address is exactly as large as the book it names.

**Every symbol is computed from its own position.** `symbolAt(address, p)` is
O(1), so a page costs its own 3,200 symbols and the last page of a book is no
dearer than the first. There is no bignum anywhere in the system.

## The source text

Borges's story is **not** in this repository — it is under copyright and not ours
to redistribute. Nothing here needs it at runtime; the build, the tests and the
simulator never read it. The specifications cite short fragments for traceability,
and [`SOURCE.md`](SOURCE.md) explains the arrangement and where to put your own
copy if you want it beside the notes.

## License

MIT — see [`LICENSE`](LICENSE). It covers this repository's work, not the story.

## Reading further

- [`spec/technical-specification.md`](spec/technical-specification.md) — the
  requirements, and §17 for every departure
- [`ROADMAP.md`](ROADMAP.md) — what is open, in order of value; the previous
  roadmap and its measurements are in [`docs/ROADMAP-HISTORY.md`](docs/ROADMAP-HISTORY.md)
- [`docs/BUG-LOG.md`](docs/BUG-LOG.md) — thirty-four defects and how each was
  actually found, with what was ruled out on the way
- [`docs/CASE-STUDY.md`](docs/CASE-STUDY.md) — how it was built, weighted toward
  what went wrong
- [`core/RUN.md`](core/RUN.md) — the agent environment, its six gates, and the
  first scored reading by a real model
- [`docs/SESSION-2026-09-12.md`](docs/SESSION-2026-09-12.md) — one session's
  work reported against what it set out to do, including the two gates that
  were written vacuous and passed
