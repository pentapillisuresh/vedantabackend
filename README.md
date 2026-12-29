# ExamMate — Backend API

Phase 1: Node.js + Express + MySQL 8, MVC (models, controllers, routes) and transactional services. Designed for the upcoming Next.js JSX + Tailwind student website and React JSX + Tailwind admin dashboard. Neither frontend is included in this backend archive.

## Features
- Class 6 through Intermediate registrations, configurable classes, mobile OTP, guardian relationship and mobile, institute name. No branch field.
- Four stages, class/stage configurations, independent fees, subscription and examination windows.
- JWT sessions, one paid subscription and one attempt per exam.
- Demo OTP/payment in development only; real provider interfaces implemented.
- Excel XLSX/CSV preview and import, validation, question bank editing/deactivation, worksheet template and export.
- 30 randomly selected and shuffled questions with configured subject quotas; shuffled options and immutable snapshots.
- 15-minute overall server timer, cumulative 30 seconds per question, one visible question, irreversible confirmed answers, skip/revisit using remaining time, auto advance and submit.
- Automatic evaluation; no marks/correct answers/explanations for students until admin publishes after window closes.
- Class/stage rankings, aggregate leaderboard after all four results, subject-wise results, PDF receipt/results/certificates, QR verification, configurable reward rules.
- Persistent real SMS outbox, retries, configurable templates, optional guardian notifications and reminders.
- Admin permissions, audit logs, monitoring, payments/subscriptions, reports and CSV export, support tickets.

## 1. Setup

Requirements: Node.js 20+ (22 or 24 recommended), npm, MySQL 8.0+ / 8.4. Docker Compose optional. MySQL is required even in demo mode.

Extract archive, open a terminal in exam-mate-backend:

    npm ci
    cp .env.example .env

Windows PowerShell: Copy-Item .env.example .env

Edit .env. Generate two different secrets of at least 32 characters:

    node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

Run twice, use values for JWT_SECRET and OTP_SECRET. Change default credentials before exposing the API.

## 2. Database

Option A: start bundled local MySQL 8.4:

    docker compose up -d db
    docker compose ps

Wait for DB to be healthy. Development credentials match .env.example.

Option B: use existing MySQL instance. As a database administrator, run:

    CREATE DATABASE exammate CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    CREATE USER 'exammate'@'localhost' IDENTIFIED BY 'YOUR_STRONG_PASSWORD';
    GRANT ALL PRIVILEGES ON exammate.* TO 'exammate'@'localhost';

Set DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD accordingly. Apply schema and seed:

    npm run db:migrate
    npm run db:seed
    npm run dev

Use npm start for non-watch mode.

REST API: http://localhost:5000/api/v1
Health check: http://localhost:5000/health

Default local development settings (change before exposing):
- Student demo OTP: 123456, returned only in development demo response.
- Admin email/password: admin@example.com / ChangeThisLocalPassword123! (only if using unchanged .env.example).
- Demo payment does not deduct funds. Receipts explicitly identify demo payment.
- Other SMS remains real integration. Empty SMS_ENDPOINT keeps notification messages genuinely queued, not fake sent.

## 3. First admin workflow

1. Login using seeded admin. Get class/stage IDs. Configure active subjects and topics. Classes 6–10 have starting school subjects; Intermediate subjects/groups must be configured based on your syllabus. Admin can add classes (including distinct Intermediate groups if desired).
2. Download Excel template, fill it with actual questions, upload for one class + subject + stage. Preview validates; commit inserts valid rows and reports rejected/duplicate rows. Repeat per subject and stage, e.g. 1,000 questions each.
3. Create exam configuration per class and stage; enter fee in paise, subscription opening/closing dates, exam opening/closing dates, exactly 30 subject-distributed questions and grading options.
4. Activate only if the bank has enough questions. Configure rewards/certificates before publication.
5. Students register, pay for each stage, and take exam once within its date window.
6. After window closure, admin publishes evaluated results. Students can view scores, rank, question-answer explanations, PDF and awards.

Seed does not create fake students, results, subscriptions, or exam content.

## 4. Files

- src/app.js, src/server.js — API, middleware, startup, worker
- src/config — environment validation, MySQL connection
- src/controllers, src/models, src/routes — MVC modules
- src/services — timing, evaluation, payments, Excel, PDF, SMS, results, worker
- src/middleware, src/utils — auth, errors, validation, crypto
- sql/001_schema.sql — MySQL relational schema
- scripts/migrate.js, seed.js, rotate-admin.js, check.js
- tests — automated unit/HTTP and optional MySQL integration tests
- docs/API.md — endpoint and payload contracts
- docs/FRONTEND.md — student and admin client integration
- docs/INTEGRATIONS.md — Razorpay and SMS adapter configuration
- docs/question-upload-template.xlsx — question upload sample
- docs/ExamMate.postman_collection.json — importable API requests

## 5. Verification

    npm test
    npm run check

Full integration flow: create a dedicated disposable database with a name ending _test, configure environment with this name and demo OTP/payment, migrate/seed, then run:

    RUN_DB_INTEGRATION=1 npm run test:integration

PowerShell: $env:RUN_DB_INTEGRATION="1"; npm run test:integration

The integration test creates test-only classes/questions/students/payments, adjusts test exam closing time, verifies receipt, published results and certificates. Do not run it against a real student database.

The delivered implementation passed dependency installation, JavaScript syntax checks and 13 unit/HTTP tests. A live MySQL end-to-end test could not run in the delivery workspace because MySQL and required libaio runtime are unavailable. The full integration test is included. Provider credentials were not supplied, so real OTP, Razorpay and SMS still require credential configuration and staging verification.

## 6. Production boundaries

- Use HTTPS, production secrets, secure DB network/accounts/encrypted backups, CORS restricted to your origins. Demo modes refused in production.
- Normal browser does not guarantee keyboard, DevTools or OS shortcut blocking. Backend handles authoritative timing, sealed answers, session binding and violation logging. The future student frontend must add best-effort fullscreen/keyboard restrictions. Use managed devices or secure exam browser for strict proctoring.
- SMS adapter has real HTTP integration, but requires actual provider contract and registered templates. "Sent" indicates provider acceptance, not verified handset delivery. Provider-specific DLT/receipt integration requires vendor selection.
- Students are minors. Implement suitable parental consent and privacy process, data retention and access policies before collecting real data. Never publish mobile numbers in leaderboards.
- This is backend source, not deployed service. No production security audit or load test yet. Use HTTPS reverse proxy, test simultaneous exam load, and adopt distributed rate limiting / separate workers for multi-instance production.
- Dates stored UTC. Send ISO 8601 timezone (e.g. 2027-01-11T00:00:00+05:30); receipts display IST.
- Fee, scoring and distribution freeze after a payment order exists. Closing dates can be extended before publication; existing attempts do not receive extended clocks. Lost active-session JWT requires support; logout/login blocked while an exam runs.
- PDFs use standard fonts. Embed and test a suitable Unicode font for Telugu/Hindi names and question text.
- Cash/physical rewards are recorded and shown; payout/shipping is not automated.
