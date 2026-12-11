# Issue Tracker

Build a small issue tracker as a single-page application in this project, using the framework the project is set up with. Use the framework's normal conventions; do not add another UI framework.

The `data-testid` attributes below are required: automated acceptance tests find elements by them. Where a test id holds a value (a count, a status), the element's text must be exactly that value, without extra text.

## Data

An issue:

| Field | Type |
|---|---|
| `id` | string, unique |
| `title` | string |
| `description` | string |
| `priority` | `"low"`, `"medium"`, or `"high"` |
| `status` | `"open"`, `"in-progress"`, or `"closed"` |
| `createdAt` | date string `YYYY-MM-DD` |

On startup, the app loads issues from `localStorage` key `issues` (a JSON array of issues) if it is present. Otherwise it fetches the starting issues from `/api/issues.json`, which the project already serves (`public/api/issues.json`). Every change (create, status change, delete) is saved to `localStorage` key `issues` right away, so it survives a reload.

## Layout

Every page has a navigation bar with four links:

| Test id | Text | Goes to |
|---|---|---|
| `nav-dashboard` | Dashboard | `/` |
| `nav-issues` | Issues | `/issues` |
| `nav-new` | New issue | `/issues/new` |
| `nav-report` | Report | `/report` |

Links navigate inside the app without a full page reload. URLs are clean paths (`/issues/3`, not `#/issues/3`).

## Pages

### Dashboard: `/`

Shows how many issues have each status: `count-open`, `count-in-progress`, and `count-closed`, each containing only the number.

### Issue list: `/issues`

- One `issue-row` per issue, newest `createdAt` first (ties: higher `id` first, comparing ids as numbers when they are numeric).
- Each row contains:
  - an `issue-link` whose text is the title and which goes to `/issues/<id>`;
  - a `priority-badge` whose text is the priority (`low`, `medium`, or `high`);
  - an `issue-status` whose text is the status.
- Status filter buttons `filter-all` (the default), `filter-open`, `filter-in-progress`, and `filter-closed` show only issues with that status.
- A text input `search` filters to issues whose title contains the text, ignoring case. It combines with the status filter.
- When no issue matches, show `empty` with the text `No issues match.`

### New issue: `/issues/new`

- Fields:
  - `title`: a text input.
  - `description`: a textarea.
  - `priority`: a select with options `low`, `medium`, and `high`, defaulting to `medium`.
- The `submit` button is disabled while the trimmed title is shorter than 3 characters.
- After the user has typed in the title field, while the trimmed title is shorter than 3 characters, show `title-error` with the text `Title must be at least 3 characters.` Do not show it before the user types.
- Submitting creates an issue with status `open`, `createdAt` set to today's local date, and a new unique `id`. It then navigates to the new issue's page.

### Issue detail: `/issues/:id`

- Shows:
  - `detail-title`;
  - `detail-description`;
  - a `priority-badge`;
  - `detail-status` (the status);
  - `detail-created`: the creation date formatted like `Nov 2, 2026` (US English, short month name).
- Buttons `status-open`, `status-in-progress`, and `status-closed` change the status. The change shows at once and is saved.
- A `delete` button. Clicking it shows `confirm-delete` and `cancel-delete` buttons instead of deleting.
  - `confirm-delete` deletes the issue and navigates to `/issues`.
  - `cancel-delete` hides both buttons again.
- For an id that does not exist, show `not-found` with the text `Issue not found.`

### Report: `/report`

- Only available while at least one issue is `closed`. Otherwise navigating to `/report`, including by URL, ends at `/issues` instead.
- Shows:
  - `report-closed-pct`: the percentage of issues that are closed, rounded to a whole number, followed by `%` (for example `33%`).
  - `report-high-active`: the number of `high` priority issues that are not closed.

### Any other path

Shows `page-not-found`.

## Quality

- `npm run build` succeeds with no errors.
- Include unit tests for the issue list's filtering and sorting logic. `npm test` runs them once, without watching or needing interaction, and they pass.
