# TaskDesk M1.7 engineering report

## 1. Executive summary

**Ready for product management review. Production release remains blocked by BUG-001.** The baseline browser reproduced a search defect and several ways a successful or blocked action could look like a failed transition. Correctly submitted Waiting, Deferred and In progress requests committed in the mock. Selecting P1 and Work also produced the intended request values on the baseline. M1.7 changes the browser interaction and adds server diagnostics. All 33 automated tests passed locally, and the four browser scenarios also passed in Edge.

The investigation used main at `b8546ca`, the M1 requirements, the approved transition matrix, and synthetic fixtures. Product management supplied the live evidence. This iteration used no live database access, deployment, schema migration or new dependency.

## 2. Root cause by issue

| Issue | Baseline browser and service evidence | Finding |
|---|---|---|
| BUG-003 · Waiting | The editor displayed a review date in task details and a second date when Waiting was selected. Filling the details date left the transition field invalid. Clicking Move sent no request. Filling the transition date and clicking Move produced WAITING, a review date and an audit event. | Confirmed ambiguous date entry. The missing live event establishes no successful Waiting commit in the inspected history. The exact live interaction is unknown. |
| BUG-004 · Deferred | Product management observed ACTIVE → DEFERRED with review date 2026-12-04. The same transition committed locally. The old browser refreshed Backlog, which excludes Deferred, and displayed only “Task moved.” Waiting & deferred contained the saved task. | Confirmed visibility and feedback problem. The reported live operation committed. |
| BUG-005 · Search | In Inbox, a search for the exact title of a Waiting task produced zero rows. Opening Waiting with the same query found it. The browser intersected text and domain matches with the current view predicate. The service supports search across statuses when no status filter is requested. | Confirmed browser search scope defect against the PRD’s global search requirement. Domain filtering is intentional. |
| BUG-006 · Task priority | Selecting P1 in the visible task editor and saving sent `changes.priority = P1`. The service validates that enum and stores it. The reported live update contained UNASSIGNED. | Value substitution unconfirmed. An unchanged or uncommitted selection is possible. There is no event trace establishing how the live request acquired its value. |
| BUG-007 · Project domain | Creating a project with Work selected sent `domain = WORK`. The project and task editors have separate field containers. The handler reads the visible container. UNASSIGNED is the valid default for a new project. | Value substitution unconfirmed. The reported live create already contained UNASSIGNED. A default left selected is one possible explanation. |
| BUG-008 · Start | Selecting In progress and clicking Save changes called `updateTask`, showed “Changes saved.” and added an UPDATE audit event with the old status. Clicking Move task instead called `transitionTask` and recorded IN_PROGRESS. | Confirmed misleading success path. The trace explains how the symptom can occur. The missing live transition alone cannot identify which button was pressed. |

## 3. Confirmed defects and unconfirmed observations

The baseline Chrome scenario used the shipped HTML, actual form submissions, an in-memory Apps Script bridge and the repository services. The synthetic task audit sequence was INBOX, INBOX, WAITING, ACTIVE, DEFERRED, DEFERRED, IN_PROGRESS. The repeated Deferred snapshot followed a metadata save. The invalid Waiting attempt produced no write. The P1 update and Work create both reached the correct endpoint with the selected value.

Product management’s independent live inspection found 13 committed operations (11 task, two project), 11 task audit records, stable identifiers, sequential versions and correct completion/reopening timestamps. The task ended CANCELLED at v11 and the project ARCHIVED at v2. No incomplete or quarantined operations were reported. This supports integrity for the operations that committed. It cannot identify a selection or click that never reached the server.

## 4. Implemented fixes

- Task details and status changes occupy separate editor modes. The status form starts with an explicit choice and displays one transition date. The move button names the destination. Changing modes with unsaved details prompts the user to save or restore the fields.
- A confirmed move displays the status returned by the server and the review date for Waiting or Deferred. When the previous view excludes the saved status, the editor returns to a view that includes the task. In a task search, the query and domain stay active.
- Task search spans statuses, includes project-name matches, and retains the selected domain. Results identify their scope. Clearing search restores the original view, and navigation clears the query. Projects retains project search.
- Task saves report the returned priority. Project creates and saves report the returned domain. The existing serialization passed both baseline checks.
- Unexpected backend exceptions produce an execution-log entry with the operation and a fixed authorization/permission, quota/rate-limit, or generic category. The client still receives the sanitized SERVICE_ERROR. Expected validation, access, concurrency and integrity errors retain their existing handling.

## 5. Files changed

Paths are relative to `taskdesk-handoff/`.

| File | Change |
|---|---|
| `src/Index.html` | Search scope, editor modes, validation feedback, confirmations and post-move navigation |
| `src/Web.gs` | Private diagnostic classification and operation context at the owner boundary |
| `tests/apps-script-mock.cjs` | Captures diagnostic arguments for assertions |
| `tests/browser-mock.cjs` (new) | Local headless browser fixture and synthetic RPC bridge |
| `tests/m17-browser.test.cjs` (new) | Four browser integration scenarios |
| `tests/m17-diagnostics.test.cjs` (new) | Four diagnostic and recovery tests |
| `README.md` | Test prerequisites and acceptance status |
| `docs/ACCEPTANCE_TESTS.md` | Acceptance additions and live evidence status |
| `docs/TECH_SPEC.md` | Search, status editing and diagnostic behavior |
| `docs/M1_DEPLOYMENT.md` | Existing-deployment procedure and explicit BUG-001 gate |
| `docs/M1_7_REPORT.md` (new) | Investigation, results, release decision and procedures |

## 6. Existing automated tests

Windows, Node.js 24.14.0. From `taskdesk-handoff/`, `node --test` passed **25/25** on main before editing. The same 25 passed in the final full run. Coverage includes the transition matrix, real calendar dates, version conflicts, owner gating, sheet initialization, audit history, retries at write boundaries and quarantine.

## 7. New regression results

The full `node --test` run passed **33/33**, with zero failed, cancelled or skipped. Eight tests are new. Four exercise browser behavior. Four cover diagnostic redaction and expected errors. Injected exceptions included synthetic private text, a mock credential marker and a serialized request. Assertions verified exact log arguments, the generic client message, release of the lock and successful same-ID recovery. Expected validation and forbidden requests produced no diagnostic entry or journal operation.

## 8. Browser integration results

Chrome 158.0.8127.38 passed **4/4** in the full run. Edge 158.0.4370.45 passed **4/4** on a separate run of `node --test tests/m17-browser.test.cjs` with `TASKDESK_BROWSER` set to the Edge executable. Both used a fresh temporary browser profile and the actual HTML. The loopback test bridge used the existing in-memory mock for Sheets, locks and identity. The four Edge results repeat the same scenarios.

| Scenario | Verified outcome |
|---|---|
| Priority and domain | P1 and WORK appeared in RPC requests, saved records and reopened editors. Unsaved details blocked entry into status mode. |
| Lifecycle and dates | Invalid or empty dates blocked the action. Waiting → Active → Deferred → In progress produced four transitions, sequential versions 1–5 including capture, five unique committed journal rows and five matching task audit events. Each move confirmed and displayed the saved status. |
| Search and filters | Today search found completed, Inbox and unassigned fixtures across statuses. A project-name match found a completed Work task. Work and Personal narrowed results. Clear, navigation, project search and empty states passed. |
| Uncertain response and failed read | The bridge lost the first successful transition reply. Same-page retry sent an identical request. The next workspace read failed, the UI retained the commit confirmation, and Refresh recovered the row. One transition and one corresponding audit event persisted. |

## 9. Security and data integrity

All mutations continue through the owner-gated service entry points and the existing locked version, journal, validation, recovery and audit checks. A status change remains one version-checked operation with one UUID. No identifiers, record contents, request bodies, raw exception messages, stack traces or credentials are included in the new log entry. The category is a troubleshooting hint inferred from exception text. Unknown or localized errors can fall into the generic category. The owner can correlate category, operation and execution time in Apps Script. [Google Apps Script logging](https://developers.google.com/apps-script/guides/logging)

Schema version 1, the manifest, OAuth scopes and the data-writing code are unchanged. Existing development records require no migration. The mock recovery and authorization tests passed. Actual Google OAuth behavior and deployed HTML Service transport still require authorized live verification.

## 10. Remaining defects and limitations

- **BUG-001 remains open and blocks production.** Reloading or closing a page loses the pending operation ID. A successful create with a lost reply can be duplicated after reload. The same-page retry test covers a narrower case. Resolving persistence requires separate approval and lost-reply tests across reload before and after commit.
- BUG-006 and BUG-007 remain unconfirmed on the live browser. If repeated, record the browser/version, visible selected value immediately before submit, selected action, resulting enum and operation ID privately. Keep payload contents and credentials out of the report.
- Safari, signed-out and different-account denial, second-computer readback, live Apps Script diagnostics, and M1.7 deployment acceptance were not exercised. Chrome and Edge both use Chromium. The local bridge exercises browser controls and native validation with deterministic RPC delivery. It does not reproduce Google’s iframe, network timing or identity policy.
- Automatic resurfacing, ranking and daily planning remain later-milestone work.

## 11. Manual regression

For the owner after approval of the development redeployment. Use new, uniquely named synthetic records. Record the deployed version, browser, expected and actual result, and pass/fail for each step. Keep identifiers in private acceptance evidence.

1. Open the owner-only development URL. Choose All domains and Inbox. In Projects create a uniquely named project with Work selected. Verify the saved Work confirmation and reopen the project to check the domain.
2. Capture a title-only task. Verify Inbox and Unassigned. Edit its priority to P1, domain to Work, and project to the synthetic project. Try Change status before saving. Verify the editor retains the changes and prompts to save. Save, refresh and reopen. Verify P1, Work and the project.
3. Choose Change status → Waiting. Leave the review date empty and click Move to Waiting. Verify the dialog stays open and the version is unchanged. Enter 2026-12-03 and submit. Verify Waiting, the date, and the task row in Waiting & deferred after Refresh.
4. Open the task, choose Change status → Active and submit. On this unscheduled fixture verify Backlog. Move it to Deferred with 2026-12-04. Verify the confirmation, the row and date in Waiting & deferred, and persistence after Refresh.
5. Move it to In progress. Check the destination button, confirmation and refreshed Backlog row. In the editor, Current status should say In progress. With no metadata edits, this sequence from capture should end at v6 (capture, one detail save and four transitions).
6. From Today, search by a mixed-case fragment of the title, then by project name. Confirm the Work task appears. Choose Personal to exclude it and All domains to restore it. Search for a nonexistent title and inspect the empty state. Clear the query to restore Today. Enter the query again and select Inbox to clear it.
7. Complete the task, find it by searching from Inbox, reopen it via Change status, then cancel it. Verify the same ID in Completed & cancelled. Archive the project and verify the task still displays the project name. Repeat the existing two-tab stale-save check using a separate synthetic record.
8. During the authorized review, compare the synthetic task versions and audit operation IDs with the committed journal. Expect one matching history record per successful task action, no operation for an invalid or blocked action, and a project journal entry for each project write. Use the in-memory fault-injection test for lost responses. If an actual response is uncertain, retain the page and use Retry last action with the original ID.
9. Run the existing second-computer and signed-out/different-account checks. Record remaining checks individually as pending if the required account, device or browser is unavailable.

## 12. Google Apps Script redeployment

For a separately authorized owner after product management approves merge and development redeployment.

1. Identify the approved commit and existing owner-only **development** deployment. Record its current deployment version and URL privately so the previous code version can be restored.
2. Run `node --test` from `taskdesk-handoff/` at the approved revision with Chrome or Edge available. Verify all tests pass and the browser checks run.
3. Open the existing standalone development Apps Script project. Compare its current files with the reviewed base. Reconcile any live-only edits, including prior diagnostic changes, before replacing files. Copy approved `src/Index.html` into **Index** and `src/Web.gs` into **Web**. Save.
4. Verify the existing manifest still selects V8, America/Los_Angeles, MYSELF and USER_DEPLOYING. Confirm the intended development Script Property is present and the deployment is owner-only. Reuse the existing workbook and schema. This update needs no new workbook, initialization or data edits.
5. Choose **Deploy → Manage deployments**, select the existing development web app, click **Edit**, choose **New version**, add the reviewed revision to the description, and deploy. Retaining the deployment preserves its URL. [Google’s versioned deployment instructions](https://developers.google.com/apps-script/concepts/deployments)
6. Open the existing `/exec` URL in a fresh owner session. Verify Settings reports schema 1 and the expected time zone. Run the manual regression above. If the client reports SERVICE_ERROR, inspect the corresponding server execution for the operation and category and record only sanitized evidence.
7. If acceptance fails, pause further test writes and record the failing step. With rollback authorization, edit the same deployment to select the previously recorded version. Verify its version and smoke-test the owner URL. A code rollback does not reverse committed synthetic mutations.

## 13. Recommendation

Submit M1.7 for product management review. The automated evidence supports a separately authorized development redeployment for functional acceptance. Keep BUG-001 open as a production release blocker and retain the live dropdown discrepancies for targeted retest.
