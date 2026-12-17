# CareSync API — Fouad Al-Khateeb Hospital, Cox's Bazar

Express 5 + MongoDB (Mongoose) REST API powering **CareSync**, the telehealth and specialist appointment booking platform for **Fouad Al-Khateeb Hospital, Cox's Bazar, Bangladesh**.

The API handles authentication (JWT + Google OAuth), specialist discovery with compound filtering, slot scheduling with collision protection, appointment booking with double-booking prevention, payments (SSLCommerz sandbox + built-in demo sandbox), digital prescriptions, MongoDB aggregation analytics, admin verification and role management, support tickets and an AI health assistant.

---

## Live deployment

| Service | Live URL |
| --- | --- |
| Frontend (Next.js) | **https://caresync-fakh.vercel.app** |
| API (Express) | **https://caresync-api-xi.vercel.app** |
| Health check | https://caresync-api-xi.vercel.app/api/health |
| Database | MongoDB Atlas (`cluster0.4c6ozeq.mongodb.net`, database `caresync_hospital`) |

> The API runs as a Vercel Serverless Function (`api/index.js` → Express app) backed by MongoDB Atlas. The same code also runs as a long-lived Node server on Render/Railway/Fly (`npm start`). See [Deployment](#deployment).

---

## Test credentials

The seed script (`npm run seed`) creates a full demo dataset for Fouad Al-Khateeb Hospital.

These local seeded accounts work in development (`NODE_ENV !== "production"`):

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@caresync.com` | `Admin@1234` |
| Doctor / Operator | `dr.arif@caresync.com` | `Doctor@123` |
| Patient | `patient@caresync.com` | `Patient@123` |

> **Demo accounts are disabled on the live production deployment.** Login or registration with any `@caresync.com` address returns `403` with a clear message (`Demo accounts are disabled. Please register or sign in with your own email address.`). New users who sign up with their own email are saved to MongoDB Atlas and can sign in immediately. Set `DEMO_ACCOUNTS_ENABLED=true` if you explicitly want seeded demo logins enabled in production.

Seeded data includes **21 users**, **14 specialist profiles** (12 approved, 2 pending verification applications), **198 consultation slots**, **109 appointments**, **108 payment records**, **98 reviews**, **4 contact tickets** and sample licence documents in `public/credentials/`.

All specialists are demonstration profiles affiliated with **Fouad Al-Khateeb Hospital, Cox's Bazar**. Doctor portraits are illustrative stock photos; names, registrations, ratings and reviews are seeded for demonstration.

---

## Tech stack

- **Node.js 20+**, ES modules
- **Express 5** with layered routes → controllers → models
- **MongoDB** via **Mongoose 9** (+ `mongodb-memory-server` binary used only to launch a local persistent `mongod` in development)
- **JWT** (`jsonwebtoken`) + **bcryptjs** password hashing
- **express-rate-limit** on auth, AI and contact endpoints
- **Google OAuth 2.0** authorization-code flow
- **SSLCommerz** sandbox/live hosted checkout with server-side validation (and built-in CareSync Sandbox demo gateway)
- **Google Gemini REST API** with a deterministic rule-based clinical triage fallback
- **ImgBB** avatar upload with compressed data-URL fallback

---

## Quick start (local)

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env if needed. For local development the defaults work as-is.

# 3. Start the persistent local MongoDB (downloads a real mongod binary once,
#    stores data in .data/db on port 27017)
npm run db

# 4. Seed the hospital dataset (in a second terminal)
npm run seed

# 5. Start the API in watch mode
npm run dev
```

The API listens on **http://localhost:5000**. Verify with:

```bash
curl http://localhost:5000/api/health
```

### Smoke test

With the API running and seeded, run the end-to-end suite:

```bash
npm run smoke
```

It verifies **64 checks** across public catalogue/filter/sort/pagination, auth + role guards, slot identity injection and overlap `409`, booking and double-booking `409`, the demo payment flow, AI triage, contact tickets, aggregation analytics and admin endpoints.

The smoke suite signs in with the seeded demo accounts, so it runs against **local development** where demo logins are enabled by default. The production deployment blocks `@caresync.com` demo logins with `403`, so the smoke suite is not intended to run against production unless you explicitly set `DEMO_ACCOUNTS_ENABLED=true` there.

> The smoke test creates its own patient accounts, a future slot, a paid appointment and a support ticket using unique values, so it can be re-run safely against a dev database. Re-run `npm run seed` afterwards if you want to restore the clean demo dataset.

---

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | No | `development` / `production` |
| `PORT` | No | API port (default `5000`) |
| `API_URL` | Yes in prod | Public API base URL, no trailing slash (used in payment callbacks, OAuth redirect URI, media links) |
| `CLIENT_URL` | Yes in prod | Public Next.js client URL, no trailing slash (payment/OAuth redirects + CORS) |
| `EXTRA_ORIGINS` | No | Comma-separated additional CORS origins |
| `MONGODB_URI` | Yes | Local `mongodb://127.0.0.1:27017/caresync_hospital` or MongoDB Atlas `mongodb+srv://…` |
| `JWT_SECRET` | Yes in prod | Long random signing secret (≥ 32 chars) |
| `JWT_EXPIRES_IN` | No | Token lifetime (default `7d`) |
| `DEMO_ACCOUNTS_ENABLED` | No | Allow seeded `@caresync.com` demo logins/registration. Defaults to `true` in development and `false` in production. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | No | Google OAuth 2.0 web client. Authorised redirect URI: `{API_URL}/api/auth/google/callback` |
| `PAYMENT_MODE` | No | `demo` (default, built-in sandbox) or `sslcommerz` |
| `SSLCOMMERZ_STORE_ID` / `SSLCOMMERZ_STORE_PASSWORD` | When `PAYMENT_MODE=sslcommerz` | SSLCommerz sandbox/live store credentials |
| `SSLCOMMERZ_IS_LIVE` | No | `true` for live SSLCommerz endpoints |
| `SSLCOMMERZ_INIT_URL` / `SSLCOMMERZ_VALIDATE_URL` | No | Optional gateway URL overrides |
| `GEMINI_API_KEY` | No | Enables Google Gemini-powered triage; falls back to built-in clinical triage when empty |
| `GEMINI_MODEL` | No | Default `gemini-2.0-flash` |
| `IMGBB_API_KEY` | No | Enables ImgBB CDN avatar uploads; falls back to compressed data URLs locally |

**Secrets are never committed** — `.env` is git-ignored and `.env.example` documents every key with safe empty defaults.

---

## API overview

All responses follow `{ success: true, ... }` on success and `{ success: false, message, errors? }` on error. Protected routes require `Authorization: Bearer <jwt>`; roles are enforced on the server with `protect` + `authorize(...)` middleware.

### Auth & profile
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register patient or doctor/operator (password policy: ≥6 chars, upper + lower); saved to MongoDB and returns JWT. Operators create a `pending` specialist profile. Demo `@caresync.com` emails are rejected with `403` in production. |
| `POST` | `/api/auth/login` | Public | Email/password login → JWT. Suspended accounts are blocked. Demo `@caresync.com` accounts are blocked with `403` in production; own-email accounts authenticate normally. |
| `GET` | `/api/auth/me` | Private | Current user + fresh role/profile from DB. |
| `GET` | `/api/auth/google` | Public | Starts Google OAuth. |
| `GET` | `/api/auth/google/callback` | Public | Exchanges Google code, links/creates user, redirects to `${CLIENT_URL}/auth/callback?token=…`. |
| `PUT/PATCH` | `/api/users/me` | Private | Update profile; operators can update specialist fields. Changing registration number / licence document on an approved doctor resets verification to `pending`. |
| `POST` | `/api/users/me/avatar` | Private | Upload compressed image (data URL) → ImgBB if configured, else stored as compressed data URL. |
| `GET/POST/DELETE` | `/api/users/me/wishlist[/:doctorId]` | Patient | Saved specialists. |

### Specialists & public data
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/doctors` | Compound search/filter/sort/paginate: `search`, `department`, `mode`, `minFee`, `maxFee`, `location`, `clinic`, `minRating`, `verified`, `sort` (`recommended`, `rating`, `experience`, `fee_asc`, `fee_desc`, `name`), `page`, `limit`. Only approved, active doctors are public. |
| `GET` | `/api/doctors/featured` | Featured verified specialists for the home page. |
| `GET` | `/api/doctors/departments` | Six departments with live doctor counts, average fee, average rating (aggregation). |
| `GET` | `/api/doctors/clinics` | Hospital campus + partner care centers. |
| `GET` | `/api/doctors/:id` | Specialist detail + upcoming available slots + reviews. |
| `GET` | `/api/doctors/:id/reviews` | Paginated reviews. |
| `GET` | `/api/slots?doctor=<id>&date=YYYY-MM-DD` | Public available slots for a doctor. |
| `GET` | `/api/config` | Public runtime config (hospital, gateway mode, OAuth/AI/ImgBB flags). |
| `GET` | `/api/stats/public` | Public landing-page aggregates. |

### Slots (Operator)
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/slots/mine` | Operator's schedule with attached appointments. |
| `POST` | `/api/slots` | Create slot `{date,startTime,endTime,fee,mode}`. Doctor identity, department and hospital affiliation are **injected from the JWT/session** — client-supplied values are ignored. Overlapping slots return `409`. |
| `PUT/PATCH` | `/api/slots/:id` | Edit an available slot (ownership check + overlap check). |
| `DELETE` | `/api/slots/:id` | Delete an available slot. |

### Appointments & consultation workflow
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/appointments` | Patient | Reserve a slot → `pending` appointment with a 30-minute payment hold. Explicitly checks doctor + date + start time for existing active bookings and atomically reserves the slot; both collision paths return clean `409` messages. |
| `GET` | `/api/appointments/my` | Patient | Appointments + payments + latest payment snapshot. |
| `PATCH` | `/api/appointments/:id/cancel` | Patient | Cancel a pending (unpaid) upcoming booking, releasing the slot. |
| `POST` | `/api/appointments/:id/review` | Patient | Review a completed, paid consultation (one per appointment). |
| `GET` | `/api/appointments/queue` | Operator | Daily/upcoming patient queue with patient history, attendance and status filters. |
| `GET` | `/api/appointments/:id` | Owner doctor/patient/admin | Full appointment record. |
| `PATCH` | `/api/appointments/:id/attendance` | Operator | Toggle patient checked-in. |
| `PATCH` | `/api/appointments/:id/status` | Operator | Progress workflow: `pending → confirmed → in-progress → completed` / `cancelled`. |
| `PUT` | `/api/appointments/:id/notes` | Operator | Consultation notes. |
| `PUT` | `/api/appointments/:id/prescription` | Operator | Digital prescription (medicines, advice, follow-up). |

### Payments
| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/payments/init` | Patient creates a payment session + pending `Payment` record with a unique transaction ID, gateway, amount, booking reference and timestamp. Returns `gatewayUrl`. |
| `GET` | `/api/payments/demo-checkout?txn=…` | Built-in CareSync Sandbox HTML checkout (used when `PAYMENT_MODE=demo`). |
| `POST` | `/api/payments/demo-complete` | Simulates success / fail / cancel → updates payment, confirms or releases appointment + slot, redirects to the client result pages. |
| `POST/GET` | `/api/payments/sslcommerz/success\|fail\|cancel\|ipn` | SSLCommerz callbacks: validates via SSLCommerz validation API before marking paid; failures/cancellations release the slot. |
| `GET` | `/api/payments/status/:appointmentId` | Appointment + payment status for the owner/doctor/admin. |
| `GET` | `/api/payments/my` | Payment history for the signed-in patient or doctor. |

### Analytics (MongoDB aggregation pipelines)
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/analytics/operator` | Operator | `$match → $lookup → $group → $project` pipeline: totals, revenue, completion rate, average rating, 6-month volume/revenue trend, recent appointments. |
| `GET` | `/api/analytics/admin` | Admin | Platform-wide totals, users by role/suspended, doctor verification counts, payment summary, status breakdown, review satisfaction, monthly trend, revenue by department, top doctors by revenue, recent appointments. |

### Admin
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/admin/doctors?status=&department=&search=&page=&limit=` | Verification queue + counts. |
| `PATCH` | `/api/admin/doctors/:id/verify` | `{action:"approve", registrationNumber?, verificationBadge?}` or `{action:"reject", reason}` (reason ≥ 4 chars). |
| `PATCH` | `/api/admin/doctors/:id/badge` | Toggle verification badge. |
| `PATCH` | `/api/admin/doctors/:id/status` | Activate / suspend doctor listing. |
| `GET` | `/api/admin/users?role=&status=&search=&page=&limit=` | Users with role/status counts + linked doctor profile. |
| `PATCH` | `/api/admin/users/:id/status` | Suspend / reactivate (cannot suspend self). |
| `PATCH` | `/api/admin/users/:id/role` | Change role (cannot remove own admin role). |
| `GET` | `/api/admin/appointments?status=&paymentStatus=&search=&page=&limit=` | All appointments audit. |
| `GET` | `/api/admin/payments?status=&gateway=&search=&page=&limit=` | Transaction audit + summary by status. |

### AI Health Assistant & Contact
| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/ai/chat` | `{message, history}` → `{message, recommendedDepartment, urgency, redFlags, suggestedDoctors, disclaimers, source, engine}`. Uses Gemini when `GEMINI_API_KEY` is set, otherwise rule-based triage. Emergency red flags always include urgent guidance. |
| `POST` | `/api/contact` | Public contact form → creates ticket with `TKT-XXXXXX` reference. |
| `GET` | `/api/contact?status=&search=&page=&limit=` | Admin ticket inbox. |
| `PATCH` | `/api/contact/:id` | Admin reply + status update (`open`, `in-progress`, `resolved`). |

---

## Mandatory technical challenges

1. **Aggregation analytics** — `/api/analytics/operator` and `/api/analytics/admin` use `$facet`, `$lookup`, `$group`, `$project`, `$sortArray` pipelines; `/api/doctors/departments` aggregates live department statistics. Rendered in the operator analytics tab and admin overview with charts.
2. **Double-booking prevention** — `createAppointment` explicitly checks `Appointment.findOne({doctor, date, startTime, status: {$in: active}})` and returns a readable `409`, then atomically reserves the slot with `Slot.findOneAndUpdate({_id, status:"available"}, {$set:{status:"reserved"}})`. If two requests race, the second gets a clean `409`. Held slots expire after 30 minutes via `releaseExpiredHolds()`.
3. **JWT role-based middleware** — `protect` verifies the Bearer token and reloads the user from MongoDB on every request (so role changes and suspensions take effect immediately); `authorize(...roles)` guards every patient/operator/admin route. Verified in the smoke suite (401 without token, 403 for wrong role).
4. **Compound search, filter & server-side pagination** — `GET /api/doctors` combines department, fee range, location, mode, rating, verified, free-text search across name/designation/conditions/affiliation, sorting and `.skip()/.limit()` with pagination metadata.

---

## Project structure

```
server/
├── scripts/
│   ├── start-db.mjs        # launches persistent local mongod (dev only)
│   └── smoke-test.mjs      # end-to-end API smoke suite (64 checks)
├── public/credentials/     # sample licence documents generated by seed
├── api/
│   └── index.js            # Vercel serverless entry point (cached Mongoose connection)
├── src/
│   ├── config/             # env loader, hospital/department constants
│   ├── middleware/         # protect, authorize, error handler, notFound
│   ├── models/             # User, Doctor, Slot, Appointment, Payment, Review, ContactTicket
│   ├── controllers/        # auth, user, doctor, slot, appointment, payment, analytics, admin, ai, contact
│   ├── routes/             # Express routers mapping endpoints above
│   ├── services/           # appointment holds/collisions, payment marking, SSLCommerz, AI triage
│   ├── utils/              # ApiError/asyncHandler, serializers, token helpers, date/time helpers
│   ├── seed/seed.js        # deterministic demo dataset for Fouad Al-Khateeb Hospital
│   ├── app.js              # Express app (CORS, JSON, routes, security headers)
│   └── index.js            # server bootstrap + DB connection
├── vercel.json             # rewrite all paths to api/index + include public/**
├── .vercelignore
├── .env.example
└── package.json
```

---

## Scripts

| Script | Description |
| --- | --- |
| `npm run db` | Start persistent local MongoDB on `127.0.0.1:27017` (data in `.data/db`) |
| `npm run seed` | Wipe and reseed the full demo dataset |
| `npm run dev` | Start API with `node --watch` |
| `npm start` | Start API for production |
| `npm run smoke` | Run the 64-check end-to-end smoke test against `API_URL` (or `SMOKE_API_URL`) |

---

## Deployment

### 1. Database — MongoDB Atlas
1. Create a free Atlas cluster and database user.
2. Allow access from your API host (or `0.0.0.0/0` for demo hosting).
3. Copy the SRV connection string into `MONGODB_URI` (include a database name, e.g. `/caresync_hospital`).

### 2. API — Vercel Serverless (deployed) or Render/Railway/Fly
**Current deployment (Vercel Functions):** the project is linked to `caresync-api` and serves the Express app through `api/index.js` with `vercel.json` rewriting every path to the function (`includeFiles: public/**` keeps `/credentials/*` licence documents available). Required production environment variables (already configured on the `caresync-api` project):

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | MongoDB Atlas SRV connection string (database `caresync_hospital`) |
| `JWT_SECRET` | 96-char random hex string |
| `JWT_EXPIRES_IN` | `7d` |
| `API_URL` | `https://caresync-api-xi.vercel.app` |
| `CLIENT_URL` | `https://caresync-fakh.vercel.app` |
| `EXTRA_ORIGINS` | `http://localhost:3000` |
| `PAYMENT_MODE` | `demo` (switch to `sslcommerz` + sandbox store keys for SSLCommerz) |
| `DEMO_ACCOUNTS_ENABLED` | `false` (seeded `@caresync.com` demo logins/registration return a clear `403` error; own-email sign-ups work normally) |

Deploy with `vercel deploy --prod --project caresync-api`. After the first deploy — or whenever you want to reset the demo data — run `MONGODB_URI="<atlas-uri>" npm run seed` (note: this recreates the seeded demo profiles, which stay blocked from logging in on production unless `DEMO_ACCOUNTS_ENABLED=true`). Verify the live API with `curl https://caresync-api-xi.vercel.app/api/health` and a browser registration on the client; run the 64-check smoke suite locally with `npm run smoke`.

**Alternative (long-lived Node host, e.g. Render):**
- Build command: `npm install`
- Start command: `npm start`
- Health check path: `/api/health`
- Same environment variables as above, with `API_URL` / `CLIENT_URL` pointing at your domains.
- After the first deploy, run `npm run seed` once against Atlas to populate the demo hospital dataset.

### 3. Client — Vercel
The sibling Next.js app is live at **https://caresync-fakh.vercel.app** (`caresync-fakh` project) with `NEXT_PUBLIC_API_URL=https://caresync-api-xi.vercel.app` and `NEXT_PUBLIC_SITE_URL=https://caresync-fakh.vercel.app`.

### 4. Optional integrations
- **Google OAuth:** add `{API_URL}/api/auth/google/callback` as an authorised redirect URI in Google Cloud Console and set the client ID/secret.
- **SSLCommerz:** set `PAYMENT_MODE=sslcommerz` and sandbox store credentials. Callback URLs are derived automatically from `API_URL`.
- **Gemini:** set `GEMINI_API_KEY` for LLM triage (rule-based fallback remains active if the API errors).
- **ImgBB:** set `IMGBB_API_KEY` for CDN avatars.

---

## Notes & disclaimer

This is an academic full-stack demonstration project. It is not a clinical system of record. The AI assistant provides general navigation guidance only and never diagnoses or prescribes. In a medical emergency, call the hospital emergency line immediately.
