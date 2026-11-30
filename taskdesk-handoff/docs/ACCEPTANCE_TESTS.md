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
| M1.6 Live deployment and manual acceptance | AT-002, AT-003, AT-015, plus live smoke tests. Product management reports the initial development smoke test passed. The M1.7 live retest, second-computer check and signed-out/different-user checks have no new evidence in this iteration. |

Unfinished reviews remain Waiting or Deferred after their dates pass. Desktop views allow manual reactivation. M2 covers automatic review behavior. M1 accepts an empty Today view and a date-derived Upcoming view.

## Production release gate

Resolve **BUG-001**, the [browser reload and operation-ID persistence issue](M1_DEPLOYMENT.md#known-issue-operation-ids-are-lost-on-browser-reload) before production release. M1.6 remains a separate, authorized development acceptance step using synthetic data.

## M1.7 acceptance additions

| Check | Procedure and acceptance evidence |
|---|---|
| AT-004a · BUG-003/004 | Select Change status. A missing or impossible review date blocks Waiting and Deferred. A valid date commits once, appears in the confirmation and task row, and survives Refresh. |
| AT-004b · BUG-008 | Select In progress and use Move to In progress. Verify the refreshed status, one version increment, and a matching operation ID in the journal and task history. |
| AT-013a · BUG-006/007 | Select P1 in task details and Work in the project editor. Check the outgoing update and create, the confirmation, and the reopened values. Unassigned remains valid when selected. |
| AT-017a · BUG-005 | Search from Today or Inbox for a task outside that view, including a completed task by project name. Check domain filtering, case-insensitive matching, the empty result, clearing the query, and navigation. |
| AT-019a · retry and refresh | In the local bridge, drop a committed response, retry in the same page, then fail the first refresh. Verify the same request and ID, one commit, and successful readback on Refresh. |
| ENG-001 | Inject synthetic authorization, quota and unexpected exceptions. Check the fixed log category, sanitized client error, lock release and recovery. Check expected validation and access errors separately. |

See the [M1.7 report](M1_7_REPORT.md) for recorded local results, manual steps and outstanding live checks.

## ENG-002 deployment and live acceptance

The release gate requires the complete suite with all four browser scenarios. The [ENG-002 report](ENG_002_REPORT.md#live-acceptance-automation-proposal) maps CI, owner-browser, reconciliation, second-device and access-denial evidence. Live M1.7 results remain pending.
