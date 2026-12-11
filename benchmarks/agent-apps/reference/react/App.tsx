import { useState } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate, useParams } from "react-router";
import { filterIssues, formatDate, type Priority, type Status, type StatusFilter } from "./issues";
import { IssuesProvider, useIssues } from "./store";

function Dashboard() {
  const { issues } = useIssues();
  const count = (status: Status) => issues.filter((issue) => issue.status === status).length;
  return (
    <>
      <h1>Dashboard</h1>
      <p>Open: <span data-testid="count-open">{count("open")}</span></p>
      <p>In progress: <span data-testid="count-in-progress">{count("in-progress")}</span></p>
      <p>Closed: <span data-testid="count-closed">{count("closed")}</span></p>
    </>
  );
}

function IssueList() {
  const { issues } = useIssues();
  const [status, setStatus] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const shown = filterIssues(issues, status, search);
  return (
    <>
      <h1>Issues</h1>
      {(["all", "open", "in-progress", "closed"] as const).map((filter) => (
        <button key={filter} data-testid={`filter-${filter}`} onClick={() => setStatus(filter)} disabled={status === filter}>{filter}</button>
      ))}
      <input data-testid="search" placeholder="Search" value={search} onChange={(event) => setSearch(event.target.value)} />
      {shown.length === 0 && <p data-testid="empty">No issues match.</p>}
      <ul>
        {shown.map((issue) => (
          <li key={issue.id} data-testid="issue-row">
            <Link data-testid="issue-link" to={`/issues/${issue.id}`}>{issue.title}</Link>{" "}
            <span data-testid="priority-badge">{issue.priority}</span>{" "}
            <span data-testid="issue-status">{issue.status}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function NewIssue() {
  const { create } = useIssues();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [touched, setTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority>("medium");
  const valid = title.trim().length >= 3;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) navigate(`/issues/${create(title, description, priority).id}`);
      }}
    >
      <h1>New issue</h1>
      <input data-testid="title" value={title} onChange={(event) => { setTitle(event.target.value); setTouched(true); }} />
      {touched && !valid && <p data-testid="title-error">Title must be at least 3 characters.</p>}
      <textarea data-testid="description" value={description} onChange={(event) => setDescription(event.target.value)} />
      <select data-testid="priority" value={priority} onChange={(event) => setPriority(event.target.value as Priority)}>
        <option value="low">low</option>
        <option value="medium">medium</option>
        <option value="high">high</option>
      </select>
      <button data-testid="submit" type="submit" disabled={!valid}>Create</button>
    </form>
  );
}

function IssueDetail() {
  const { id } = useParams();
  const { loaded, issues, setStatus, remove } = useIssues();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const issue = issues.find((candidate) => candidate.id === id);
  if (!loaded) return null;
  if (!issue) return <p data-testid="not-found">Issue not found.</p>;
  return (
    <>
      <h1 data-testid="detail-title">{issue.title}</h1>
      <p data-testid="detail-description">{issue.description}</p>
      <p>
        <span data-testid="priority-badge">{issue.priority}</span> <span data-testid="detail-status">{issue.status}</span>{" "}
        <span data-testid="detail-created">{formatDate(issue.createdAt)}</span>
      </p>
      {(["open", "in-progress", "closed"] as const).map((status) => (
        <button key={status} data-testid={`status-${status}`} onClick={() => setStatus(issue.id, status)}>{status}</button>
      ))}
      {confirming ? (
        <>
          <button data-testid="confirm-delete" onClick={() => { remove(issue.id); navigate("/issues"); }}>Really delete</button>
          <button data-testid="cancel-delete" onClick={() => setConfirming(false)}>Cancel</button>
        </>
      ) : (
        <button data-testid="delete" onClick={() => setConfirming(true)}>Delete</button>
      )}
    </>
  );
}

function Report() {
  const { loaded, issues } = useIssues();
  if (!loaded) return null;
  const closed = issues.filter((issue) => issue.status === "closed").length;
  if (closed === 0) return <Navigate to="/issues" replace />;
  return (
    <>
      <h1>Report</h1>
      <p>Closed: <span data-testid="report-closed-pct">{Math.round((100 * closed) / issues.length)}%</span></p>
      <p>Active high priority: <span data-testid="report-high-active">{issues.filter((issue) => issue.priority === "high" && issue.status !== "closed").length}</span></p>
    </>
  );
}

export default function App() {
  return (
    <IssuesProvider>
      <BrowserRouter>
        <nav>
          <Link data-testid="nav-dashboard" to="/">Dashboard</Link> <Link data-testid="nav-issues" to="/issues">Issues</Link>{" "}
          <Link data-testid="nav-new" to="/issues/new">New issue</Link> <Link data-testid="nav-report" to="/report">Report</Link>
        </nav>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/issues" element={<IssueList />} />
          <Route path="/issues/new" element={<NewIssue />} />
          <Route path="/issues/:id" element={<IssueDetail />} />
          <Route path="/report" element={<Report />} />
          <Route path="*" element={<p data-testid="page-not-found">Page not found.</p>} />
        </Routes>
      </BrowserRouter>
    </IssuesProvider>
  );
}
