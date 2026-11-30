# TaskDesk | Milestone 1

TaskDesk is a single-user, desktop-first task planner. Milestone 0 established technical feasibility. The M1 checkout includes the workbook schema, task and project services, journal-based recovery, desktop UI, and local tests. The initial development deployment passed smoke testing. Product management is reviewing live functional acceptance findings in the [M1.7 engineering report](docs/M1_7_REPORT.md).

## Develop locally

From this directory, run `node --test` with Node.js 24 or later. The suite loads the Apps Script source with in-memory service mocks and synthetic data. The M1.7 browser tests also use an installed Chrome or Edge executable. Set `TASKDESK_BROWSER` to its full path if it is outside the detected locations. Check the skipped count when reporting browser coverage.

- `src/` is the Apps Script V8 project.
- `tests/` contains the Node tests and service mocks.
- `docs/` contains product requirements, schema, and acceptance evidence.
- `poc/` preserves the original Milestone 0 proof of concept and historical setup notes. Keep its sandbox intact.

Read [AGENTS.md](AGENTS.md) before making changes. See the [M1 acceptance criteria](docs/ACCEPTANCE_TESTS.md) and [development deployment guide](docs/M1_DEPLOYMENT.md). Live testing requires explicit authorization and the dedicated owner-only development deployment.

## Development releases

ENG-002 adds a manually authorized release of an exact reviewed main commit to the existing development web app. Review the [engineering report](docs/ENG_002_REPORT.md) and [owner runbook](docs/ENG_002_RUNBOOK.md). For credential-free validation, run `node deploy/check-tests.mjs` from this directory.
