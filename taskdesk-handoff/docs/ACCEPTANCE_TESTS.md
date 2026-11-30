# Acceptance tests
Use synthetic fixtures; record expected/actual, evidence and PASS/FAIL/NOT RUN. Local mocks do not prove live deployment.
| ID | Test / expected | Milestone |
|---|---|---|
| AT-001 | Title-only capture creates UUID, INBOX, version 1 | M1 |
| AT-002 | Refresh retains task | M1 live |
| AT-003 | Another authorized computer sees same DB | M1 live |
| AT-004 | Complete/reopen/cancel preserve history and ID | M1 |
| AT-005 | Missed suggested date needs replanning, not overdue | M2 |
| AT-006 | Missed hard deadline flagged | M2 |
| AT-007 | Deferred hidden until review except deadline risks | M2 |
| AT-008 | Over-capacity plan flagged; override explicit | M2 |
| AT-009 | Approved plan appears Today | M2 |
| AT-010 | Duplicate change ID applied once | M3 |
| AT-011 | Stale version rejected without mutation | M1/M3 |
| AT-012 | Invalid enum/date/title/formula input rejected safely | M1/M3 |
| AT-013 | Work/personal/all filters correct; unassigned in All | M1 |
| AT-014 | Core works without ChatGPT | M1 |
| AT-015 | Signed-out/unauthorized user denied | M1 live |
| AT-016 | Backup restores records and history | M4 |
| AT-017 | Search and project/source edit persist | M1 |
| AT-018 | Concurrent updates preserve consistency | M1 |
| AT-019 | Partial mutation/audit failure recoverable | M1/M3 |
| AT-020 | Waiting follow-up resurfaces; no normal execution ranking | M2 |
| AT-021 | Staged unapproved request not applied | M3 |
| AT-022 | 5,000 synthetic tasks; measure update/dashboard latency | M4 |
| AT-023 | Local timezone and DST boundary date handling | M2 |
| AT-024 | Recurrence does not duplicate occurrences | M4 |
M1 exit: automated unit tests plus authorized live smoke test, review source and security, no unresolved critical defects. Signed-out denial and actual second computer remain untested from M0.
