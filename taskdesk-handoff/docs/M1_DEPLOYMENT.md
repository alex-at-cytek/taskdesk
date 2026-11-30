# M1 development deployment and acceptance

These steps require explicit approval. Use synthetic data only. Keep the original M0 workbook and Apps Script project intact.

## Deploy to the owner's development account

1. Run `node --test` in `taskdesk-handoff`. Review the source and manifest in `src/` and confirm the project is still limited to M1.
2. From the intended owner account, create a new blank Google Sheet for TaskDesk M1 development. Keep sharing restricted to the owner. In **File → Settings**, set the workbook time zone to **America/Los_Angeles**. Record the ID from the workbook URL for Script Properties.
3. Create a new standalone Apps Script project in the same account. In its editor, add script files named **Schema**, **Domain**, **Operations**, and **Web**, and an HTML file named **Index**. Copy `src/Schema.gs`, `src/Domain.gs`, `src/Operations.gs`, `src/Web.gs`, and `src/Index.html` into the matching editor files. Remove any generated sample function from the new project.
4. In **Project Settings**, enable **Show “appsscript.json” manifest file in editor**. Replace the new project's manifest with `src/appsscript.json`. Confirm the V8 runtime, **America/Los_Angeles**, deployment access **MYSELF**, and execution identity **USER_DEPLOYING**.
5. In **Project Settings → Script Properties**, add `TASKDESK_SPREADSHEET_ID` with the new development workbook ID. Keep the source repository free of workbook IDs and credentials.
6. In the Apps Script editor, select `initializeTaskDesk` and run it as the project owner. Review Google's authorization prompt for the owner email and Google Sheets access. In the workbook, verify **Tasks**, **Projects**, **TaskHistory**, **Settings**, and **OperationJournal** have their expected headers and Settings has schema version `1`. Run initialization a second time and verify it does not add rows or duplicate the version. A default blank tab from Google Sheets can remain in the workbook.
7. In **Deploy → New deployment**, choose **Web app**. Confirm **Execute as: Me** and **Who has access: Only myself**. Stop if the policy is unavailable. Deploy and use the resulting `/exec` URL for the checklist. For later source changes, edit the deployment and select a new version.
8. Open the URL while signed in as the owner. Confirm the app opens to Inbox and use Settings to verify the schema version and workbook time zone. If the owner sees FORBIDDEN, stop and record the account/deployment behavior for review. The runtime fails closed when Apps Script does not reveal the active user identity.

## Live acceptance checklist

Record expected result, actual result, evidence, and PASS/FAIL/NOT RUN. The product manager reports an initial smoke pass. Record each result for the version under test. The M1.7 live regression is pending.

- **AT-001, AT-002.** Capture a synthetic task with only a title. Verify Inbox, UUID and version 1. Refresh and verify the same record remains. Check that a numeric-looking title such as `007` and a date-only field retain their exact text in Sheets and after reload.
- **AT-003.** On a second physical computer, sign in as the same deployment owner. Open the same URL and verify the same record. Use the first computer to change the task and verify the other computer can refresh and see it.
- **AT-004.** Complete, reopen, cancel, and reopen a synthetic task. Check the ID stays stable, versions advance, completion timestamps are set and cleared, and the matching history remains. Move a task to Waiting and Deferred with valid review dates and reactivate manually.
- **AT-011, AT-018.** Open the same task editor in two authorized tabs. Save one and attempt to save the second editor's stale version. Verify the stale request is rejected without a new journal entry, task version, or history event. Close the stale editor and use the app's Refresh button to confirm the successful update stayed intact.
- **AT-012.** Submit a formula-like synthetic title such as `=1+1` and confirm rejection without a new task, audit row, or journal entry.
- **AT-013, AT-014, AT-017.** Exercise capture and editing in the browser without ChatGPT. Assign Work and Personal tasks, verify All includes unassigned tasks, and search by text and project. Edit a project and a task's source URL, refresh, and verify persistence. Archive a project and confirm existing references still display while new assignments are unavailable. Confirm Today shows its empty state until daily planning is implemented.
- **AT-015.** Open the `/exec` URL in a signed-out window and with a different Google account. Verify both are denied and no workspace data renders.
- **Security and audit review.** Confirm the workbook remains private, task and journal data use only synthetic values, and all successful task mutations have a committed journal row and one matching TaskHistory entry per operation ID. Do not manufacture live failures by editing authoritative rows. Use the automated fault-injection tests for AT-019.

## Operating the development workbook

Use the application for writes. When **Retry last action** is available, it resubmits the same request with the original operation ID. Use the app’s **Refresh** button to recover an interrupted write while keeping any pending request in the open page. Close the editor to reach Refresh if a dialog is open.

A valid workspace refresh attempts to complete a prepared operation. The project owner can also run `recoverTaskDesk` in the Apps Script editor. If the workspace reports quarantine, inspect the journal's entity ID, recorded before and after states, and error details. Preserve the workbook for review and keep edits to the affected entity paused. This release has no automatic quarantine release. See [the write and recovery protocol](TECH_SPEC.md#write-and-recovery-protocol) for the limits of Sheets and Apps Script locks.

## Known issue: operation IDs are lost on browser reload

**BUG-001 · Open · Production release blocker.** The browser keeps an unconfirmed mutation and its operation ID in memory. Reloading or closing the page discards both. If the original create already committed or is recovered from the journal, submitting it again from the new page uses a new ID and can create a duplicate task or project.

During authorized M1 development testing, inspect the refreshed record list and `OperationJournal` after a reload or close before repeating any unconfirmed mutation. Confirm its outcome before taking another action.

Before production release, make unconfirmed mutations recoverable across a browser reload and verify that a retry reuses the original operation ID. Acceptance must cover a lost response both before and after commit, followed by reload and retry. Verify one entity, one committed journal operation, and one task audit event where applicable. Review how any persisted request data is protected and cleared.

## Redeploying M1.7 to the existing development deployment

After product management approves the reviewed revision for redeployment, follow the [M1.7 redeployment and rollback steps](M1_7_REPORT.md#12-google-apps-script-redeployment) and the [manual regression](M1_7_REPORT.md#11-manual-regression). Use the existing development project, workbook, and deployment. This revision needs no initialization or migration.

## Automated releases to the existing development web app

For ENG-002, use the [owner configuration, deployment and rollback runbook](ENG_002_RUNBOOK.md). The existing-project procedure starts from a reviewed main SHA and requires separate PM release authorization. The initial provisioning steps above apply to a new M1 installation.
