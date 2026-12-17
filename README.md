# Grubbs Leave

A desktop-first leave-management application for employees and HR, built from the supplied product assessment brief.

## Stack

- **Frontend:** Next.js 16 App Router and React 19, using TypeScript and plain CSS.
- **Backend:** Django 5.1 and Django REST Framework.
- **Database:** PostgreSQL 16.
- **Authentication:** Django password authentication at login, with Django REST Framework Simple JWT access and refresh tokens. Tokens are stored in browser local storage for this local assessment app; API authorization is enforced by Django on every request.
- **Containers:** separate frontend and backend Dockerfiles with a root `compose.yaml` and named PostgreSQL volume.

## Plan and assumptions (section 3)

The initial plan and dated task evidence are in [docs/task-board.md](docs/task-board.md). The public [commit history](https://github.com/dfj432f/grubbs-leave-management/commits/main/) and delivery [pull requests](#delivery-evidence) provide the implementation and review timeline.

Open questions were resolved with the following assumptions:

- The product is a single-tenant demo: HR reviews all employees.
- Leave types are Annual, Personal, Sick, and Unpaid.
- Requests cover inclusive calendar dates; duration is the inclusive day count.
- Employees may create requests only for today or later.
- Pending or approved requests cannot overlap with another same-employee request.
- HR may approve or reject; once reviewed, a decision is immutable in this implementation.
- A missing reason is allowed; an HR note is optional.
- No email delivery is included. Forgot-password requests appear in the HR dashboard, where HR sets a temporary password and shares it with the employee through a separate secure channel.
- Browser storage contains only a demo session token; leave data and outcomes are always persisted in PostgreSQL.

Main risks identified before implementation: role leakage, stale token sessions, invalid date ranges, double decisions, Docker startup fragility, and browser/database drift. They are addressed with backend role permissions, database constraints, decision-state checks, healthchecked PostgreSQL startup, and migrations plus repeatable seeding.

## Journey

1. Employee signs in and selects start/end dates, type, and optional reason.
2. Django validates ownership, dates, overlap, and role rules, then stores a `pending` request.
3. The employee sees the request and its saved status, duration, and later HR note.
4. HR signs in and sees all employees' requests.
5. HR approves or rejects a pending request, with an optional note.
6. Employee returns later; API reload shows the persisted outcome.

## Access rules

- Authentication is required for every leave endpoint.
- Employees may create leave requests and list only their own requests.
- HR may list all requests and use the decision endpoint.
- HR may not create employee requests.
- A direct API caller cannot change the owner or status during request creation.
- A second decision receives HTTP 409 and does not overwrite the first decision.
- Employee update/delete HTTP methods are intentionally disabled.

The rules are enforced by Django permissions and queryset filtering, not only hidden frontend controls.
The Employee and HR screens use the same role values returned by the login API.

## Data behavior

Docker migration and seed commands run automatically on backend start:

```text
python manage.py migrate
python manage.py seed_demo
python manage.py runserver
```

Normal restarts preserve data in the `postgres_data` named volume. `docker compose down -v` is destructive and removes leave data.

Leave requests (including `hr_note`), leave-policy settings, public holidays, HR announcements, password-help requests, and user accounts are stored in PostgreSQL. Employee balances are calculated from approved requests and the configured leave policy; pending requests do not reduce balances. The API validates leave types against the options shown on the request form.
After signing in with a temporary password, employees and HR can open **Settings** to change their password or upload a profile picture. Password changes require the current password and an 8-character minimum for the new password. Profile pictures are stored in `backend/media` and served only through an authenticated API endpoint.

## Run locally

Prerequisites: Docker Engine/Desktop with Compose v2 and ports 3000/8000 available.

1. Clone the repository and enter the project directory.
2. Copy the example environment file:

   ```bash
   cp .env.example .env
   ```

3. Start the services:

   ```bash
   docker compose up --build
   ```

4. Open `http://localhost:3000`.

Seeded demo accounts:

| Role | Username | Password |
|---|---|---|
| Employee | `alex` | `Demo!Employee123` |
| Employee | `sam` | `Demo!Employee123` |
| HR | `hr` | `Demo!Hr123` |

These are synthetic assessment credentials. The seed is repeatable and resets passwords without recreating existing users or their leave history. HR account removal deactivates the account instead of deleting it, preserving leave and review history while preventing login.

Useful URLs:

- Frontend: `http://localhost:3000`
- API root: `http://localhost:8000/api/`
- API route definitions: `backend/leave/urls.py`
- PostgreSQL: `localhost:5432` only inside Compose; database credentials come from `.env`

## Direct API verification

After startup:

```bash
curl -s -X POST http://localhost:8000/api/auth/login/ \
  -H 'Content-Type: application/json' \
  -d '{"username":"alex","password":"Demo!Employee123"}'
```

Use the returned `access` token:

```bash
curl -s http://localhost:8000/api/leave-requests/ \
  -H 'Authorization: Bearer <ACCESS_TOKEN>'
```

Forgot-password submissions use `POST /api/auth/forgot-password/` with a `username`; HR reviews the resulting requests in the dashboard and sets a temporary password. A signed-in user can change their password with `POST /api/auth/change-password/` and JSON fields `current_password` and `new_password`.
Profile pictures are uploaded with authenticated `PUT /api/auth/profile-picture/` as multipart form data under `picture`; the same endpoint returns the signed-in user's image on `GET`.

## QA record (section 8)

| Scenario / preconditions | Steps / test data | Expected result | Actual result | Result |
|---|---|---|---|---|
| Employee sign-in | Open frontend; sign in as `alex` | Employee dashboard opens; HR controls absent | Browser reached `/dashboard` and showed Alex's employee request history | Pass |
| Cross-role approval | Sign in employee `alex`; create Sick leave 10-11 May 2027; HR approves with "Browser approved" | POST returns `pending`; HR decision persists; employee sees `approved` and note | Browser created the request, HR approved it, and API showed `approved` with the exact note | Pass |
| Cross-role rejection | Create a future Annual request; HR rejects with "Browser rejected" | Employee sees `rejected` and exact note | Browser rejected it and API showed `rejected` with the exact note | Pass |
| Invalid date range | POST end date before start date | Backend 400 validation; no row created | Response: `{"end_date":["End date must be on or after start date."]}`, HTTP 400 | Pass |
| Past date | POST start date before today | Backend 400 validation | Response: `{"start_date":["Start date cannot be in the past."]}`, HTTP 400 | Pass |
| Overlapping request | Submit 10-12 Feb 2027 after existing 10-11 Feb pending/approved leave | Backend 400 overlapping-dates validation | HTTP 400 with existing-pending-or-approved overlap message | Pass |
| Employee ownership | Sign in `alex`, list leave requests | Only Alex requests returned | Alex list returned only Alex records; Sam list returned only Sam record | Pass |
| Employee direct list | Sign in `sam`, list known Alex/own endpoints | Sam cannot read Alex data | Sam's list contained only Sam's approved record | Pass |
| HR-only decision | Sign in employee `alex`, POST a `decide` endpoint | 403 permission denied | Response: permission denied, HTTP 403 | Pass |
| HR-only create | Sign in HR, POST a leave request | 403 permission denied | Response: permission denied, HTTP 403 | Pass |
| Double decision | Approve a pending request, then POST reject on it | 409 conflict; original decision remains | HTTP 409 detail: already reviewed; original approval remained | Pass |
| Invalid credentials | Sign in with wrong password | 401 login failure; no dashboard session | Pending browser verification | Not tested |
| Restart persistence | Create requests; `docker compose restart`; reload API/frontend | Request remains in PostgreSQL | Restart completed; browser decisions remained approved/rejected in API after restart | Pass |
| Local Docker startup (existing volume) | Run `docker compose up --build -d` | Database becomes healthy; backend migrations and seed run; frontend and API respond | After correcting the seed package's case-sensitive path, Compose started; frontend returned 200 and API returned expected 401 without authentication | Pass |

Evidence: [Approval workflow screenshot](docs/evidence-manager-approved.png). Direct API responses were observed in terminal output. An empty-volume clean-checkout startup was not run in this verification pass.

## Decision log (section 3)

| Decision | Rationale | User impact | Verification |
|---|---|---|---|
| Django REST + JWT | Clear API security and separate frontend/backend; JWT is straightforward for this demo | Existing session survives navigation; logout clears local token | Direct login and bearer-header API checks |
| One HR role via `is_staff` | Django already has a stable role/permission primitive | HR sees all requests; employees see only theirs | Backend permission checks and direct API checks |
| PostgreSQL over browser storage | Meets persistence requirement and protects outcomes across restarts | Saved decisions remain available later | Volume-backed compose startup and restart check |
| Requests are immutable after review | Prevents conflicting or retroactively rewritten decisions | Employee outcome is stable and understandable | 409 conflict check for second decisions |
| Overlap prevention | Avoids duplicate or conflicting leave periods | User receives clear validation before submission | API validation scenario |
| Prompt for HR note | Keeps the HR workflow fast without building another modal | Optional note is entered inline by browser prompt | Browser approval/rejection scenario |
| Plain CSS/no component library | Keeps the exercise small and the UI coherent | Desktop-readable, keyboard-native controls | Manual browser check |

## Defects and limitations

Observed and fixed defects:

- Backend startup initially ignored `leave` migrations because the migration package lacked `__init__.py`; adding it allowed `leave.0001_initial` to apply and seed successfully.
- Backend startup initially failed when command/package initializer files contained scaffold markers; those files were corrected and the seed command ran successfully.
- Backend startup also failed on case-sensitive filesystems because the seed command package was capitalized `Management`; it is now at Django's lowercase `leave/management/commands` path.
- Local startup with `docker compose up --build -d` was rechecked after the path correction: the database became healthy, the frontend returned HTTP 200, and the unauthenticated API root returned HTTP 401 as expected.

Known limitations:

- Browser local storage is not the strongest production token strategy; a production app should use secure, HTTP-only refresh cookies or a backend-for-frontend session.
- Changing a password does not revoke JWTs already issued to other sessions; they remain usable until they expire.
- The prompt used for HR notes is functional but not a visually custom modal.
- The calendar is a public-holiday planner, not a calendar of employee leave requests.
- Leave request durations and balance deductions currently count inclusive calendar days, including weekends and public holidays; employer-specific workday rules are not modeled.
- The 2026 holiday dates are seeded demo data; lunar dates and annual observance should be confirmed against the official Mauritius notice.
- There is no team hierarchy, email delivery, or leave attachment.
- HR is single-tenant and has no team assignment.
- Password-help requests do not deliver email or verify the requester's identity. HR must confirm identity and share temporary passwords through an approved secure channel before setting one.
- Focused Django tests cover password-help requests, HR temporary-password resets, and authenticated profile-picture upload/retrieval.
- A local Compose startup was verified using the existing PostgreSQL volume; a separate empty-volume clean-checkout run has not been performed in this verification pass.

## Stop and reset

Stop containers while preserving data:

```bash
docker compose down
```

Restart and rebuild:

```bash
docker compose up --build
```

Destructive reset:

```bash
docker compose down -v
docker compose up --build
```

## Effort and AI

- Approximate effort: implementation and documented verification are complete; planning and progress are recorded in the dated task board and repository history.
- Tools: GitHub Copilot coding agent for architecture, implementation, Docker setup, and README evidence structure.
- Contributions: AI assisted with the initial code and documentation. The QA table records observed behavior, including untested cases and remaining limitations.

## Delivery evidence

- Task board: [docs/task-board.md](docs/task-board.md)
- Tracker history: [dated task board](docs/task-board.md) and [repository commit history](https://github.com/dfj432f/grubbs-leave-management/commits/main/)
- Pull requests: [#3 assessment evidence and QA documentation](https://github.com/dfj432f/grubbs-leave-management/pull/3), [#2 technical delivery](https://github.com/dfj432f/grubbs-leave-management/pull/2), and [#1 delivery documentation](https://github.com/dfj432f/grubbs-leave-management/pull/1)
