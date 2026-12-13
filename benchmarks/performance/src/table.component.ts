import { Component } from "@midasjs/core";

export interface Row {
  readonly id: number;
  label: string;
}

const ADJECTIVES = ["pretty", "large", "big", "small", "tall", "short", "long", "handsome", "plain", "quaint", "clean", "elegant"];
const COLORS = ["red", "yellow", "blue", "green", "pink", "brown", "purple", "orange", "white", "black"];
const NOUNS = ["table", "chair", "house", "lamp", "desk", "pony", "cookie", "sandwich", "burger", "pizza", "mouse", "keyboard"];

let nextId = 1;
let seed = 1;

/** Deterministic pseudo-random index, so every run builds the same labels. */
function pick(length: number): number {
  seed = (seed * 16807) % 2147483647;
  return seed % length;
}

export function buildRows(count: number): Row[] {
  const rows: Row[] = [];
  for (let index = 0; index < count; index++) {
    rows.push({ id: nextId++, label: `${ADJECTIVES[pick(ADJECTIVES.length)]} ${COLORS[pick(COLORS.length)]} ${NOUNS[pick(NOUNS.length)]}` });
  }
  return rows;
}

/** A keyed table with a selection, a remove button per row, and a summary line. */
@Component({ selector: "bench-table", view: "./table.component.html" })
export class TableComponent {
  rows: Row[] = [];
  selected = 0;

  select(row: Row): void {
    this.selected = row.id;
  }

  remove(row: Row): void {
    this.rows = this.rows.filter((candidate) => candidate !== row);
  }
}
