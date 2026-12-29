# Frontend integration contract

Student: Next.js App Router with JSX and Tailwind. Admin: standalone React + JSX + Tailwind. API base /api/v1. Both future frontends should use an original premium blue/white professional design following your reference.

## Registration and dashboard
GET /public/classes to populate active classes. Fields: student name, mobile, class, relationship type (Father/Mother/Guardian/Other), relation mobile, institute name, consent. No branch. POST /auth/otp/send (purpose register), then /auth/register with fields and challenge_id + OTP. For subsequent login use purpose login and /auth/login. Demo mode only returns demo OTP.

Student sidebar mapping: Dashboard /student/dashboard; My Profile /student/profile; Available Examinations and Upcoming Examination /student/examinations + /public/stages; My Subscriptions /student/subscriptions; Payment History /student/payments; Start Examination /student/attempts/start; Previous Examination Results /student/results; Certificates and Rewards /student/awards; Leaderboard /student/leaderboard/:examId and /overall; Help and Support /student/support; Logout /auth/logout.

Admin menu maps to resources in API.md. Provide paginated search and class/subject/stage filters, Excel preview and commit, date windows, fee configuration, monitoring and publish controls.

## Payment
Use /public/config to choose demo or live. Demo checkout is clearly labeled. Use Razorpay checkout in live mode. Never unlock subscription from browser payment success alone. After verified capture, show payment receipt and print. Fetch authenticated PDF using Bearer token, create a Blob object URL to preview/print/download and revoke later. Same method for result and certificate PDF.

## Exam interface
- Accept instructions, POST /student/attempts/start with exam_id and accept_rules=true.
- Show only response.question (position, subject, text, four keys A/B/C/D, remaining_ms), never batch questions.
- Display deadline and question countdown based on server_time and deadline_at; sync by GET /student/attempts/:id every 2–5 seconds and before action. Avoid overlapping requests.
- Confirm answer via type answer, exact position and option key. Accepted answer locks and automatically moves to next eligible. Stale request yields action_error with fresh state. Use skip/navigate for unanswered with remaining time.
- Palette: unvisited/current/skipped/answered/expired. Answered/expired cannot be reanswered. Skip doesn't reset timer; server consumes time while offline and automatically progresses. 15-minute deadline never resets and is capped at scheduled exam close.
- POST submit with confirm=true; confirm unanswered count. State submitted/timed_out/violation shows submission summary only. Poll results for publication.
- Preserve same JWT and attempt ID after refresh, resume via GET. Do not attempt new OTP login while exam runs. Never include JWT in URLs. Never store correct answers in client.
- Backend logs violation actions (tab_hidden, fullscreen_exit, keyboard_shortcut, copy, paste, context_menu, external_window, connection_lost). Frontend implement best-effort fullscreen, visibilitychange, keydown and copy/contextmenu restrictions; use accessibility-conscious exceptions and warnings. Do not spam false events. System cannot truly block OS keyboard or DevTools. Config threshold 0 means log only; positive threshold auto-submits. Admin monitoring via /admin/monitoring.

## Date and results
Transmit explicit time zone; display IST by default. Stage subscriptions separate. Exam windows and subscription windows independent. Show scheduled, open, closed/expired and completed state based on actual API time/status.

After closure, admin POST /admin/results/:examId/publish. No correct answers before publication. Stage leaderboard masked names, no mobile. Certificate QR points to YOUR_WEBSITE/certificates/verify/:code; build public route that fetches /public/certificates/verify/:code and displays validity, award, class and issue date without student contact info.
