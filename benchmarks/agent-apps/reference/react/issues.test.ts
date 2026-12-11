import { describe, expect, it } from "vitest";
import { filterIssues, type Issue } from "./issues";

const issue = (id: string, createdAt: string, status: Issue["status"], title = `Issue ${id}`): Issue => ({ id, title, description: "", priority: "low", status, createdAt });

describe("filterIssues", () => {
  const issues = [issue("2", "2026-11-02", "open"), issue("3", "2026-11-02", "closed", "Login bug"), issue("10", "2026-11-03", "open")];

  it("sorts newest first, ties by higher id", () => {
    expect(filterIssues(issues, "all", "").map((i) => i.id)).toEqual(["10", "3", "2"]);
  });

  it("filters by status and search text", () => {
    expect(filterIssues(issues, "open", "").map((i) => i.id)).toEqual(["10", "2"]);
    expect(filterIssues(issues, "all", "LOGIN").map((i) => i.id)).toEqual(["3"]);
    expect(filterIssues(issues, "open", "login")).toEqual([]);
  });
});
