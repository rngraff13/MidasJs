export type Priority = "low" | "medium" | "high";
export type Status = "open" | "in-progress" | "closed";
export type StatusFilter = Status | "all";

export interface Issue {
  id: string;
  title: string;
  description: string;
  priority: Priority;
  status: Status;
  createdAt: string;
}

const compareIds = (a: string, b: string) => {
  const x = Number(a);
  const y = Number(b);
  return Number.isFinite(x) && Number.isFinite(y) ? x - y : a.localeCompare(b);
};

/** Newest first; ties by higher id. */
export function sortIssues(issues: readonly Issue[]): Issue[] {
  return [...issues].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || compareIds(b.id, a.id));
}

export function filterIssues(issues: readonly Issue[], status: StatusFilter, search: string): Issue[] {
  const text = search.trim().toLowerCase();
  return sortIssues(issues.filter((issue) => (status === "all" || issue.status === status) && issue.title.toLowerCase().includes(text)));
}

export function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function formatDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year!, month! - 1, day!).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
