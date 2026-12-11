# Testing and verification

## 2026-12-10 · F02 workspace foundation

| Check | Observed result |
| --- | --- |
| `node --version` and `npm.cmd --version` | Node v24.16.0 and npm 11.13.0 are available. |
| `git status --short --untracked-files=all` | Git listed the workspace configuration, both applications, and both environment examples. |
| Earlier `npm.cmd install --no-audit --no-fund` attempts | The command runner reported `setup refresh had errors` twice before npm launched. |
| Current workspace lockfile and dependency inspection | The root `package-lock.json` exists and includes both `client` and `server`. `npm.cmd ls --workspaces --depth=0` listed the installed dependencies for both. |
| `npm.cmd run typecheck` | Passed for both workspaces. |
| `npm.cmd run build` | Both workspaces passed on rerun outside the sandbox after Vite hit a directory access error. |
| `npm.cmd run lint` | Initially failed on `react-refresh/only-export-components`. Moved the exported React component to `client/src/App.tsx` and left `main.tsx` as the entry point. Lint and type checks passed after the split. |
| Atlas development setup | Connected to `feedbackflow_dev` on the existing Free cluster `Cluster0`. Node’s SRV lookup returned `ECONNREFUSED`, while Windows resolved the cluster records. The standard Atlas URI with an explicit host list and TLS passed a direct MongoDB ping and is saved in the Git-ignored `server/.env`. |
| Client, API, and MongoDB smoke check | Passed. Chrome at `http://localhost:5173/` showed **API and database connected.** A separate request through Vite to `GET /api/v1/health` returned HTTP 200 and `{"success":true,"data":{"database":"connected"}}`. |

## Foundation smoke check

1. Install dependencies with `npm ci` from the repository root using Node.js 24.
2. In Atlas, use a dedicated development cluster. On a new project, a Free cluster is sufficient. Add your current IP to the project's IP access list and create a database user with `readWrite` on `feedbackflow_dev`. [Atlas Free cluster setup](https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/)
3. In **Connect → Drivers**, select **Node.js** and copy the SRV URI. Copy `server/.env.example` to `server/.env` and set `MONGODB_URI` to the completed URI. Put `/feedbackflow_dev` after the host and before the query string. Enter the database-user credentials and percent-encode reserved characters in the username or password. Keep the completed URI in the Git-ignored server file. [Atlas driver connection guide](https://www.mongodb.com/docs/atlas/driver-connection/)
4. If the API port changes, copy `client/.env.example` to `client/.env` and update `API_PROXY_TARGET` to match.
5. Run `npm run dev` from the repository root. Open the URL printed by Vite and confirm the feedback board loads.
6. Open `/api/v1/health` on the same origin. Confirm HTTP 200 with `{"success":true,"data":{"database":"connected"}}`.

Run `npm run lint`, `npm run typecheck`, and `npm run build` from the root for static and build verification. Add automated backend and frontend results here as their workflows land.

If Node’s SRV lookup fails but the Atlas hosts resolve, use Atlas’s standard `mongodb://` connection string with the explicit host list and TLS enabled in `server/.env`.

## B01 authentication and role guards

Code0 reported implementing registration, login, logout, expiring cookie sessions, database-backed role guards, and demo admin provisioning. According to the handoff, the security reviewer flagged two configuration gaps. The checkout contains strict `NODE_ENV` validation and requires an explicit `DEMO_ADMIN_MONGODB_URI` for the seed script.

The auth integration suite in `server/test/auth.test.ts` is configured to start a disposable MongoDB instance with synthetic accounts. The first run may download a MongoDB binary. The written cases cover runtime configuration, registration, duplicate email enforcement, login and logout, session expiry, body and origin checks, rate limiting, database-backed role enforcement, and demo admin provisioning.

| Check | Observed result |
| --- | --- |
| `npm.cmd install --no-audit --no-fund` | Code0 reported that the command runner returned `setup refresh had errors` before npm launched. |
| Workspace lockfile | `npm.cmd install --no-audit --no-fund` succeeded outside the sandbox. Verified the updated lockfile matches the server manifest. |
| `npm test` | All nine authentication integration tests passed using disposable MongoDB. |
| `npm run lint`, `npm run typecheck`, and `npm run build` | Passed after fixing unused fallback route parameters and a shadowed variable in the seed script. |
| Demo-admin CLI guard | Confirmed `npm run seed:admin -w server` reports the missing `DEMO_ADMIN_MONGODB_URI` and exits with code 1 before connecting. |

B01 is **Completed**.

### Run authentication locally

- Use `APP_ORIGIN=http://localhost:5173` for the default Vite URL. Set it to the exact frontend origin if the URL changes. For production, provide an HTTPS origin and a dedicated random `JWT_SECRET` of at least 32 characters.
- If `JWT_SECRET` is unset in development, the API generates a signing key at startup. The session lasts up to one hour and a server restart invalidates sessions issued with that key. Logout clears the browser cookie.
- To provision a demo admin, set `DEMO_ADMIN_MONGODB_URI` to the isolated development or demo database. Supply `DEMO_ADMIN_NAME`, `DEMO_ADMIN_EMAIL`, and `DEMO_ADMIN_PASSWORD`, then run `npm run seed:admin -w server`. A repeated run preserves an existing admin account. The script rejects an email assigned to a regular account.

## B02 feedback creation, lookup, and owner edits

- `POST /api/v1/feedback` requires a session and returns HTTP 201. Common fields are `title`, `description`, `type`, and `category`. Accepted types are `feature-request`, `bug-report`, and `general-feedback`. Accepted categories are `account`, `dashboard`, `integrations`, `reporting`, `usability`, and `other`.
- A feature request requires `featureDetails.problem` and `featureDetails.expectedBenefit`. A bug requires `bugDetails.stepsToReproduce`, `bugDetails.expectedBehavior`, and `bugDetails.actualBehavior`, with optional `bugDetails.environment`. General feedback uses only the common fields.
- `GET /api/v1/feedback/:id` reads a public detail. It includes the author's ID and display name. `PATCH /api/v1/feedback/:id` accepts partial content updates from the author while the status is `submitted`. Submission type and administrative fields are protected. A different user receives HTTP 403, and an edit after the status changes receives HTTP 409.

`npm test` passed all 18 integration tests across B01 and B02. The nine feedback tests cover storage and public lookup for all three types, input validation, authentication, owner checks, partial updates, and status locks. Lint, both type checks, and both production builds passed. B02 is **Completed**.

## U01 voting and comments

- `PUT /api/v1/feedback/:id/vote` and `DELETE /api/v1/feedback/:id/vote` return engagement data derived from stored votes and comments. Eight concurrent vote requests from the same account produced one vote for that account. Removing it twice left the other account’s vote intact.
- `GET` and `POST /api/v1/feedback/:id/comments` list and create flat comments. Authors can edit using `PATCH /api/v1/comments/:id`. Authors and administrators can delete using `DELETE /api/v1/comments/:id`. Integration tests verified pagination, input validation, owner permissions, administrator moderation, and count changes.

## U02 feedback board queries

- `GET /api/v1/feedback` accepts `q`, `type`, `category`, `status`, `priority`, `severity`, `mine`, `sort`, `page`, and `pageSize`. Search uses MongoDB’s title and description text index. `mine=true` requires a session. Sorts are `newest`, `oldest`, `updated`, and `popular`. The default page size is 20 and the maximum is 50.
- Integration tests passed for combined filters, empty results, popularity from actual votes, pagination with tied timestamps, author scoping, and malformed query parameters. The Vite proxy returned HTTP 200 for the board against the Atlas development database.

## U03 customer workspace

| Check | Observed result |
| --- | --- |
| Desktop Chrome at 1440 px | Passed guest browsing, protected-route redirect, registration validation, feature submission, detail, upvote and removal, comment creation/edit/deletion, and owner edit. |
| Mobile Chrome at 390 px | Passed bug and general feedback submission, My Submissions, search and type filters, pagination, sign-out, and sign-in returning to feedback. Verified that the board and detail fit the viewport. |
| `npm test` | Passed all 24 integration tests using disposable MongoDB. |
| `npm run lint` and `npm run typecheck` | Passed. |
| `npm run build` | Both workspaces built successfully. Rollup reported two non-blocking annotation warnings from Zod. |

The browser check used a temporary harness with synthetic records in a disposable MongoDB instance. The repository’s Playwright enhancement remains deferred.

## A01 admin management and lifecycle

Administrators use **Manage feedback** to find submissions and open their management form. The admin PATCH endpoint requires the status and management revision from the latest detail response. A stale write returns HTTP 409. Status transitions set or clear the completion timestamp as applicable.

`npm test` passed all 29 integration tests. The five admin cases cover role denial, allowed fields, bug-only severity, illegal transitions, completion and reopening, simultaneous writes, and stale forms after a lifecycle round trip. Lint and both builds passed. The client build used Vite's `--configLoader runner` option.

## A02 feature prioritization

The admin **Prioritization** page ranks features with both inputs assessed by score, using stored votes to compute demand. Scores display to two decimal places. The database sorts by the unrounded value and assigns a stable order to ties. An incomplete assessment displays **Not assessed**.

`npm test` passed all 32 integration tests. A02 cases compare the ranking against the score function, add and remove votes, check score bounds and role restrictions, verify public field privacy, and reject stale writes. Lint and both workspace builds passed.

## A03 public roadmap

`GET /api/v1/roadmap` returns Planned, In Progress, and Completed in display order. Cards link to public feedback detail and show the type, category, short description, stored vote count, and last-updated date. The integration suite verifies a submission moving across the columns and leaving the roadmap after reopening. The local Vite proxy returned HTTP 200 with all three columns. Lint and both workspace builds passed.

## A04 basic analytics

`GET /api/v1/admin/analytics` returns six database totals and up to five feature requests with votes. Pending includes Submitted and Under Review. The ranking uses the number of stored votes, with creation time and ID breaking ties.

`npm test` passed all 36 tests. Analytics fixtures produced 10 submissions, 7 feature requests, 2 bugs, 4 pending, 2 completed, and 8 votes. The tests also checked the five highest-voted features, role denial, and zero totals on an empty database. React rendering tests verified the loading, empty, and retryable error states.

`npm run lint` and `npm run build -w server` passed. `npm run build -w client -- --configLoader runner` passed with two non-blocking Zod annotation warnings.

## Q01 P0 verification

| Check | Observed result |
| --- | --- |
| `npm run lint` | Passed. |
| `npm run typecheck` | Passed in both workspaces. |
| `npm test` | 36 tests passed across three files using disposable MongoDB. |
| `npm run build -w server` | Passed. |
| `npm run build -w client -- --configLoader runner` | Passed with two non-blocking Zod annotation warnings. |
| Local Vite health and roadmap | Both requests returned HTTP 200. Health reported MongoDB connected. |
| Disposable browser preview | Initial launch was blocked by `setup refresh had errors`. A later run served the built client and API in headless Chrome against isolated MongoDB. |
| Customer workflow | Registered, signed out, signed back in, submitted a feature, voted, and commented. The vote and comment survived a reload. The regular user was denied access to admin management. |
| Feature prioritization and roadmap | An admin scored impact 4 and effort 2. With one vote, the displayed score was 3.39 and persisted after reload. The admin moved the feature to Planned through Under Review. A separate guest saw the card’s description, vote count, and update date, then opened the public detail. |
| Bug workflow and analytics | Submitted a bug at 390 px, assigned High priority and Critical severity, and moved it through Under Review and In Progress to Completed. Classification and status survived reload, MongoDB stored the completion timestamp, and the item appeared under Completed on the public roadmap. All six dashboard totals matched the browser fixtures. |
| Keyboard and mobile | Verified visible keyboard focus, skip-to-content, the board’s submit action, and sign-in tab order. Board, roadmap, detail, submission form, admin management, prioritization, and analytics fit at 320 px and 390 px. |

Q01 is **Completed**. The browser run used synthetic data in isolated MongoDB.

## R01 submission evidence

| Check | Observed result |
| --- | --- |
| README and Code0 activity log | Includes the architecture diagram, local setup, demo workflows, known limitations, and five Code0 activities with independently verified outcomes. |
| Credential and submission file review | Checked all 64 submission candidates for common credential patterns and values from the local environment. No matches were found, and real environment files are Git-ignored. |
| Current screenshots | Captured and visually checked the feedback board, roadmap, and feature prioritization screens in Chrome using synthetic data. Verified that the README links resolve locally. |
| Clean setup rehearsal | Copied the submission files into a fresh Windows directory without installed dependencies or local environment files. `npm ci`, lint, both type checks, all 36 tests, and both production builds passed. The documented admin seed created an admin and preserved it on rerun. The dev command served the app, an HTTP 200 health response, and a successful seeded admin login through Vite. |
| Dependency audit | The initial scan flagged only test tooling. Updated Vitest and `mongodb-memory-server-core` and refreshed the lockfile. `npm audit` then reported zero vulnerabilities. |
| First-run test download | The new MongoDB binary downloaded, but parallel test files hit a Windows download-lock conflict. Tests now run one file at a time. All 36 passed on the clean-copy rerun with the downloaded binary. |
| GitHub | Confirmed `aaditdatta05/FeedbackFlow` is public. |
