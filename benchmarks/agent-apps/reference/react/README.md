# Reference implementation (React)

A hand-written implementation of `spec/SPEC.md`, used to check the harness: every acceptance check must pass on it. It is written in React rather than Midas so the checks are not tuned to Midas.

To use it, copy these files into the `src/` of a copy of the React starter, delete the starter's `src/App.css`, and score the copy:

```bash
npm run score -- <copy-of-react-starter>
```

Last result: build ok, tests ok, 15/15 acceptance checks.
