# Data schema | v0.1
Header row 1, stable IDs, no row-number identity. Blank = null; date-only YYYY-MM-DD text; timestamps UTC ISO 8601; normalize numeric cells. Versioned schema initialization must be idempotent and never overwrite populated sheets. Use explicit migrations.
## Tasks
| Field | Type / default |
|---|---|
| task_id | UUID primary key |
| title | required nonblank string, max 200 |
| description | nullable string |
| domain | WORK/PERSONAL/UNASSIGNED, default UNASSIGNED |
| project_id | nullable Projects FK |
| priority | P0/P1/P2/P3/UNASSIGNED, default UNASSIGNED |
| status | INBOX/ACTIVE/IN_PROGRESS/WAITING/DEFERRED/COMPLETED/CANCELLED, default INBOX |
| estimated_minutes | nullable positive integer |
| suggested_due_date | nullable date |
| hard_deadline | nullable date |
| planned_date | nullable date |
| review_date | nullable date |
| next_action | nullable string |
| waiting_on | nullable string |
| source_url | nullable safe HTTP(S) URL |
| recurrence_id | nullable Recurrence FK |
| reschedule_count | nonnegative integer, default 0 |
| created_at | timestamp |
| updated_at | timestamp |
| completed_at | nullable timestamp |
| version | positive integer, default 1 |
Completion sets `completed_at`. Reopening clears it and preserves prior history. Creation sets version 1. Each accepted change advances the version by one. A retry of the same operation retains the original version and result. The review date is mandatory on entry into Waiting or Deferred and remains required while in either status. An optional review date can be retained or cleared after leaving those statuses.
## Supporting tabs
- Projects: project_id, name, domain, description, status (ACTIVE or ARCHIVED), created_at, updated_at, version. Archiving preserves existing task references. Only active projects can be newly assigned.
- TaskHistory: event_id, operation_id, task_id, action, old_values, new_values, actor, timestamp. Both event_id and operation_id use the mutation UUID. Snapshots are JSON. A create has a JSON null before state.
- DailyPlans: plan_id, plan_date, capacity_minutes, status, approved_at.
- PlanItems: plan_item_id, plan_id, task_id, allocated_minutes, execution_order.
- Recurrence: recurrence_id, template_task_id, frequency, interval, next_occurrence.
- Settings: setting_key, setting_value, updated_at. The schema_version value is written as text after worksheet headers are durable.
- PendingChanges: change_id, task_id, operation, payload, expected_version, status, created_at; proposed additions schema_version, approved_at, processed_at, result/error for reliable processing.
M1 creates Tasks, Projects, TaskHistory, Settings, and OperationJournal. The other tabs describe future milestones. M0's task and pending-change headers are incompatible with M1. Use a new development workbook and retain the sandbox.

## OperationJournal

| Columns | Meaning |
|---|---|
| operation_id | Unique client UUID across entity types. Used as the retry and task audit key. |
| entity_type, entity_id, operation_type | TASK or PROJECT, stable entity UUID, and service action |
| expected_version | Blank on create. Required on existing-record mutations. |
| request, before_state, after_state | Canonical normalized request and JSON snapshots. A create has a JSON null before state. |
| status | PREPARED, COMMITTED, or QUARANTINED |
| actor, created_at, updated_at | Verified deployment owner and UTC ISO timestamps |
| error_details | Blank unless quarantine records an integrity conflict |

Committed journal rows provide project audit evidence. Task audit events also go to TaskHistory. Retain the journal and history because previous operation IDs support retry deduplication. Date-only values and identifiers are written as text. M1 bounds numeric input to 15 significant integer digits for Sheets storage.
