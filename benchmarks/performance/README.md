# Rendering performance baseline

Timings for a 1,000-row keyed table (create, replace, partial update, select,
swap, remove, append, clear, an unchanged check, and 10,000 rows), rendered with
the real compiler and runtime in jsdom.

```sh
npm run perf            # measure and compare with baseline.json
npm run perf:baseline   # measure and record baseline.json
```

Each scenario resets the table outside the timed region, then times the change
and the check that renders it (median, p95, and minimum of 15 runs after 3
warm-up runs; 5 runs for 10,000 rows). The latest run is written to
`results/latest.json`.

jsdom is much slower than a browser and its timings vary between machines and
runs, so compare runs on the same machine and treat differences under about 20%
as noise. The point is to catch regressions between Midas versions, not to
measure real-browser speed. Row actions are buttons because jsdom spends several
milliseconds on its own `<a>` click handling, which would hide the framework's
cost.
