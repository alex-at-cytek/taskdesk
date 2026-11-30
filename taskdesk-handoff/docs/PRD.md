# Product requirements | v0.1
## Objective
Reduce manual maintenance, overdue-task accumulation, neglected reviews and next-action ambiguity. Single user, desktop browser, work/personal domains, hybrid planning, capture via browser and ChatGPT. App remains useful without ChatGPT.
## Experience
Global quick capture (title only), search, domain filter All/Work/Personal (unassigned visible in All), keyboard shortcuts, inline editing, one-click complete. Today = approved commitments; Inbox = unprocessed; Upcoming = future planned dates or approaching deadlines; Waiting = blocked/delegated with follow-up; Backlog = unscheduled/deferred (deferred hidden from normal execution until review); Completed = searchable history; Projects and Settings. Views are derived, not statuses. Show deadline risks separately even if blocked/deferred. Never silently move hard deadlines.
## Requirements
M = must for MVP across milestones; S = should; C = could.
| ID | Requirement | Priority |
|---|---|---|
| FR-001 | Title-only capture | M |
| FR-002 | Browser capture | M |
| FR-003 | ChatGPT capture | M |
| FR-004 | Edit tasks | M |
| FR-005 | Complete/reopen | M |
| FR-006 | Cancel, retain history | M |
| FR-007 | Search | M |
| FR-008 | Bulk update | S |
| FR-009 | Projects/source URLs | M |
| FR-010 | Recurring tasks | S |
| FR-011 | P0–P3 priority | M |
| FR-012 | Separate suggested due and hard deadline | M |
| FR-013 | Planned execution date | M |
| FR-014 | Effort estimate | M |
| FR-015 | Execution ranking | M |
| FR-016 | Proposed daily plan | M |
| FR-017 | Explicit plan approval | M |
| FR-018 | Capacity constraints | M |
| FR-019 | Calendar availability | S |
| FR-020 | Separate domain capacity | S |
| FR-021 | Missed hard deadline alerts | M |
| FR-022 | Missed commitments return to replanning | M |
| FR-023 | Deferral | M |
| FR-024 | Resurface at review date | M |
| FR-025 | Waiting/blocked | M |
| FR-026 | Waiting follow-up | M |
| FR-027 | Rescheduling history | S |
| FR-028 | Neglected project review | S |
| FR-029 | Natural language capture | M |
| FR-030 | Classification/priority suggestions | M |
| FR-031 | Date/effort suggestions | M |
| FR-032 | ChatGPT read records | M |
| FR-033 | Persist approved changes | M |
| FR-034 | Daily briefing | M |
| FR-035 | Weekly summary | S |
| FR-036 | Selected email extraction | C |
## Semantics
P0 critical, P1 high, P2 medium, P3 low; importance independent of urgency. UNASSIGNED allowed at capture. Status INBOX, ACTIVE, IN_PROGRESS, WAITING, DEFERRED, COMPLETED, CANCELLED. Waiting/deferred can return ACTIVE; completed/cancelled retained. Suggested due date flexible; hard deadline genuine obligation; planned date execution commitment; review date resurface. Missing suggested date or planned date is not overdue. Capture -> triage -> approve classification -> plan/execute -> review. Daily plan 3–5 min; weekly review 15–20 min; no mandatory evening review. Unfinished tasks return to planning without automatically becoming overdue.
## Targets (not measured)
Capture <5 seconds; next action <10 seconds; daily planning <5 min; weekly review <20 min; inbox processed within two working days; admin <30 min/week; zero missed hard deadlines; approved effort within capacity. Evaluate after two weeks. Typical update <3s, dashboard <5s, design target 5,000 tasks. Chrome/Edge/Safari, owner-only auth, backup and audit, portable data.
## Exclusions
Collaboration, mobile-native, Kanban/Gantt, complex subtasks, attachments, automatic email monitoring, embedded AI chat, advanced analytics. No corporate data until authorized.
