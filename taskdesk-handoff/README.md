# TaskDesk | Development baseline v0.1
Single-user desktop-first task planning app. Milestone 0 feasibility passed; production implementation not started. Read AGENTS.md and docs/PRD.md, TECH_SPEC.md, DATA_SCHEMA.md, ACCEPTANCE_TESTS.md, MILESTONE_0_REPORT.md and ROADMAP.md.

## Start development
1. Extract this archive; create an empty private GitHub repository named taskdesk. Do not add a second README when creating it.
2. Commit these files to the repository (GitHub web upload or local git). The poc/ folder is historical, not a deployable production baseline. It includes a synthetic sandbox ID; keep repository private.
3. Connect Codex to that repository, and use docs/CODEX_START.md as the initial prompt.
4. Review M1 implementation and local tests before authorizing a new development Sheet and owner-only deployment. Do not overwrite the existing sandbox.

## Structure
- docs/: authoritative proposed requirements and test plan
- poc/: original M0 source and historical setup notes (deployment status superseded by M0 report)
- src/, tests/: reserved for M1 implementation

No paid API is required for conversational integration. Scheduled AI execution is not established. No production data or credentials included. The sandbox ID is a resource identifier, not an authentication secret.
