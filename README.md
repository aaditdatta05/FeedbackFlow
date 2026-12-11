# FeedbackFlow

Turn feedback into better products.

FeedbackFlow is a MERN application for collecting customer feedback, tracking bugs, and deciding which features to build next. It brings requests that might otherwise be scattered across email, support tickets, and chat into one feedback board.

## Features

- Customers can submit feature requests, bug reports, and general feedback, then browse, search, vote, and comment on submissions.
- Administrators can categorize submissions, assign manual priority and bug severity, change status, and moderate comments.
- Feature prioritization ranks requests by impact, effort, and demand from unique votes. The score is `impact × (1 + ln(1 + votes)) ÷ effort`.
- The public roadmap shows planned, in-progress, and completed work. Admin analytics shows six totals and the five most-voted features.

## Stack

- **Frontend** · React, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query, and React Hook Form
- **Backend** · Node.js 24, Express, TypeScript, Mongoose, and Zod
- **Database** · MongoDB, with Atlas for shared development
- **Testing** · Vitest, Supertest, and disposable MongoDB

## Architecture

```mermaid
flowchart LR
    Browser["React client"] -->|"Same-origin /api/v1"| Proxy["Vite development proxy"]
    Proxy --> API["Express API"]
    API --> Modules["Auth, feedback, discussions, roadmap, admin"]
    Modules --> DB["MongoDB via Mongoose"]
```

Client routes and forms live in `client/src`. Express route modules in `server/src` validate input and enforce ownership and roles. MongoDB stores users, feedback, votes, and comments. A unique vote index prevents duplicate votes, and conditional updates guard status transitions against stale writes. The roadmap, prioritization, and analytics read existing feedback and vote records.

## Local setup

Use Node.js 24, npm, and a dedicated MongoDB development database. Run these commands from the repository root in PowerShell. On macOS or Linux, use `npm` in place of `npm.cmd` and `cp` in place of `Copy-Item`.

```powershell
npm.cmd ci
Copy-Item server/.env.example server/.env
```

Set `MONGODB_URI` in `server/.env` to the connection string for your development database. The example uses Atlas. For local MongoDB, use `mongodb://127.0.0.1:27017/feedbackflow_dev`. Keep database credentials in the ignored environment file. If you change the frontend origin, update `APP_ORIGIN`. If you change the backend port, update `API_PROXY_TARGET` in `client/.env`. [Atlas setup and connection notes](docs/testing.md#foundation-smoke-check)

```powershell
npm.cmd run dev
```

Open the Vite URL, normally `http://localhost:5173`. On the same origin, `/api/v1/health` returns HTTP 200 and `database: "connected"` when MongoDB is reachable.

### Demo administrator

Set `DEMO_ADMIN_MONGODB_URI`, `DEMO_ADMIN_NAME`, `DEMO_ADMIN_EMAIL`, and `DEMO_ADMIN_PASSWORD` for an isolated demo database. Point the app's `MONGODB_URI` at that database for the demo. Run `npm.cmd run seed:admin -w server` from the root. The seed command preserves an existing administrator and rejects an email already assigned to a regular account.

### Verify the app

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

The tests start disposable MongoDB instances. The first run downloads a platform-specific binary and can take a few minutes. On restricted Windows runners, the client build can use `npm.cmd run build -w client -- --configLoader runner`. [Recorded test and browser results](docs/testing.md#q01-p0-verification)

## Demo workflows

1. Register as a customer. Submit a feature request, vote for it, and add a comment.
2. Sign in as an administrator. Assess the feature's impact and effort, move it through **Under Review** to **Planned**, and open it on the public roadmap.
3. Submit a bug report. As an administrator, assign its severity and priority and move it through **Under Review** and **In Progress** to **Completed**.

## Screenshots

Screenshots show the running app with synthetic records in a disposable MongoDB database.

![Feedback board showing filters, status badges, and submissions sorted by votes](docs/screenshots/feedback-board.png)

[Public roadmap screenshot](docs/screenshots/product-roadmap.png) · [Feature prioritization screenshot](docs/screenshots/feature-prioritization.png)

## Known limitations

FeedbackFlow is the P0 submission for the Frigga Cloud Software Developer Intern assessment. The demo runs locally. Search uses MongoDB text matching, and discussions are flat. Activity history, archive and restore, additional analytics, and hosted deployment are tracked as enhancements. Production requires an HTTPS frontend origin and a dedicated random JWT signing secret. [Implementation plan](PLAN.md)

## Code0 experience

I used Code0 to plan milestones, review backend changes, and track verification. [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0)

| Activity | How Code0 helped | Independent verification and outcome |
| --- | --- | --- |
| Workspace foundation | Broke the first milestone into workspace, configuration, and health checks in the task panel. | Verified the React-to-Express connection and a successful Atlas ping. |
| Authentication | Reviewed cookie sessions and flagged runtime-mode and demo administrator configuration gaps. | Verified role checks and seed safeguards against disposable MongoDB. |
| Admin lifecycle | Flagged a stale write after feedback returned to its original status. | An atomic revision guard now rejects stale forms. Integration tests covered the status round trip and concurrent writes. |
| Prioritization | Flagged stale assessments and a possible failure after a score had already saved. | Checked conditional updates, concurrent-edit conflicts, and score ordering after votes changed. |
| P0 verification | Tracked automated results and surfaced the blocked browser preview. | Reran the suite and verified all three browser workflows, reload persistence, mobile layout, and keyboard navigation. |

[Code0 experience log](docs/code0-experience.md)
