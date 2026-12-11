# Code0 experience

This log records observed Code0 interactions during the FeedbackFlow assessment.

## 2026-12-10 · F02 workspace foundation

- **Interaction.** The user selected **Run** on F02, “Start documentation and scaffold the workspace,” and asked to run that task on main.
- **Code0 activity.** Code0 marked F02 in progress and returned the approved work status and plan path. The plan defined the scope as the documentation logs, npm workspace, client, server, environment examples, and browser-to-database health check.
- **Changes.** Created the client and server scaffolds and started the documentation logs. The health page uses the Vite proxy to call the Express endpoint, which pings MongoDB.
- **Verification.** The initial install command failed before npm launched. After setup resumed with MongoDB Atlas, the shared lockfile was present and Chrome showed the connected status. A direct request through Vite to `/api/v1/health` returned HTTP 200 and reported the database connected. See the [testing evidence](testing.md) for the checks and results.

## B01 authentication and role guards

- **Interaction.** The user supplied Code0's B01 handoff, including its security review findings and the install blocker.
- **Changes reported by Code0.** Added authentication, cookie sessions, database-backed role checks, demo administrator provisioning, and integration tests. After review, tightened runtime-mode validation and required an explicit demo database URI for provisioning.
- **Independent verification.** Confirmed both configuration changes and the suite in the checkout. Resumed the install, refreshed the lockfile, and fixed a seed-script variable shadowing issue and lint errors found during verification. All nine authentication integration tests passed, and the seed command rejected a missing demo URI before connecting. [B01 testing evidence](testing.md#b01-authentication-and-role-guards)

## A01 admin management and status transitions

- **Interaction.** The user ran the Administration, scoring and roadmap phase through the task panel. The security reviewer examined the new admin endpoint and flagged stale writes when an item returned to the same status.
- **Applied change.** Added a management revision to the admin response and MongoDB update condition, with compatibility for older records. Kept the customer response contract intact.
- **Verification.** The suite passed all 29 tests, including concurrent transitions and a stale form after a lifecycle round trip. [A01 testing evidence](testing.md#a01-admin-management-and-lifecycle)

## A02 scoring and prioritization

- **Interaction.** During the same phase, the security reviewer checked the scoring write and found that one administrator could overwrite another's assessment. The review also found a vote-count query could fail after the assessment had already saved.
- **Applied change.** Added an atomic check against the previous assessment inputs and returned the saved values directly. The ranking recalculates from stored votes.
- **Verification.** The suite passed all 32 tests, including score bounds, zero votes, ordering after adding and removing a vote, and stale assessments. [A02 testing evidence](testing.md#a02-feature-prioritization)

## Q01 end-to-end verification

- **Interaction.** The user ran the Verification and submission evidence phase. Code0 recorded the passing automated checks and the initial browser preview launch blocker. The user later asked to reconcile Q01 with the completed evidence.
- **Verification.** Compared the browser harness assertions with the testing log and reran `npm test`. All 36 tests passed. The recorded isolated Chrome session covered the three assessment workflows, reload persistence, keyboard access, and layouts at 320 px and 390 px. Code0 marked Q01 complete. [Q01 testing evidence](testing.md#q01-p0-verification)
