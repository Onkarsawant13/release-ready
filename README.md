# ReleaseReady

ReleaseReady is a deployment readiness tracker for small software teams. Release checks often live in chat threads and spreadsheets, making it hard to see what is blocking a release and who is responsible for the next step. ReleaseReady puts those checks in one place and prevents a release from being marked ready until its required checks pass.

**Project status:** Design and implementation plan. The application, test results, and demo are not yet documented as complete.

## Core workflow

1. Create a release, such as `v1.2.0`, with a name and target date.
2. Add checks such as automated tests, a database migration review, and a rollback plan. Give each check an owner and mark it as required or optional.
3. Update individual checks to `PENDING`, `PASSED`, or `FAILED`. The release detail screen shows required-check progress and lists blockers.
4. Select **Mark ready**. The backend allows the change only when the release has at least one required check and all required checks have passed. Optional checks do not block readiness.

## Architecture

React displays the release list and release detail screens and calls the Express REST API. The Node.js backend validates requests, applies the readiness rule, and stores release data in MongoDB. The frontend displays the API's result rather than deciding whether the release is ready.

```text
React client → Express API (Node.js) → MongoDB
```

**Repository layout:** `client/` for the React app and `server/` for the Express app, MongoDB models, and API tests.

**Data model:** A release document contains its name, target date, status (`DRAFT` or `READY`), and embedded checks. Each check has its own ID, title, owner, required flag, and status. Checks are embedded because they belong to one release and are usually read with it. Ready releases are read-only in the MVP so an edit cannot silently invalidate readiness.

**Backend rule:** Use a conditional MongoDB update to move a draft to ready only if it still meets the readiness conditions when written. Check updates also require the release to still be a draft. This keeps the rule valid when two requests arrive together.

## Planned REST API

| Method and path | Purpose |
| --- | --- |
| `GET /api/releases` | List releases |
| `POST /api/releases` | Create a draft release |
| `GET /api/releases/:releaseId` | Get one release and its checks |
| `POST /api/releases/:releaseId/checks` | Add a check to a draft release |
| `PATCH /api/releases/:releaseId/checks/:checkId` | Update a check on a draft release |
| `POST /api/releases/:releaseId/ready` | Mark a release ready if all required checks pass |

The API should return `400` for invalid input, `404` for a missing release or check, and `409` when the current state prevents an action. A rejected readiness request must leave the release unchanged.

## Local setup

Planned prerequisites are Node.js, npm, and a local or hosted MongoDB instance. The planned local setup is to install dependencies in `server/` and `client/`, copy `server/.env.example` to `server/.env`, set `MONGODB_URI`, and run each app with `npm run dev` from its own folder. These commands will be verified once the app is implemented. No credentials belong in the repository.

## Testing plan

- Create a release and verify the release and its checks are still present after a refresh.
- Try marking it ready with zero required checks and with a pending or failed required check. Verify the API rejects the request and the saved status stays `DRAFT`.
- Pass all required checks and leave one optional check incomplete. Verify the API succeeds and saves `READY`.
- Try editing a ready release. Verify the API rejects the request.
- Test invalid status values and missing release or check IDs.

## Scope and limitations

ReleaseReady tracks readiness; it does not deploy software or connect to CI/CD systems. Owners are labels, not authenticated accounts. The MVP does not include approval permissions, notifications, or reopening a ready release.

## Demo

Screenshots or a short demonstration will be added once the core workflow is working.

## CodeZero usage

After development, this section will record three to five actual uses of CodeZero, with the task, how it helped, what was independently verified, and the final outcome.
