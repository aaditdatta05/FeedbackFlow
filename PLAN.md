# FeedbackFlow implementation plan

## Assessment and schedule

FeedbackFlow gives SaaS customers one place to submit ideas, report bugs, and follow product improvements. Product teams can triage feedback and rank feature requests using customer demand, impact, and effort. The deliverable is a polished, maintainable MERN application for the Frigga Cloud Software Developer Intern assessment.

- **Deadline** — 72 hours. Aim to implement all P0 functionality within 36–40 focused hours, including tests at each milestone. Start capturing verification and documentation as features land. Reserve the remainder for debugging, responsive UI refinement, and final submission checks.
- **Order** — Day 1 foundation, MongoDB connectivity, authentication, and feedback persistence. Day 2 complete the customer workflow and deliver admin management, scoring, and roadmap. Day 3 complete basic analytics, verify workflows and builds, and finish the submission evidence.
- **Release gate** — Prove the end-to-end P0 workflows locally before starting P1. If time runs short, defer enhancements and finish P0 functionality, tests, and documentation first. P2 starts only if the deadline buffer allows it.

## Scope and priorities

| Priority | Deliverables |
| --- | --- |
| P0 · Mandatory | Authentication and role-based authorization. Feedback board and detail. Dynamic forms for feature requests, bugs, and general feedback. Voting with duplicate prevention. Flat comments. Admin feedback management and backend-enforced status transitions. Feature prioritization. Public roadmap. Server-side search, filtering, and pagination. Basic database-backed analytics. Essential automated backend tests. Input validation and security. README, actual screenshots, and genuine Code0 documentation. |
| P1 · Enhancements | Detailed activity timeline. Archives and restoration. Dedicated landing page. Profile editing. My voted submissions. Advanced analytics and additional charts. Comprehensive frontend test coverage. GitHub Actions. Hosted deployment. |
| P2 · Optional | Playwright, dark mode, and roadmap drag-and-drop. |

Out of scope are AI features inside the app, semantic deduplication, microservices, Kubernetes, Redis, WebSockets, notifications, payments, multi-tenancy, OAuth, complex team management, file uploads, nested comments, advanced reporting, and native mobile apps.

## Architecture decisions

### Workspace and API

- Use a Node 24 npm workspace with `client` and `server`, TypeScript, ESLint, Prettier, and one lockfile. Use React, Vite, Tailwind CSS, shadcn/ui where useful, React Router, TanStack Query, React Hook Form, Zod, Recharts, and Lucide. Use Express and Mongoose in a modular monolith with thin handlers and directly testable business rules.
- Export the Express app separately from the listener. Put the REST API under `/api/v1` and use consistent `success`, `data`, optional `meta`, and `error` responses. Cover health, auth, feedback, votes, comments, roadmap, and admin management, scores, and analytics in P0. Introduce activity, archive/restore, and profile editing endpoints with their P1 features.
- Validate route parameters, query strings, and request bodies with strict Zod schemas. Use explicit writable fields and validate ObjectIds, lengths, and feedback variants. Return safe, centralized errors and paginated metadata. Default to 20 results per page, cap at 50, and use a stable tie-breaker for sorting.

### Authentication and authorization

- Use a short-lived signed JWT in a host-only `HttpOnly`, `SameSite=Lax` cookie, with `Secure` in production. Use a same-origin Vite proxy locally, validate the exact browser `Origin` on unsafe requests, and configure CORS, Helmet, auth rate limits, and request size limits. Logout clears the cookie. The JWT expiry bounds the remaining validity of an issued token.
- Normalize emails and enforce uniqueness in MongoDB. Hash passwords with bcrypt and validate the byte length. Public registration assigns the regular role. Read roles server-side and enforce ownership for user edits and comments. Return public author display names and keep emails, password hashes, and scoring inputs out of public feedback payloads. Render user content as plain text.

### Data and business rules

- Use `Users`, `Feedback`, `Votes`, and `Comments` for P0. Use a single feedback model with common fields and type-specific details. Bugs require steps, expected behavior, and actual behavior, with optional environment details. Feature requests require a problem or use case and an expected benefit. Record timestamps in UTC and index email, board queries, and feedback relationships.
- Use a unique `{userId, feedbackId}` vote index and idempotent `PUT` and `DELETE`. Derive totals from stored votes. For edits and transitions, use atomic conditional updates with the applicable owner and status predicates. If the status changed since the update was prepared, return a conflict and refresh the detail. Use the `feedbackflow_dev` Atlas database for development. Any integration database must be disposable and isolated from development and production. Standalone MongoDB remains supported by the core data model.
- Authors can edit their own submissions while `Submitted`. Admins manage category, manual priority, status, and bug severity. Keep severity distinct from priority. Allow `Submitted → Under Review / Rejected`, `Under Review → Planned / In Progress / Rejected`, `Planned → In Progress / Under Review`, `In Progress → Completed / Planned`, and `Completed / Rejected → Under Review`. Set `completedAt` on completion and clear it on reopening.
- Compute demand as `1 + ln(1 + votes)` and score as `impact × demand / effort`. Validate impact and effort as integers from 1 to 5. Use a pure backend function and verify that database ranking agrees with it. Sort by the unrounded score, display two decimal places, and show “Not assessed” until both inputs are set. The public roadmap derives its Planned, In Progress, and Completed columns from feedback statuses.
- Define basic analytics as six MongoDB-backed totals for submissions, feature requests, bugs, pending, completed, and votes, plus a five-item most-voted feature list. Pending means Submitted or Under Review. Additional breakdowns, trends, charts, and ranking panels belong to P1.
- Add `ActivityLogs` with the P1 timeline. Use transactions for the state change and audit event when the existing environment supports them without extra setup. On standalone MongoDB, persist the state change first and log the audit failure with the feedback ID, actor ID, action, and request ID if the second write fails. Return the actual mutation outcome and document that the timeline can miss an event. Test that failure path. If P1 archives land, hide archived records from active queries, block new interactions, and preserve related records for restoration.

### Interface and demo

- Use an original neutral and indigo interface inspired by Linear and Canny. Prioritize the board, detail, dynamic forms, admin management, and prioritization view. Use a persistent desktop sidebar and compact, keyboard-accessible mobile navigation. Provide loading, empty, and error states, inline validation, disabled pending actions, and confirmations for destructive actions.
- Keep board search, filters, sort, and pagination in the URL. Support keyword, type, status, category, priority, severity, and signed-in author scoping, with popularity and date sorts. Share board and detail components across user and admin workflows. Refresh affected data after mutations.
- Provision an admin explicitly from environment-supplied credentials in an isolated development or demo database. Use synthetic records for local verification and screenshots. Make seed runs repeatable and preserve existing records. If hosting is reached, use Vercel, Render, and Atlas. Verify the SPA deep links, cookie forwarding, service health, and workflows before publishing a demo link. Push or provision resources only with authorization.

## Development checklist

Allowed statuses are **Pending**, **In Progress**, **Completed**, **Blocked**, and **Deferred**. Foundation rows support the P0 deliverables. They do not add product features.

### Foundation and core workflows

| ID | Work | Priority | Depends on | Status | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| F01 | Create the root plan | P0 | None | Completed | Record scope, architecture, tasks, checks, Code0 checkpoints, and the verified baseline. |
| F02 | Start documentation and scaffold the workspace | P0 | F01 | Completed | Create `docs/code0-experience.md` and `docs/testing.md` at the start of Phase 1. Add both apps, configuration, scripts, and env examples. Verify both start and the browser reaches the database-backed health route. |
| B01 | Implement authentication and role guards | P0 | F02 | Completed | Registration, login, logout, session expiry, current-user lookup, role guards, and explicit demo admin setup work. Run auth and authorization tests. |
| B02 | Implement feedback creation, lookup, and owner edits | P0 | B01 | Completed | All three variants persist. Invalid inputs and unauthorized or late edits are rejected. Run schema and persistence tests. |
| U01 | Implement voting and comments | P0 | B02 | Completed | Parallel vote requests create one vote per user per submission. Comment author edits/deletes and admin moderation enforce permissions. Run integration tests. |
| U02 | Implement searchable, paginated feedback queries | P0 | U01 | Completed | Combined filters, stable sorts, scoped results, page bounds, and metadata pass API tests. |
| U03 | Deliver the customer UI | P0 | B01, U02 | Completed | Registration, login, board, detail, dynamic forms, owner edits, voting, and commenting work across desktop and mobile. Verify the workflow against the API. |
| A01 | Deliver admin feedback management and lifecycle | P0 | U03 | Completed | Admins can categorize, moderate, set priority and severity, and transition status. API tests cover role denial, valid and invalid transitions, and conflicting updates. |
| A02 | Deliver feature prioritization | P0 | A01 | Completed | Admin controls expose score inputs, ordering, and formula help. Test score limits, zero votes, ordering, and recalculation after votes change. |
| A03 | Deliver the public roadmap | P0 | A01 | Completed | The three columns use stored feedback and link to detail pages. Verify that status changes update the roadmap. |
| A04 | Deliver basic analytics | P0 | A02 | Completed | The six totals and most-voted features match known fixtures. Verify loading, empty, and error states. |
| Q01 | Verify P0 end to end | P0 | U03, A01–A04 | Completed | Run lint, type checks, backend tests, and production builds. Verify the three assessment workflows, mobile layouts, keyboard access, and data persistence. Record actual outcomes. |
| R01 | Finalize submission evidence | P0 | Q01 | Completed | Verify the README setup from a clean environment, capture actual screenshots, document limitations, review for secrets, and summarize three to five verified Code0 activities. |

### Enhancements after P0

| ID | Work | Priority | Depends on | Status | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| E01 | Detailed timeline | P1 | R01 | Deferred | Render backend-generated events, verify visibility rules, and document and test standalone audit failure behavior. |
| E02 | Archive and restore | P1 | R01 | Deferred | Verify visibility, moderation permissions, and preservation of related records after restoration. |
| E03 | Landing, profile editing, and My Votes | P1 | R01 | Deferred | Deliver each view independently and verify the applicable user permissions and routes. |
| E04 | Additional analytics and charts | P1 | R01 | Deferred | Verify time trends and type, status, and severity breakdowns against MongoDB and cover empty datasets. |
| E05 | Comprehensive frontend tests | P1 | R01 | Deferred | Cover auth, dynamic forms, voting, data states, and admin route guards with React Testing Library. |
| E06 | GitHub Actions | P1 | R01 | Deferred | A workflow installs dependencies, checks lint and types, runs tests against isolated MongoDB, and builds both apps. |
| E07 | Hosted deployment | P1 | R01 | Deferred | With authorized access, verify Vercel, Render, and Atlas end to end and record the observed URL. |
| E08 | Playwright, dark mode, and roadmap drag-and-drop | P2 | R01 | Deferred | Add independently within the remaining time and verify each enhancement before including it. |

## Verification and definition of done

- Run the relevant tests as soon as each major feature is implemented. Use Vitest for validation, transition, and score rules and Supertest for API behavior with a dedicated disposable MongoDB database. Keep tests isolated from production. Verify leaderboard ordering against real votes and exercise concurrency against MongoDB.
- Manually verify three workflows before submission. A customer registers, signs in, submits feedback, votes, and comments. An admin scores a feature and moves it through review to Planned, then checks the public roadmap. A bug reporter submits a bug, and an admin assigns severity and priority and moves it to Completed.
- Record test commands, observed results, defects, and limitations in `docs/testing.md`. A task is complete when implementation exists, relevant tests pass, validation and authorization are enforced, errors are handled, applicable UI uses the real API, and documentation is current. Verify production builds, README commands, and screenshot accuracy before submission.

## Code0 checkpoints

Start the Code0 log in Phase 1. Capture three to five genuine activities and summarize verified entries in the README. Record the date, task, actual prompt or interaction, files, suggestions, accepted or rejected changes, independent verification, outcome, and commit reference when available.

| Checkpoint | Status | Evidence required |
| --- | --- | --- |
| F02 workspace foundation | Completed | Verified the React-to-Express connection and MongoDB ping after the Code0 task-panel handoff. |
| B01 authentication | Completed | Verified runtime-mode validation, admin seed safeguards, and role checks after Code0's review findings. |
| A01 status lifecycle | Completed | Verified stale form rejection and the Code0-reviewed revision guard with integration tests. |
| A02 prioritization | Completed | Verified conditional assessment writes and vote-derived ranking after the Code0 review. |
| Q01 testing | Completed | Reconciled the Code0 task-panel handoff with the passing tests and independent Chrome walkthrough. |

## Progress log and current state

- **2026-12-10 · F01 completed.** Verified that `main` tracks `origin/main` and the baseline is the README commit `8ed5326`. Created `PLAN.md` with the revised scope, standalone MongoDB support, and incremental test gates. `debug.log` is untracked. No app tests exist at this baseline.
- **2026-12-10 · F02 in progress.** Added the npm workspace, React and Express scaffolds, environment examples, a same-origin development proxy, a MongoDB-backed health endpoint, and the two documentation logs. Node 24 and npm 11 are installed. The dependency-install command failed before npm could start. Lockfile generation and the browser-to-MongoDB smoke check are still pending. See `docs/testing.md` for the evidence and smoke steps.
- **F02 verification update.** Updated `docs/testing.md` and this plan. Confirmed the shared lockfile and installed dependencies for both workspaces. Type checks and both builds passed, with the build rerun outside the sandbox. Lint flagged the React entry point. No local MongoDB process was found, and Docker's daemon was unavailable. The browser-to-MongoDB smoke check remains blocked.
- **F02 Atlas setup update.** Switched the README, environment example, and smoke-check instructions to Atlas. Confirmed the existing Free cluster `Cluster0` is active. Configured its `feedbackflow_dev` database URI in the Git-ignored `server/.env` with a password placeholder. Split the React entry point and app component to resolve the Fast Refresh lint error. Lint and type checks passed after the split.
- **2026-12-10, 22:27 IST · F02 completed.** Updated `server/.env`, `docs/testing.md`, and this plan. Node’s SRV lookup was refused, so the local environment uses the Atlas hosts returned by Windows DNS with TLS enabled. Verified a direct MongoDB ping, HTTP 200 through the Vite proxy, and the connected message in Chrome.
- **B01 in progress.** Added the authentication router, session and role middleware, user model and unique email index, demo admin command, and isolated integration tests. The dependency-install request failed before npm started with `setup refresh had errors`. Lockfile refresh and auth verification are pending. See `docs/testing.md`.
- **B01 Code0 handoff.** Recorded the reviewer findings, strict runtime-mode validation, and the explicit demo database URI requirement in the testing and Code0 logs. Confirmed the config changes and lockfile mismatch by inspection. Authentication tests, lint, type checks, and builds remain unverified for B01. B02 has not started.
- **2026-12-10 · B01 completed.** Installed the new dependencies and refreshed `package-lock.json`. Fixed unused fallback route parameters and the seed script's shadowed database URI result. All nine auth tests, lint, type checks, and both builds passed. The admin seed command rejects a missing demo URI before connecting.
- **2026-12-10 · B02 completed.** Added the shared feedback model, strict create and edit validators, and public detail and authenticated write routes. Chose stable slug values for categories and types, immutable submission types, and partial edits that preserve untouched fields. Edit writes match the author and `submitted` status atomically. Added isolated feedback integration tests and shared test database startup. All 18 auth and feedback tests, lint, type checks, and both builds passed.
- **U01 completed.** Added stored votes with a compound unique index, idempotent voting, comment pagination, and author and admin moderation rules. All 21 integration tests, lint, and type checks passed.
- **U02 completed.** Added the paginated board endpoint with MongoDB text search, enum filters, authenticated author scoping, and stable date and popularity sorts. All 24 integration tests, lint, and type checks passed.
- **2026-12-10, 23:15 IST · U03 completed.** Replaced the health scaffold with the responsive customer workspace, authentication pages, public and personal boards, feedback detail, dynamic create/edit forms, voting, and discussions. Added React Router, TanStack Query, React Hook Form, Zod, and Lucide to the client and updated the shared lockfile. Verified customer workflows against disposable MongoDB in Chrome at 1440 px and 390 px, including URL-backed pagination. Also verified live local Atlas health and board reads through Vite.
- **A01 completed.** Added the admin triage queue, role-gated management, atomic lifecycle updates, and completion timestamps. Security review identified stale writes after a lifecycle round trip. Added a revision precondition and covered existing records without a revision. All 29 tests, lint, and both builds passed.
- **A02 completed.** Added the private prioritization queue, assessment inputs, and vote-based ranking. Security review identified stale assessments and a risk of reporting a failure after saving. Added an atomic precondition and returned the saved inputs directly. All 32 tests, lint, and both builds passed.
- **A03 completed.** Added the public roadmap endpoint and responsive page. The integration test moved one submission through all three columns and confirmed reopening removes it. The local Vite proxy returned the three columns with HTTP 200. All 33 tests, lint, and both builds passed.
- **A04 completed.** Added the admin analytics page and MongoDB-backed totals and most-voted feature list. Verified role restrictions, fixtures, and the rendered loading, empty, and retryable error states. All 36 tests, lint, and both workspace builds passed.
- **Q01 in progress.** Lint, both type checks, all 36 tests, and both builds passed. Local health and roadmap requests returned HTTP 200 through Vite. The command runner reported `setup refresh had errors` before it launched the disposable browser preview. The full assessment walkthrough, mobile and keyboard checks, and browser persistence verification are pending.
- **2026-12-10, 23:53 IST · Q01 completed.** Ran the built client and API in a disposable Chrome preview backed by isolated MongoDB. All three assessment workflows passed, including persisted votes, comments, feature scores, and bug classification and status. Verified keyboard navigation and seven mobile routes at 320 px and 390 px. Added the roadmap card’s required description, vote count, and last-updated date in `roadmap.ts` and `Roadmap.tsx` and extended the integration assertions. All 36 tests, lint, both type checks, and both builds passed.
- **R01 in progress.** Updated the README with the shipped features, setup, demo workflows, limitations, and five verified Code0 activities. Reviewed the 61 tracked and non-ignored submission candidates for common credential patterns and confirmed that real environment files are excluded. The runner reported `setup refresh had errors` before launching the current screenshot capture. Fresh screenshots and a clean setup rehearsal remain pending.
- **2026-12-11 · R01 completed.** Added the architecture diagram, three real application screenshots, and five verified Code0 activity summaries to the README. Reviewed all 64 submission candidates and confirmed local environment files are ignored. A clean Windows rehearsal verified `npm ci`, startup, demo-admin seeding, lint, both type checks, all 36 tests, and both production builds. Updated the two flagged test packages and ran test files serially to avoid a Windows download-lock conflict. `npm audit` reported zero vulnerabilities. See `docs/testing.md` for results.
- **Current phase** — P0 implementation and submission evidence complete. The README is the entry point for setup, demo workflows, and Code0 evidence.
- **Maintenance** — Read this file at the start of each development session and mark the active task In Progress. After each meaningful task and before ending a session, append the timestamp, task IDs, files changed, decisions, checks and observed results, blockers, and next work. Preserve prior entries and reconcile task statuses with verified progress.
