# TaskDesk | Milestone 1

TaskDesk is a single-user, desktop-first task planner. Milestone 0 established technical feasibility. The M1 checkout includes the workbook schema, task and project services, journal-based recovery, desktop UI, and local tests. M1 live acceptance is pending.

## Develop locally

From this directory, run `node --test` with Node.js 24 or later. The suite loads the Apps Script source with in-memory service mocks and synthetic data. It requires the checkout and Node.js.

- `src/` is the Apps Script V8 project.
- `tests/` contains the Node tests and service mocks.
- `docs/` contains product requirements, schema, and acceptance evidence.
- `poc/` preserves the original Milestone 0 proof of concept and historical setup notes. Keep its sandbox intact.

Read [AGENTS.md](AGENTS.md) before making changes. See the [M1 acceptance criteria](docs/ACCEPTANCE_TESTS.md) and [development deployment guide](docs/M1_DEPLOYMENT.md). Live testing requires explicit authorization and a new owner-only development project and workbook.
