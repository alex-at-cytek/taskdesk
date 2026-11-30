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

## M1 traceability

| Step | Implementation and evidence |
|---|---|
| M1.1 Database foundation | Five managed worksheets, repeatable initialization, partial initialization recovery, and incompatible-schema rejection. Covered by the schema tests in `tests/milestone1.test.cjs`. |
| M1.2 Core services | AT-001, AT-004, AT-011, AT-012, AT-013, AT-014, AT-017. Tests cover the transition matrix, date rules, validated field edits, project archive, search, and domain filtering. |
| M1.3 Concurrency, audit, recovery | AT-011, AT-018, AT-019. Tests cover lock contention, competing versions, retry deduplication, injected failures around each write, and conflict quarantine. Simulated contenders run through a lock mock. |
| M1.4 Desktop browser | AT-001, AT-004, AT-013, AT-014, AT-017 covered locally through browser smoke testing with an in-memory Apps Script bridge and through service tests. The live checklist covers the deployed browser-to-Apps-Script path. |
| M1.5 Automated tests and security | Run `node --test`. Checks cover owner gating, invalid inputs and formula-prefix rejection, stable identities, data integrity, and recovery. See the [security and deployment checklist](M1_DEPLOYMENT.md). |
| M1.6 Live deployment and manual acceptance | AT-002, AT-003, AT-015, plus live smoke tests. **Not run.** Requires a separate approved development workbook and owner-only deployment. |

Unfinished reviews remain Waiting or Deferred after their dates pass. Desktop views allow manual reactivation. M2 covers automatic review behavior. M1 accepts an empty Today view and a date-derived Upcoming view.

## Production release gate

Resolve the [browser reload and operation-ID persistence issue](M1_DEPLOYMENT.md#known-issue-operation-ids-are-lost-on-browser-reload) before production release. M1.6 remains a separate, authorized development acceptance step using synthetic data.
