import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { today, type Issue, type Priority, type Status } from "./issues";

const KEY = "issues";

interface IssueStore {
  loaded: boolean;
  issues: Issue[];
  create(title: string, description: string, priority: Priority): Issue;
  setStatus(id: string, status: Status): void;
  remove(id: string): void;
}

const IssuesContext = createContext<IssueStore | null>(null);

export function IssuesProvider({ children }: { children: ReactNode }) {
  const [issues, setIssues] = useState<Issue[] | null>(() => {
    const saved = localStorage.getItem(KEY);
    return saved ? (JSON.parse(saved) as Issue[]) : null;
  });

  useEffect(() => {
    if (issues === null) {
      fetch("/api/issues.json")
        .then((response) => response.json())
        .then((loaded: Issue[]) => setIssues((current) => current ?? loaded));
    }
  }, [issues]);

  const save = (next: Issue[]) => {
    localStorage.setItem(KEY, JSON.stringify(next));
    setIssues(next);
  };

  const list = issues ?? [];
  const store: IssueStore = {
    loaded: issues !== null,
    issues: list,
    create(title, description, priority) {
      const ids = list.map((issue) => Number(issue.id)).filter(Number.isFinite);
      const issue: Issue = { id: String(Math.max(0, ...ids) + 1), title: title.trim(), description, priority, status: "open", createdAt: today() };
      save([...list, issue]);
      return issue;
    },
    setStatus(id, status) {
      save(list.map((issue) => (issue.id === id ? { ...issue, status } : issue)));
    },
    remove(id) {
      save(list.filter((issue) => issue.id !== id));
    },
  };
  return <IssuesContext.Provider value={store}>{children}</IssuesContext.Provider>;
}

export function useIssues(): IssueStore {
  const store = useContext(IssuesContext);
  if (!store) throw new Error("useIssues outside IssuesProvider");
  return store;
}
