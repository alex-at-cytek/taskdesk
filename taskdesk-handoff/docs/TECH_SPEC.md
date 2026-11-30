# Technical specification | v0.1
## Architecture
Apps Script V8 web app (HTML Service, vanilla JS/CSS, google.script.run) -> service layer -> Sheets repository. Google owner-only deployment; execute as owner. ChatGPT reads records and writes approved structured requests to staging, not directly to production Tasks. Apps Script validates and applies requests. Manual JSON import fallback. No paid API, no autonomous ChatGPT invocation from Apps Script. Google Calendar service later; manual capacity first. Private GitHub, optional clasp, Node built-in test runner, JSDoc. Keep spreadsheet ID in Script Properties; no hardcoded production IDs. Separate development/production resources; explicit deploy approval.
## Later services and proposed interfaces
TaskService, ProjectService, PlanningService, ReviewService, RecurrenceService, CalendarService, IntegrationService, Repository, AuditService, ValidationService, BackupService. Later milestones propose narrow functions for daily plan generation, plan approval, dashboard queries, and applying pending changes. The approved M1 function signatures are below. Keep helpers private. Return serializable DTOs, normalize numeric versions and ISO date strings. Stable error codes and user-visible errors. Use textContent, not raw HTML, for task text; reject/escape formula injection in all text fields. Validate enum, date, field length, FK and version; never trust browser or connector. Use UUIDs. Batch reads/writes; avoid per-cell loops.
## Approved M1 implementation

The app is the supported writer to the development workbook. Owner verification is enforced by the deployment policy and the server functions. Setup requires the configured workbook ID in Script Properties. Use synthetic data in a private, dedicated workbook.

| Entity | Exposed functions |
|---|---|
| Task | `createTask`, `getTask`, `listTasks`, `updateTask`, `transitionTask`, `completeTask`, `reopenTask`, `cancelTask` |
| Project | `createProject`, `getProject`, `listProjects`, `updateProject`, `archiveProject` |
| Workspace | `getWorkspace`, `initializeTaskDesk`, `recoverTaskDesk` |

A record lookup takes a UUID. Task creation takes `{operation_id, title}`. Project creation takes `{operation_id, name, domain?, description?}`. Every existing-record mutation takes `{operation_id, id, expected_version}`. An update adds a `changes` object and a transition adds `status` and, when required, `review_date`. Existing-record requests use the last observed version. A new UUID identifies each new action. Retry the same normalized request and UUID after an uncertain response. The original result can have an older version than the current record. Read again before the next mutation.

### Task status transitions

| Current status | Allowed destinations and actions |
|---|---|
| INBOX | ACTIVE, IN_PROGRESS, WAITING, DEFERRED, COMPLETED via Complete, CANCELLED via Cancel |
| ACTIVE | IN_PROGRESS, WAITING, DEFERRED, COMPLETED via Complete, CANCELLED via Cancel |
| IN_PROGRESS | ACTIVE, WAITING, DEFERRED, COMPLETED via Complete, CANCELLED via Cancel |
| WAITING | ACTIVE, IN_PROGRESS, DEFERRED, COMPLETED via Complete, CANCELLED via Cancel |
| DEFERRED | ACTIVE, IN_PROGRESS, WAITING, COMPLETED via Complete, CANCELLED via Cancel |
| COMPLETED | ACTIVE via Reopen |
| CANCELLED | ACTIVE via Reopen |

Entering Waiting or Deferred requires an explicit valid review date. Reactivation is manual. Updates edit task metadata while the lifecycle operations change status. Completion sets the completion timestamp. Reopening clears it and keeps historical events. Task cancellation and project archive retain records and references. There is no permanent deletion or project unarchive operation in M1.

### M1.7 browser behavior and diagnostics

From task views, a nonblank search matches all task statuses within the selected domain, including tasks linked to a matching project name. Clearing the query restores the selected view. Selecting a navigation item clears the query and retains the domain. Projects searches project names and descriptions.

The task editor separates metadata updates from status changes. Selecting a destination requires an explicit move. Waiting and Deferred require a date in the status form. The confirmation uses the saved record, and the status action opens a matching view if the task leaves the previous one. A failed read after a confirmed write prompts Refresh.

Unexpected server exceptions emit a code-owned operation name and one fixed diagnostic category. The owner can correlate these with execution time in Apps Script. TaskDesk client errors keep their existing codes. The write protocol and schema remain version 1.

### Write and recovery protocol

1. Acquire the Apps Script project lock. Check the operation UUID and current record version. Validate the proposed change before writing.
2. Write and flush a PREPARED journal row containing the completed intent. Re-read authoritative state before applying it.
3. Apply and flush the authoritative row if it matches the before state. If it already matches the intended after state, resume at the next missing write.
4. For tasks, append and flush the operation-keyed audit event when absent. An existing event must match the intent and the corresponding entity write.
5. Mark the journal COMMITTED and flush. The response comes from the committed intent. Project audit evidence lives in the journal.

A same-ID retry, a valid read, or the owner recovery function can resume the single prepared operation. A different mutation returns RECOVERY_REQUIRED while a prepared operation is outstanding. A conflicting entity or audit row is quarantined with a reason, and the service blocks further mutations of that entity. A quarantined record can still be read when its identity is unambiguous. Preserve evidence and review the workbook and journal before remediation. M1 has no automatic override or repair for quarantined records.

Sheets has no transaction spanning these writes. Brief partial states can exist after interruption. Locks coordinate executions within this Apps Script project. A connector, second project, or manual edit can race these checks and bypass them entirely. Read/compare detects observed differences and does not provide transaction isolation or tamper-proof audit. The workbook and journal both contain task data and require the same private access. M1 uses batched reads and in-memory filtering for a small single-owner workbook. Quotas, journal growth, production backup and restore, and the 5,000-task target require later validation.

## Ranking (M2)
Score = 35P + 30U + 15D + 10A + 10F, each factor 0–1. Priority P0=1 P1=.8 P2=.5 P3=.2. Hard deadline urgency: overdue or 0–1 days=1; 2–3=.85; 4–7=.6; 8–14=.3; >14=.1; none=0. Suggested due contributes lower urgency; exact mapping, dependency default, aging cap and fit function are provisional and must be documented/tested before implementation. Exclude terminal, waiting, deferred, inbox from normal ranking; surface deadline risks independently; P0 mandatory review. Proposed plan selects eligible tasks within available capacity after configurable 20% buffer; explicit approval and overload override; never silently schedule or change hard deadlines. Unfinished commitments return to replanning. Calendar later subtracts meetings and buffer; avoid double subtraction.
## Staging (M3)
Operations CREATE_TASK, UPDATE_TASK, COMPLETE_TASK, DEFER_TASK, CANCEL_TASK, REOPEN_TASK, APPROVE_PLAN. Schema version 1, unique change_id, operation, task_id where applicable, expected_version for updates, payload, approval status. Only explicitly approved requests applied. Validate allowed keys, operation, version, identity, payload and approval. Duplicate IDs must not create duplicate tasks; reject stale version. Staging in same workbook is procedural, not access isolation: evaluate separate staging workbook with least privilege before production. Do not trust status alone as proof of approval; design approval boundary in app. Use LockService for app writers, optimistic versions, durable operation IDs, audit events and recovery journal. Sheets is nontransactional; document crash recovery for partial task/history writes. Connector writes bypass script locks; prohibit direct production edits as normal workflow.
## Automation and security
Five-minute approved queue processing (subject to quotas), daily review/recurrence/backup, weekly summary; deterministic only. AI briefings on demand. No triggers until approved. Owner-only access; test signed-out denial; never public. Secrets in Script Properties, not repo. Backup to private Drive, versioned restore test. Configure America/Los_Angeles in script and Sheet; date-only ISO strings, UTC timestamps. Avoid logging sensitive payloads. Test quota/performance at scale; no guarantees yet. Corporate data governance unresolved.

## ENG-002 development tooling

The release tool stages tracked source, validates the owner-only manifest and existing deployment, pushes through pinned clasp, verifies an immutable version and updates the existing deployment ID. The [engineering report](ENG_002_REPORT.md) describes the review boundary, Google management scopes, draft races and release metadata.
