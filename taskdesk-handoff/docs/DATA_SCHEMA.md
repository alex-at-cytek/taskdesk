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
Execution score derived, not persisted. Completion sets completed_at; reopening clears it, preserves history. Version increments on mutation. Waiting/deferred review date required when transitioning to those states (proposed default; confirm in M1).
## Other tabs
- Projects: project_id, name, domain, description, status, created_at.
- TaskHistory: event_id, task_id, action, old_values, new_values, actor, timestamp; append-only JSON snapshots; add operation_id for recovery.
- DailyPlans: plan_id, plan_date, capacity_minutes, status, approved_at.
- PlanItems: plan_item_id, plan_id, task_id, allocated_minutes, execution_order.
- Recurrence: recurrence_id, template_task_id, frequency, interval, next_occurrence.
- Settings: setting_key, setting_value, updated_at.
- PendingChanges: change_id, task_id, operation, payload, expected_version, status, created_at; proposed additions schema_version, approved_at, processed_at, result/error for reliable processing.
M1 implements Tasks, Projects, TaskHistory, Settings; remaining tabs can be initialized empty with headers, no active automation. Define remaining enum/field constraints before corresponding milestone. M0 seven-column Tasks and four-column PendingChanges are incompatible with production schema; use a new dev workbook, no destructive migration of sandbox.
