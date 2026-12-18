# ReleaseReady

ReleaseReady is a MERN app for small software teams that track release checks across chats or spreadsheets. It shows what is blocking a release, who owns each check, and whether the release can be marked ready.

## What you can do

1. Create a draft release with a name and target date.
2. Add checks with an optional owner and mark each check as required or optional. New checks start as `PENDING`.
3. Update checks to `PASSED` or `FAILED` and see which required checks still block readiness.
4. Mark a release `READY` once it has at least one required check and all required checks pass. Optional checks do not block the transition.
5. View ready releases with their checks locked against further edits.

## Architecture

```text
React + Vite (client/) → Express + Node.js (server/) → MongoDB via Mongoose
```

Checks are embedded in the release document because they belong to one release and are read with it. The Express API validates requests and uses a single conditional MongoDB update to mark a release ready. It checks the current release state and the required checks at write time. A rejected request leaves the release unchanged. The React client displays the API result; it does not enforce the rule on its own.

## Run locally

You need Node.js, npm, and a running MongoDB instance. Open two terminals at the repository root.

**Backend (PowerShell):**

```powershell
cd server
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run dev
```

Set `MONGODB_URI` in `server/.env` to your development database (for example, `mongodb://127.0.0.1:27017/release_ready`). The API uses port `5000` by default. Do not commit `.env` or credentials.

**Frontend (PowerShell):**

```powershell
cd client
npm install
npm run dev
```

Open the URL Vite prints. By default, Vite forwards `/api` requests to the backend on port `5000`. The client also supports a `VITE_API_BASE_URL` override.

## REST API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/releases` | List releases |
| POST | `/api/releases` | Create a draft release |
| GET | `/api/releases/:releaseId` | View a release and its checks |
| POST | `/api/releases/:releaseId/checks` | Add a pending check |
| PATCH | `/api/releases/:releaseId/checks/:checkId` | Update a check's status |
| POST | `/api/releases/:releaseId/ready` | Mark an eligible draft ready |

Invalid input returns `400`, missing resources return `404`, and state conflicts return `409` with an error message.

## Tests

The Jest suite uses a separate MongoDB database. With local MongoDB running, open PowerShell at the repository root:

```powershell
cd server
$env:MONGODB_TEST_URI = "mongodb://127.0.0.1:27017/releaseready_test"
npm test
```

Never use the development database for tests. The suite clears test records between cases without dropping indexes. Coverage includes release creation and retrieval, check updates, blocked edits to ready releases, and the readiness rule. CodeZero ran the backend suite against the dedicated test database: **21 tests passed**. It also verified a successful Vite production build using `npm run build` from `client/`.

## Demo

### 1. A pending required check blocks readiness

![Release v2.42 is DRAFT with a pending required smoke test](docs/release-blocked.png)

### 2. Passing that check lets the same release become READY

![Release v2.42 is READY and its passed smoke test is read-only](docs/release-ready.png)

## How I used CodeZero

| Activity | How CodeZero helped | My independent check and the outcome |
| --- | --- | --- |
| Jest database setup | Fixed the test connection, shared cleanup, index initialization, and teardown. | I ran Jest independently and saw the original cleanup failure before the API was reached. After the fix, CodeZero ran the suite against the dedicated database and reported passing tests. |
| Readiness rule | Implemented the conditional update and clear rejection messages. | In my browser, I saw the required check block `v2.42` while it was pending, then saw the same release become `READY` after I passed the check. |
| React workflow | Built the release and checklist screens and wired them to the backend. | I exercised the workflow in my browser and captured both screenshots above. The checks were read-only in the ready state. CodeZero verified the production build separately. |
| Backend startup | Aligned the server's module setting with CommonJS and added the missing Mongoose import. | I reproduced the startup failure with `npm run dev`. After the fixes, I could use the app in the browser. CodeZero separately confirmed MongoDB connected and `GET /api/releases` returned HTTP 200. |

## Limitations

ReleaseReady tracks readiness; it does not deploy software, run checks automatically, or integrate with CI/CD. Owners are text labels rather than authenticated accounts. The MVP does not include approval roles, notifications, or reopening ready releases. Browser verification was manual.
