# ENG-002 · Development deployment runbook

**Status at review.** This tooling can be tested offline. The public repository is authorized for the tooling PR only. Credential enrollment, a change of deployment channel, the first deployment, rollback and live acceptance each need the appropriate owner's authorization. The engineering report records the repository controls observed during review. [ENG-002 engineering report](ENG_002_REPORT.md)

## Review without credentials

From `taskdesk-handoff/`, use Node 24.14.0 and an installed Chrome or Edge. Run `node deploy/check-tests.mjs`. It discovers the full test suite, requires the four named M1.7 browser scenarios and rejects failures, skips and TODOs. The deployment tests use synthetic IDs, in-memory state and mocked HTTP. To reproduce the CLI installation, run `npm ci --ignore-scripts --no-audit --no-fund` in `deploy/`, then `node node_modules/@google/clasp/build/src/index.js --version`. Expect 3.4.1. Review the lockfile and audit before authorizing its use with a credential.

## Choose one release channel

| Channel | Prerequisites and authorization |
| --- | --- |
| GitHub Actions | A **private** canonical repository, protected `main`, Actions enabled, GitHub-hosted Ubuntu runners and a private environment supporting required reviewers. A release operator dispatches an exact reviewed SHA. A separate designated PM approves the environment job. |
| Local fallback | A designated owner workstation with Git, Node, npm, Chrome/Edge and GitHub CLI with read access to the canonical repository and PR reviews. PM privately authorizes the exact reviewed merge SHA. The owner executes the local command after checking that authorization. This also supports the case where Google allows local owner OAuth and prohibits exporting a refresh token to CI. |

Keep only one channel provisioned. For local operation, remove or withhold the CI environment credentials and use one workstation. For CI, withdraw local release authority and store the offline recovery material in the owner's vault. Wait for all previous runs to finish before switching. The local lock covers this workstation. The Actions concurrency group covers this repository. Neither lock controls an Apps Script editor session, another machine or the other channel. The owner must pause editor changes and independent deployers during the release window.

## First-time owner configuration

1. Obtain written approval for the channel and credential setup. Confirm that the intended Google account owns the existing standalone development project **and** its versioned deployment. In Manage deployments, compare the project, deployment ID, private canonical URL, active version, **Only myself** and **Execute as me** with the owner's existing development record. Record that version, URL and timestamp privately. Review differences between the live draft, active version and reviewed source with the owner. Resolve unexpected files or editor-only changes before enabling source replacement. Verify the existing development workbook association in the owner's records. This procedure uses no workbook identifier.
2. In the OAuth client's Google Cloud project enable **Google Apps Script API**. Configure the OAuth consent audience and an approved **Desktop app** OAuth client. Have the Workspace administrator approve the client and requested scopes if restricted. Enable the Apps Script API in the owner's Apps Script user settings. This user-level switch permits approved apps to manage this user's script projects. Keep the existing script's Cloud association and Script Properties. [Google setup](https://developers.google.com/apps-script/api/how-tos/enable)
3. Work on the owner workstation in a new, private directory **outside the checkout**, accessible only to the owner (POSIX mode 0700, Windows owner-only ACL). Download the desktop client's JSON there. Set `umask 077` on POSIX. In that directory create a private `.clasp.json` with only `scriptId` set to the existing development script ID. Create a **local consent-only** `appsscript.json` with the following content. This file is used only by `login`.

   ```json
   {
     "oauthScopes": [
       "https://www.googleapis.com/auth/script.projects",
       "https://www.googleapis.com/auth/script.deployments"
     ]
   }
   ```

4. With the locked dependencies installed, run the following **from that private directory** using the absolute CLI path. Replace the example paths locally. Disable shell tracing and command recording that captures credential contents. Verify both scopes before granting consent. Select the existing deployment owner and complete Google sign-in locally. The script-management grant covers the owner's accessible script projects. The target restriction is enforced by this application and its configuration.

   ```sh
   node /absolute/path/to/taskdesk-handoff/deploy/node_modules/@google/clasp/build/src/index.js --auth ./owner-rc.json login --creds ./desktop-client.json --use-project-scopes
   ```

   Verify privately that `tokens.default` contains a client ID, client secret and refresh token. Some sessions recognize an existing grant without returning a fresh refresh token. Revoke the dedicated grant and repeat if needed. Google's consent screen or an administrator may deny access. Pause setup if requested or returned scopes differ. Keep the application's existing spreadsheet/email scopes in its own source manifest. [Pinned clasp login](https://github.com/google/clasp/blob/v3.4.1/src/commands/login.ts) · [Google OAuth lifecycle](https://developers.google.com/identity/protocols/oauth2)

5. **CI channel.** First verify billing entitlement, Actions/organization policy and runner allowance. On `main`, require reviewed PRs, dismiss stale approvals and restrict direct pushes, force-pushes and bypass. Audit who can change workflows, rules and environment settings. Create the literal environment `taskdesk-development`. Under deployment branches select **only branch main**, allow zero tags, set the designated PM as required reviewer, prevent self-review and disable administrator bypass. Verify the approval and branch rules in Settings before adding secrets. A typed SHA and a YAML condition alone cannot enforce credential isolation from another branch. Keep deployment secrets out of repository/organization secrets. Keep forks and pull-request jobs credential-free. If the settings cannot be enforced, choose the local channel. [GitHub environment controls](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
6. In that environment only, set variables `DEV_SCRIPT_ID` and `DEV_DEPLOYMENT_ID` from the owner's existing record. Install three individual environment secrets. For example, run these commands in the private directory on an authorized POSIX workstation with `jq` and authenticated GitHub CLI. Values pass over stdin. The environment and repository names are fixed.

   ```sh
   jq -erj '.tokens.default.client_id' owner-rc.json | gh secret set DEV_CLIENT_ID --env taskdesk-development --repo alex-at-cytek/taskdesk
   jq -erj '.tokens.default.client_secret' owner-rc.json | gh secret set DEV_CLIENT_SECRET --env taskdesk-development --repo alex-at-cytek/taskdesk
   jq -erj '.tokens.default.refresh_token' owner-rc.json | gh secret set DEV_REFRESH_TOKEN --env taskdesk-development --repo alex-at-cytek/taskdesk
   ```

7. **Local channel.** Keep the GitHub environment unprovisioned. Create `~/.config/taskdesk-development/` in the designated owner's private profile and restrict directory/file ACLs. Create a private `target.json` in the enrollment directory with string fields `scriptId` and `deploymentId` from step 1. The following POSIX example produces the five fields used by the runner. On Windows, the same JSON belongs under the current user's profile at `.config\taskdesk-development\development-owner.json`. Store the JSON with owner-only access and use encrypted device storage.

   ```sh
   umask 077
   mkdir -p ~/.config/taskdesk-development
   jq -s '.[0] + (.[1].tokens.default | {client_id, client_secret, refresh_token})' target.json owner-rc.json > ~/.config/taskdesk-development/development-owner.json
   ```

8. Keep a private custody record (owner, client identity, permitted scopes, environment, issue/review dates). Remove working copies of client/token files after transfer to the approved store. Never paste credentials into chat, PRs, tickets, logs or command arguments. Keep session cookies and browser profiles off CI.

## Deploy a reviewed main revision

1. PM checks the reviewed PR, exact full merge SHA, changes since the active version, suite results, known issues and the development-only target. A merged PR must have a collaborator/owner/member approval on its final head from someone other than its author. Dismissed or superseded approvals fail the check. An outstanding changes-requested review blocks release. A direct commit to main fails. Keep a private record of the authorization, current active version and deployment ID.
2. For Actions, select **Deploy TaskDesk development → Run workflow**, branch **main**, and enter its exact 40-character SHA. A merge starts no run. The protected private-repo gate and all tests must pass before the environment job. The PM reviews that run and SHA before releasing the environment. The job rechecks merged PR evidence and the current main tip after approval. A superseded or rerun dispatch requires a new authorization.
3. For local operation, start from a fresh clean checkout of the approved main SHA. Install the locked dependencies as above. Use `gh auth status` locally to confirm read access. In `taskdesk-handoff/`, run `node deploy/development.mjs authorize-development FULL_APPROVED_MAIN_SHA` once. The runner acquires its local lock, checks review evidence, runs the complete suite and rechecks the canonical main tip before opening the private credential file.
4. The runner stages the six tracked source files from the approved commit into an isolated `src/`. It compares the local manifest and existing deployment policy, checks for unpublished draft drift, captures the previous immutable version and pushes through pinned clasp. It verifies source readback, creates a version named with the SHA and compares its immutable contents before updating the fixed deployment via the REST update method. It checks the version, ID, URL and owner-only settings again. Only source and deployment-management APIs are used.
5. Save the private Actions job summary or local `releases.jsonl` checkpoints. Each records UTC time, SHA, deployment ID, previous version, candidate version, stage and result. Unknown fields are null until observed. If a job fails before the deploy process starts, the Actions run records its SHA and failure/skip. An interrupted process can leave an in-progress checkpoint. Preserve private rollback evidence beyond Actions retention. Start live acceptance only after owner authorization. [M1.7 manual regression](M1_7_REPORT.md#11-manual-regression)

## Failure recovery and rollback

| Last observed stage | Owner action |
| --- | --- |
| Approval, tests, credential or target check | Check SHA/PR, browser skips, environment restrictions, exact OAuth scopes, client grant and owner identity. Resolve target drift by reviewing private evidence. Auth policy changes require owner/admin action. |
| Push or version creation | Inspect current draft, version history, SHA descriptions and the deployment's active version before retrying. The draft may have changed or a candidate version may already exist. Preserve that evidence. An unchanged active version continues serving the old code. |
| Update or verification | Treat a timeout as an unknown outcome. Inspect Manage deployments and the saved URL/version before another write. If the intended version is active and correct, record reconciliation. If authorization or acceptance fails, stop further writes and seek rollback approval. |
| Interrupted local runner | Check for a surviving process and active editor/CI work. Review the private checkpoints and remote state. Only the owner clears an abandoned `deployment.lock` after confirming exclusive access. Remove any abandoned task-specific temporary directory containing the transient credential after verifying its path. |

For rollback, obtain explicit approval naming the deployment ID and the previously recorded known-good version. Open the existing project in **Deploy → Manage deployments**. Select the same web app, verify its ID and owner-only policy, choose **Edit**, select the recorded existing version, and save. Read back its version, ID and unchanged URL and record timestamp, operator, expected SHA/version, outcome and authorized smoke-test result privately. A version change affects served code. It does not reverse committed data or restore the editor draft. Reconcile draft differences before the next release. Preserve the last known-good immutable version. [Google deployment update semantics](https://developers.google.com/apps-script/concepts/deployments)

## Rotation and revocation

Pause dispatch and local use. Revoke the dedicated OAuth app grant through the owner's Google Account third-party access controls, or block the client through Workspace API Controls. Removing a GitHub secret or deleting the local file alone leaves the Google grant active. Remove obsolete environment secrets and local copies. For compromise, revoke immediately, terminate in-flight work and inspect versions, source and deployments before reenrollment. Rotate the desktop client if its credentials were compromised. Repeat scoped enrollment, check the effective owner and replace the three values together while release authority is suspended. Reenable only the approved channel after owner verification. [Google OAuth revocation](https://developers.google.com/identity/protocols/oauth2/web-server#tokenrevoke) · [Workspace API controls](https://support.google.com/a/answer/7281227)
