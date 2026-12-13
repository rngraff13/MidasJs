# Agent app benchmark

Measures how well a coding agent builds the same application in **Midas**, **React**, and **Angular**: how often it meets the spec, and what it costs to get there.

The agent gets an identical task in each framework: build the issue tracker in [`spec/SPEC.md`](spec/SPEC.md) from the framework's standard starter, with the prompt in [`spec/PROMPT.md`](spec/PROMPT.md). Then the harness scores the result the same way for every framework.

Everything needed to check published results, or to run your own with other models, is in this folder. Published runs are in [`published/`](published/README.md).

## Quick start

You need Node.js 22.22.2+ (or 24.15+, or 26+), git, Google Chrome, and an agent CLI. The default agent is [Claude Code](https://docs.claude.com/en/docs/claude-code): `claude` on the `PATH`, signed in.

```bash
git clone https://github.com/rngraff13/MidasJs.git
cd MidasJs/benchmarks/agent-apps
npm install        # the harness's one dependency, playwright-core (it uses your installed Chrome)
npm run setup      # checks prerequisites, creates the three starters, checks the harness
```

`setup` takes a few minutes and needs the network once. It ends with the harness checking itself: a hand-written reference app must pass all 15 checks, the untouched starter none, and every starter must build. If anything is missing, it says what and how to fix it. `npm run doctor` repeats just the prerequisite checks.

Then try one trial, to see the time and cost on your account:

```bash
npm run bench -- --framework midas --trials 1 --run try-1
npm run report -- try-1
```

And run the benchmark: three frameworks, three trials each, interleaved.

```bash
npm run bench -- --run my-run --model <model-id>
npm run report -- my-run
```

`bench` shows what it will run and asks before starting (`--yes` skips the question). If a run is interrupted, `npm run bench -- --run my-run --resume` finishes the trials that are missing. Each trial is a full agent session; with Claude Opus, one took 3 to 6 minutes and cost about $1 to $1.50 at API prices in our runs.

## Checking published results

Every published run in [`published/`](published/README.md) has, per trial: the scores (`.json`), the agent's changes to the starter (`.patch`), and the agent's full transcript (`.jsonl.gz`). Each run's `REPORT.md` lists the agent and its version, the model, the exact package versions of each starter, and the harness commit.

**Re-score the published trials** on your machine, without running an agent. This applies each trial's patch to a fresh starter, then builds, tests, and runs the acceptance checks again:

```bash
npm run setup -- --midas <Midas version from the run's REPORT.md>
npm run rescore -- <published-run>
npm run rescore -- <published-run> midas-2      # one trial
```

It prints `same` or `DIFFERENT` for each trial, and which checks changed.

**Compare your own run** with a published one, measure by measure:

```bash
npm run compare -- my-run <published-run>
```

`compare` warns if the runs used different versions of the task or the checks. Each run records a hash of the spec, prompt, seed data, and checks.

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
  - **Midas**: `create-midas` (the `app` template), installed from npm with `npm create midas@<versions.midas>`, exactly as users install it. It includes a router, Vitest, and `AGENTS.md`.
  - **React**: `create-vite` `react-ts`. Its template has no router and no test runner, so the starter adds `react-router`, `vitest`, and `jsdom` with `"test": "vitest run"`, to match what the other two include.
  - **Angular**: `ng new` with routing, CSS, and no SSR. It includes Angular's own agent instructions (`--ai-config`), the counterpart of Midas's `AGENTS.md`.
- **The same clean agent for everyone.** Your own agent setup must not leak into trials, or results would differ from machine to machine. The default Claude Code arguments give the agent exactly six tools (`Read`, `Edit`, `Write`, `Glob`, `Grep`, `Bash`), with shell access limited to `npm`, `npx`, `node`, `git`, `ls`, and `cat`. They also load no MCP servers, skills, or slash commands, ignore your user-level settings (`--setting-sources project,local`), and keep trial sessions out of your session history.
- **Isolation.** Trials run outside this repository (default: `<os temp>/midas-agent-bench`). Inside it, the agent would load the repository's own agent instructions and could resolve Midas from its source. The harness refuses a work directory inside the repository.
- **Several trials, interleaved.** Agents are not deterministic. Run at least 3 trials per framework and compare medians. The runner alternates frameworks (midas, react, angular, midas, ...) so that changes in API speed over a long run affect them evenly.
- **Fresh agent sessions.** Each trial is a new headless session with no memory of earlier ones.

## Commands

| Command | What it does |
|---|---|
| `npm run setup` | Everything below up to `selfcheck`, in order. `--midas <version>` pins Midas; `--fresh` re-creates every starter. |
| `npm run doctor` | Checks Node.js, git, npm, Chrome, the agent CLI, and the starters. |
| `npm run prepare-starters` | Creates the starters. `--framework react` for one; `--midas <version>`. |
| `npm run selfcheck` | Checks the harness with the reference app and the untouched starters. |
| `npm run bench` | Runs trials. `--run <name>`, `--model <id>`, `--framework midas,react`, `--trials <n>`, `--resume`, `--yes`. |
| `npm run report -- <run>` | Writes and prints the run's `REPORT.md`. |
| `npm run compare -- <run> <run>` | Medians of two or more runs side by side. |
| `npm run rescore -- <run> [trial]` | Rebuilds trials from their patches and scores them again. |
| `npm run score -- <project> [transcript]` | Scores any project directory, for example a trial you changed by hand. |
| `npm run publish-run -- <run>` | Copies one of your runs to `published/`, with local paths removed. See [Publishing a run](#publishing-a-run). |

A `<run>` is a run name from `results/` (your runs, not committed) or `published/`, or a path to a run directory. Results go to `results/<run>/`. Trial projects stay in the work directory, so you can open one and see what the agent built.

## Other models and agents

**Another Claude model**: pass `--model <model-id>` to `bench`, or set `agent.model` in `bench.config.json`.

**Another agent CLI**: copy `bench.config.json`, change `agent`, and pass the copy to every command with `--config <file>`. Any agent works if it can run non-interactively in the current directory with the prompt on standard input:

| Field | Meaning |
|---|---|
| `name` | Shown in reports. |
| `command`, `args` | The command line. The prompt arrives on standard input; standard output is saved as the transcript. |
| `modelArgs` | Added when a model is given; `{model}` is replaced with it. |
| `versionArgs` | Arguments that print the agent's version, recorded in each run. |
| `transcript` | The transcript parser for the effort metrics. Only `claude-code` exists so far. |
| `timeoutMinutes` | How long a trial may take before it is stopped. |

Give the agent the same restrictions as the default: only file and shell tools, no web access, and none of your personal configuration. Agents without a transcript parser get outcome scores (acceptance, build, tests, lines added) but no effort metrics. To add effort metrics, add a parser to `PARSERS` in [`scripts/transcript.mjs`](scripts/transcript.mjs).

## Publishing a run

```bash
npm run publish-run -- my-run --note "1.0.0-rc.1, Opus"
```

This copies the run to `published/my-run/`: run settings, scores, patches, gzipped transcripts, and `REPORT.md`. It also updates the list in `published/README.md`. Your work directory, temp directory, home directory, and user name are replaced with placeholders. The script then checks the published files for anything left: your home directory, your user name in a path, or your git email. Transcripts contain everything the agent read and wrote, so look over them before committing.

## Changing the harness

After changing the spec, the checks, or a framework version, run `npm run selfcheck`. [`reference/react`](reference/react) is the hand-written implementation of the spec that every check must pass. If you change the spec or the checks, update it too.

The checks have also been tested in the other direction: a copy of the reference app with four planted bugs failed exactly the four checks meant to catch them. The bugs were: the report guard not waiting for data, the title error showing before typing, delete without confirmation, and status changes not saved.

## Limitations

- **Who wrote it.** The spec and checks were written by the same assistant that helped design Midas. They aim to be neutral, and the spec deliberately needs things Midas has no special support for. Reviews of `spec/SPEC.md` and `scripts/acceptance.mjs` are welcome.
- **Prior knowledge is part of the result.** Models have seen far more React and Angular than Midas. That is a real cost of a new framework, not a flaw in the benchmark; Midas's `AGENTS.md` and `mds guide` are its answer to it. Running more than one model shows how much the result depends on it.
- **One small app.** The issue tracker is a routine single-page app of a few hundred lines. Larger apps, changes to an existing codebase, and long sessions are different tasks. Add more specs to cover them.
- **Published Midas only.** The benchmark measures a Midas release on npm, not this repository's working tree. To benchmark unreleased changes, publish a prerelease first.
- **Same versions, same scores.** Rescoring a trial with different starter versions (a newer Vite, say) can change its outcome. `rescore` says when your starter versions differ from the run's.
