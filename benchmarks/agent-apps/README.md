# Agent app benchmark

Measures how well a coding agent builds the same application in **Midas**, **React**, and **Angular**: how often it meets the spec, and what it costs to get there.

The agent gets an identical task in each framework: build the issue tracker in [`spec/SPEC.md`](spec/SPEC.md) from the framework's standard starter, with the prompt in [`spec/PROMPT.md`](spec/PROMPT.md). Then the harness scores the result the same way for every framework.

## What is measured

**Outcome** (does the app work?)

- **Acceptance**: 15 browser checks against the built app, in real Chrome. They find elements only by the `data-testid` attributes the spec requires, so they do not depend on the framework. See [`scripts/acceptance.mjs`](scripts/acceptance.mjs).
- **Build**: `npm run build` succeeds.
- **Tests**: `npm test` passes. The spec asks for unit tests of the filtering and sorting logic.

**Effort** (from the agent's transcript)

- **Tool calls**, by tool, and shell commands by kind (`mds`, `ng`, installs, build/test, looking around).
- **Tool errors**: tool results reported as errors (failed commands, bad edits).
- **Looks before first edit**: file reads, searches, and read-only `mds` commands (`guide`, `inspect`, `list`) before the agent first changes a file. This is the cost of getting oriented.
- **Turns, tokens, cost, and time**, as the agent reports them.
- **Lines added**, from `git diff` against the starter (lockfile excluded).

`npm run report` gives medians per framework and a row per trial.

## Fairness rules

- **Same task.** Every framework gets the same spec, prompt, model, and agent settings. The spec includes work no framework does for you (fetching JSON, form validation, localStorage, an async route guard), so it is not just Midas's strengths.
- **Standard starters**, pinned in `bench.config.json`, with dependencies installed beforehand. Installs are not part of the run.
  - **Midas**: `create-midas` (the `app` template). It includes a router, Vitest, and `AGENTS.md`.
  - **React**: `create-vite` `react-ts`. Its template has no router and no test runner, so the starter adds `react-router`, `vitest`, and `jsdom` with `"test": "vitest run"`, to match what the other two include.
  - **Angular**: `ng new` with routing, CSS, and no SSR. It includes Angular's own agent instructions (`--ai-config`), the counterpart of Midas's `AGENTS.md`.
- **Isolation.** Trials run outside this repository (default: `<os temp>/midas-agent-bench`). Inside it, the agent would load the repository's `CLAUDE.md` and could resolve Midas from its source. The harness refuses a work directory inside the repository.
  - Midas is installed from tarballs packed from this repository, as users would install it from npm.
- **Several trials, interleaved.** Agents are not deterministic. Run at least 3 trials per framework and compare medians. The runner alternates frameworks (midas, react, angular, midas, ...) so that changes in API speed over a long run affect them evenly.
- **Fresh agent sessions.** Each trial is a new headless session with no memory of earlier ones.

## Running it

Requires Node.js 22.22.2+ (or 24.15+, or 26+), Google Chrome, and an agent CLI. The default is Claude Code: `claude` on the `PATH`, signed in.

```bash
cd benchmarks/agent-apps
npm install                    # playwright-core only: it drives the installed Chrome, no browser download
npm run prepare-starters       # creates the three starters (needs the network once)
```

**1. Check the harness.** [`reference/react`](reference/react) is a hand-written implementation of the spec. Copy it into a React starter and score it:

```bash
npm run score -- <path-to-reference-project>
```

All 15 checks should pass. If you change the spec or the checks, update the reference app and check again.

The checks have also been checked in the other direction:
- the untouched React starter scores 0/15;
- a copy of the reference app with four planted bugs fails exactly the four checks meant to catch them. The bugs were: the report guard not waiting for data, the title error showing before typing, delete without confirmation, and status changes not saved.

**2. Try one trial** and look at the cost before running the full set:

```bash
npm run bench -- --framework midas --trials 1 --run smoke
npm run report -- smoke
```

**3. Run the benchmark:**

```bash
npm run bench -- --run sonnet-1 --model <model-id>
npm run report -- sonnet-1
```

Results go to `results/<run>/`: one JSON file per trial, the agent's transcript (`.jsonl`), and `REPORT.md`. Trial projects stay in the work directory, so you can inspect them or re-score one with `npm run score -- <project> <transcript>`.

### The agent command

`bench.config.json` → `agent` holds the command and arguments. The prompt is passed on standard input.

The defaults are for Claude Code's headless mode: `-p`, `--output-format stream-json --verbose`, edits accepted, and an allow-list of tools. That list includes shell access for `npm`, `npx`, `node`, `git`, `ls`, and `cat`. Check the flags against `claude --help` for your version.

Any other agent CLI works if it runs non-interactively in the current directory. The effort metrics come from Claude Code's transcript format, so other agents get outcome scores only, unless you add a parser to `scripts/transcript.mjs`.

## Limitations

- **Who wrote it.** The spec and checks were written by the same assistant that helped design Midas. They aim to be neutral, and the spec deliberately needs things Midas has no special support for. Still, have someone else review `spec/SPEC.md` and `scripts/acceptance.mjs` before publishing results.
- **Prior knowledge is part of the result.** Models have seen far more React and Angular than Midas. That is a real cost of a new framework, not a flaw in the benchmark; Midas's `AGENTS.md` and `mds guide` are its answer to it. Running more than one model shows how much the result depends on it.
- **One small app.** The issue tracker is a routine single-page app of a few hundred lines. Larger apps, changes to an existing codebase, and long sessions are different tasks. Add more specs to cover them.
- **Pre-release Midas.** Until Midas is on npm, its starter installs from local tarballs.
