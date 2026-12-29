# ExamMate V1 REST contract

Base URL http://localhost:5000/api/v1 (configurable API_PREFIX). JSON responses:
    {"success":true,"data":{}}
    {"success":false,"error":{"code":"VALIDATION","message":"Invalid request","details":[...]}}

Bearer JWT for authenticated routes. Admin JWT is distinct from student JWT. All IDs are positive numeric IDs; exam_id identifies one configured class + stage. Use integer amounts in paise (29900 = INR 299). Date/time must include timezone. Pagination query page (1), limit (25, max 100), search (where documented).

## Public and authentication

| Method | Path | Body / result |
|---|---|---|
| GET | /public/config | OTP/payment mode, exam rules, currency |
| GET | /public/classes | Active dynamic class dropdown |
| GET | /public/stages | Four active stages |
| GET | /public/support | Public support settings |
| GET | /public/certificates/verify/:code | Verify certificate, without student identity |
| POST | /auth/otp/send | mobile, purpose register or login |
| POST | /auth/register | Verified registration and token |
| POST | /auth/login | mobile, challenge_id, otp; returns token + profile |
| POST | /auth/admin/login | email, password; returns admin token + profile |
| POST | /auth/logout | Student; invalidates JWT version |
| POST | /auth/admin/logout | Admin; invalidates JWT version |

Example registration:

    POST /auth/otp/send
    {"mobile":"9876543210","purpose":"register"}

Response: challenge_id (UUID), expires_in, demo_otp only in demo.

    POST /auth/register
    {
      "name":"Student Name",
      "mobile":"9876543210",
      "challenge_id":"REPLACE_WITH_RETURNED_UUID",
      "otp":"123456",
      "class_id":1,
      "relation_type":"Father",
      "relation_mobile":"9876543211",
      "institute_name":"Example School",
      "consent":true
    }

No branch. Mobile normalizes +91 or Indian 10-digit. Admin-configured active class required. Login OTP is independent of registration OTP.

## Student

| Method | Path | Function |
|---|---|---|
| GET | /student/dashboard | Student, stats, upcoming paid exams |
| GET | /student/profile | Profile |
| PATCH | /student/profile | name, relation_type, relation_mobile, institute_name; class and mobile cannot change |
| GET | /student/examinations | Configured exams with subscriptions, dates, can_start, can_subscribe, can_resume |
| GET | /student/subscriptions | Paid subscriptions and stage dates |
| GET | /student/payments | Payment history |
| POST | /student/payments/orders | exam_id, server-derived fee |
| POST | /student/payments/demo-confirm | payment_id; demo only |
| POST | /student/payments/verify | razorpay_order_id, razorpay_payment_id, razorpay_signature |
| GET | /student/payments/:id/receipt | PDF (payment ID); ?download=1 attachment |
| POST | /student/attempts/start | exam_id, accept_rules=true |
| GET | /student/attempts | Attempt history |
| GET | /student/attempts/:id | Authoritative state, current question only |
| POST | /student/attempts/:id/actions | Answer, skip, navigate, submit, violation |
| GET | /student/results | Submitted attempts; unpublished scores/ranks/IDs are null |
| GET | /student/results/:id | Published result and detailed answer review (result ID) |
| GET | /student/results/:id/pdf | Printable result and answer review PDF |
| GET | /student/leaderboard/:id | Published class/stage leaderboard (exam ID), page/limit |
| GET | /student/leaderboard/overall | Class aggregate after four published stages |
| GET | /student/awards | Earned certificates and reward records |
| GET | /student/awards/:id/certificate | PDF certificate (award ID) |
| GET | /student/support | Own support tickets |
| POST | /student/support | subject, message |

Payment request: {"exam_id":1}; returns id (payment ID), order_id, provider, amount, currency, status, receipt_code, key_id (live only).
Demo confirm: {"payment_id":1}. Payment receipt only for paid/refunded records.

Start: {"exam_id":1,"accept_rules":true}. Returns attempt_id, exam_id, state, server_time, started_at, deadline_at, overall_remaining_ms, violation_count, palette, answered_count, total_questions, question (position, subject, text, options [{key,text}], remaining_ms).

Actions (POST /student/attempts/:id/actions):
- {"type":"answer","position":1,"option":"B"} — permanent lock then advance.
- {"type":"skip","position":2} — preserve cumulative remaining time.
- {"type":"navigate","position":2} — only unanswered and unexpired.
- {"type":"submit","confirm":true} — final submission.
- {"type":"violation","event_type":"tab_hidden","detail":"Optional non-sensitive information"} — log client event. Allowed categories listed in FRONTEND.md.

Stale/expired action returns 200 with fresh authoritative state and action_error. No correct answer or other question text before publication. 402 for unpaid exam, 409 for attempts outside window, session mismatch or insufficient bank.

## Admin

Every module requires its matching permission. Superadmin has full access; staff permissions configured by superadmin. List endpoints page/limit support optional filters in table below.

| Method | Path | Function / permission |
|---|---|---|
| GET | /admin/me | Current admin profile |
| GET | /admin/dashboard | Dashboard counts, stage stats / dashboard |
| GET | /admin/students | Filter class_id, search / students |
| GET | /admin/students/:id | Student profile/subscriptions/exams |
| PATCH | /admin/students/:id | Allowed profile fields, active, class_id (only before payments) |
| GET POST | /admin/classes | List/create / classes |
| PATCH | /admin/classes/:id | Edit/deactivate class |
| GET POST | /admin/subjects | Filter class_id; list/create / subjects |
| PATCH | /admin/subjects/:id | Edit/deactivate subject |
| GET POST | /admin/topics | Filter subject_id; list/create / topics |
| PATCH | /admin/topics/:id | Edit/deactivate topic |
| GET POST | /admin/stages | Four stage catalog / stages |
| PATCH | /admin/stages/:id | Edit/deactivate stage |
| GET POST | /admin/questions | List/create / questions; search, class_id, subject_id, stage_id, topic_id, active |
| GET PATCH DELETE | /admin/questions/:id | View/edit/deactivate question |
| GET | /admin/questions/template | Download Excel template |
| POST | /admin/questions/import | Multipart XLSX/CSV upload, preview then commit |
| GET | /admin/questions/export | Excel export, class_id, subject_id, stage_id required |
| GET POST | /admin/exams | List/create, class_id, stage_id, search / exams |
| GET PATCH | /admin/exams/:id | Exam config/distribution; extend close dates after payment order |
| GET | /admin/monitoring | Live/finished attempts: student_id, exam_id, state / monitoring |
| GET | /admin/monitoring/:id | Attempt progress + violations |
| GET | /admin/subscriptions | student_id, exam_id, status / subscriptions |
| PATCH | /admin/subscriptions/:id | status active/revoked, paid requirement |
| GET | /admin/payments | student_id, exam_id, status / payments |
| GET | /admin/results | student_id, exam_id, unpublished admin evaluation / results |
| GET | /admin/results/:id | Admin detail and answer review (result ID) |
| POST | /admin/results/:id/publish | Publish ALL results for exam ID (only after closes) |
| GET | /admin/leaderboard/:id | Published exam ID / leaderboard |
| GET POST | /admin/reward-rules | exam_id, configure certificates/rewards / certificates |
| PATCH | /admin/reward-rules/:id | Edit rule before publication |
| GET | /admin/awards | result_id, certificate/award list |
| GET | /admin/sms/logs | event, status / sms |
| POST | /admin/sms/logs/:id/retry | Retry failed/queued notification |
| GET | /admin/sms/templates | Template list |
| PATCH | /admin/sms/templates/:event | template, enabled |
| GET | /admin/reports | Class, exam, monthly paid revenue metrics / reports |
| GET | /admin/reports/results.csv | exam_id, spreadsheet-safe CSV |
| GET POST | /admin/users | List/create staff / admins |
| PATCH | /admin/users/:id | name,email,password,permissions,active; superadmin only |
| GET | /admin/permissions | Permission keys |
| GET | /admin/settings | Settings and provider modes / settings |
| PATCH | /admin/settings/:key | {"value": ...} |
| GET | /admin/support | student_id,status / support |
| PATCH | /admin/support/:id | status=open/resolved, response |
| GET | /admin/audit | admin_id,entity / audit |

Catalog payloads:
- Class: {"name":"Class 6","sort_order":1,"active":true}
- Stage: {"name":"Stage 1","sort_order":1,"active":true} (four seeded; sort order 1–4)
- Subject: {"class_id":1,"name":"English","active":true}
- Topic: {"subject_id":1,"name":"Grammar","active":true}

Question:
    {
      "class_id":1, "subject_id":1, "stage_id":1, "topic_id":null,
      "question":"Choose the plural of Child.",
      "options":["Childs","Children","Childes","Childrens"],
      "correct_option":"B",
      "explanation":"Children is an irregular plural.",
      "difficulty":"Easy","active":true
    }

Four distinct options, correct_option A/B/C/D. Deletion deactivates to preserve snapshots. Upload Excel multipart fields: class_id, subject_id, stage_id, commit (false preview, true import), file. Required headers: Question, Option A, Option B, Option C, Option D, Correct Option, Answer Explanation. Optional Topic (existing active subject topic), Difficulty (Easy/Medium/Hard). Commit inserts only valid, nonduplicate rows, returns invalid/duplicate row descriptions. Preview sample 10 rows. File max 8 MB, 10,000 rows. Do not use formulas.

Exam:
    {
      "class_id":1,"stage_id":1,"title":"Class 6 Stage 1 Talent Test",
      "fee_paise":29900,
      "subscription_opens":"2027-01-01T00:00:00+05:30",
      "subscription_closes":"2027-01-20T20:00:00+05:30",
      "exam_opens":"2027-01-11T00:00:00+05:30",
      "exam_closes":"2027-01-20T23:59:59+05:30",
      "total_questions":30,"duration_seconds":900,"question_seconds":30,
      "marks_per_question":1,"negative_marks":0,"pass_percentage":40,
      "violation_limit":0,"prerequisite":"none","status":"active",
      "distribution":[
        {"subject_id":1,"question_count":5},
        {"subject_id":2,"question_count":5},
        {"subject_id":3,"question_count":5},
        {"subject_id":4,"question_count":5},
        {"subject_id":5,"question_count":5},
        {"subject_id":6,"question_count":5}
      ]
    }

Use actual IDs from admin catalog. Unique subject quotas total exactly 30; active status requires enough active questions from every subject. Status draft/active/archived. Prerequisite none/completed/qualified; qualified requires published passing result in prior configured stage. Violation limit 0 = logs only. New attempt ends at min(start+900 seconds, exam close). Dates are UTC internally. Fee/scoring/quotas fixed after first order; close dates may be extended before publication only.

Reward rule:
    {"exam_id":1,"title":"Merit Certificate","max_rank":10,"requires_pass":true,"certificate":true,"reward_description":"Medal"}

max_rank=null qualifies all, requires_pass=true limits to passing students. Reward descriptions may describe cash/physical awards; no payout automation.

Settings keys: notify_guardian (boolean), support_email (email), support_phone (valid Indian mobile), platform_name. Staff creation body: name, email, password (12+ characters), permissions array (GET /admin/permissions). Password hashes excluded from responses.

## Webhook

POST /webhooks/razorpay, raw JSON with X-Razorpay-Signature and optional X-Razorpay-Event-Id headers. Live only. No bearer token. Signature and stored-order integrity are mandatory. See INTEGRATIONS.md.
