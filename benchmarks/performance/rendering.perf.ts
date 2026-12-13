// Rendering and change-detection timings for a 1,000-row keyed table, in jsdom.
// Clicks target buttons: jsdom spends several milliseconds on its own <a> activation.
// jsdom is slower than a browser, so the numbers are a baseline for spotting
// regressions between Midas versions, not a measure of real-browser speed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ComponentTester } from "@midasjs/core/testing";
import { afterAll, describe, expect, it } from "vitest";
import { BenchModule } from "./src/bench.module.js";
import { buildRows, TableComponent } from "./src/table.component.js";

type Tester = ComponentTester<TableComponent>;

interface Scenario {
  readonly name: string;
  /** Untimed: bring the table to the starting state; may return an element the run needs. */
  readonly setup: (tester: Tester) => Element | void;
  /** Timed: the change and the check that renders it. */
  readonly run: (tester: Tester, target: Element) => void;
  /** Checked once after the timed runs, so a broken scenario cannot report a fast time. */
  readonly expectRows: number;
  readonly samples?: number;
}

interface Result {
  readonly median: number;
  readonly p95: number;
  readonly min: number;
  readonly samples: number;
}

const rows = (tester: Tester, count: number) => {
  tester.instance.rows = buildRows(count);
  tester.instance.selected = 0;
  tester.detectChanges();
};

const SCENARIOS: readonly Scenario[] = [
  { name: "create 1,000 rows", setup: (t) => rows(t, 0), run: (t) => rows(t, 1000), expectRows: 1000 },
  { name: "replace 1,000 rows", setup: (t) => rows(t, 1000), run: (t) => rows(t, 1000), expectRows: 1000 },
  {
    name: "update every 10th row",
    setup: (t) => rows(t, 1000),
    run: (t) => {
      for (let index = 0; index < t.instance.rows.length; index += 10) {
        t.instance.rows[index]!.label += " !!!";
      }
      t.detectChanges();
    },
    expectRows: 1000,
  },
  {
    name: "select a row",
    setup: (t) => {
      rows(t, 1000);
      return t.queryAll("tbody .label")[500];
    },
    run: (t, link) => t.click(link),
    expectRows: 1000,
  },
  {
    name: "swap two rows",
    setup: (t) => rows(t, 1000),
    run: (t) => {
      const next = [...t.instance.rows];
      [next[1], next[998]] = [next[998]!, next[1]!];
      t.instance.rows = next;
      t.detectChanges();
    },
    expectRows: 1000,
  },
  {
    name: "remove a row",
    setup: (t) => {
      rows(t, 1000);
      return t.queryAll("tbody .remove")[500];
    },
    run: (t, button) => t.click(button),
    expectRows: 999,
  },
  {
    name: "append 1,000 rows to 1,000",
    setup: (t) => rows(t, 1000),
    run: (t) => {
      t.instance.rows = [...t.instance.rows, ...buildRows(1000)];
      t.detectChanges();
    },
    expectRows: 2000,
  },
  { name: "clear 1,000 rows", setup: (t) => rows(t, 1000), run: (t) => rows(t, 0), expectRows: 0 },
  { name: "check 1,000 unchanged rows", setup: (t) => rows(t, 1000), run: (t) => t.detectChanges(), expectRows: 1000 },
  { name: "create 10,000 rows", setup: (t) => rows(t, 0), run: (t) => rows(t, 10_000), expectRows: 10_000, samples: 5 },
];

const WARMUP = 3;
const SAMPLES = 15;

function measure(scenario: Scenario): Result {
  const tester = new ComponentTester(TableComponent, { module: BenchModule });
  try {
    const samples = scenario.samples ?? SAMPLES;
    const times: number[] = [];
    for (let index = 0; index < WARMUP + samples; index++) {
      const target = scenario.setup(tester) ?? tester.element;
      const start = performance.now();
      scenario.run(tester, target);
      const elapsed = performance.now() - start;
      if (index >= WARMUP) {
        times.push(elapsed);
      }
    }
    expect(tester.queryAll("tbody tr"), scenario.name).toHaveLength(scenario.expectRows);
    times.sort((a, b) => a - b);
    const at = (fraction: number) => times[Math.min(times.length - 1, Math.floor(fraction * times.length))]!;
    const round = (value: number) => Math.round(value * 100) / 100;
    return { median: round(at(0.5)), p95: round(at(0.95)), min: round(times[0]!), samples };
  } finally {
    tester.destroy();
  }
}

// npm scripts run from the repository root (jsdom has no file: import.meta.url).
const directory = path.join(process.cwd(), "benchmarks", "performance", path.sep);
const baselineFile = path.join(directory, "baseline.json");
const results: Record<string, Result> = {};

describe("rendering performance (jsdom)", () => {
  for (const scenario of SCENARIOS) {
    it(scenario.name, () => {
      results[scenario.name] = measure(scenario);
    });
  }

  afterAll(() => {
    const report = { node: process.version, environment: "jsdom", date: new Date().toISOString().slice(0, 10), results };
    const recordBaseline = process.env["MIDAS_PERF_RECORD"] === "1";
    mkdirSync(path.join(directory, "results"), { recursive: true });
    writeFileSync(path.join(directory, "results", "latest.json"), `${JSON.stringify(report, null, 2)}\n`);
    if (recordBaseline) {
      writeFileSync(baselineFile, `${JSON.stringify(report, null, 2)}\n`);
    }
    const baseline = !recordBaseline && existsSync(baselineFile) ? (JSON.parse(readFileSync(baselineFile, "utf8")) as typeof report) : null;
    const lines = [
      "",
      `Midas rendering performance (jsdom, ${process.version}), milliseconds${baseline ? ` vs baseline of ${baseline.date}` : ""}`,
      `${"scenario".padEnd(30)}${"median".padStart(10)}${"p95".padStart(10)}${"min".padStart(10)}${baseline ? "  vs baseline" : ""}`,
      ...Object.entries(results).map(([name, result]) => {
        const before = baseline?.results[name];
        const change = before ? ((result.median - before.median) / before.median) * 100 : null;
        const delta = change === null ? "" : `  ${change >= 0 ? "+" : ""}${change.toFixed(0)}%`;
        return `${name.padEnd(30)}${result.median.toFixed(2).padStart(10)}${result.p95.toFixed(2).padStart(10)}${result.min.toFixed(2).padStart(10)}${delta}`;
      }),
      recordBaseline ? `\nBaseline written to ${baselineFile}` : "",
    ];
    process.stdout.write(`${lines.join("\n")}\n`);
  });
});
