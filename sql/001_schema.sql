CREATE TABLE IF NOT EXISTS classes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL UNIQUE,
 sort_order INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE TABLE IF NOT EXISTS stages (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL UNIQUE,
 sort_order INT NOT NULL UNIQUE, active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS subjects (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, class_id BIGINT UNSIGNED NOT NULL,
 name VARCHAR(100) NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
 UNIQUE KEY uq_subject(class_id,name), FOREIGN KEY(class_id) REFERENCES classes(id)
);
CREATE TABLE IF NOT EXISTS topics (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, subject_id BIGINT UNSIGNED NOT NULL,
 name VARCHAR(150) NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
 UNIQUE KEY uq_topic(subject_id,name), FOREIGN KEY(subject_id) REFERENCES subjects(id)
);
CREATE TABLE IF NOT EXISTS students (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, student_code VARCHAR(32) NOT NULL UNIQUE,
 name VARCHAR(150) NOT NULL, mobile VARCHAR(16) NOT NULL UNIQUE, class_id BIGINT UNSIGNED NOT NULL,
 relation_type ENUM('Father','Mother','Guardian','Other') NOT NULL, relation_mobile VARCHAR(16) NOT NULL,
 institute_name VARCHAR(200) NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
 token_version INT NOT NULL DEFAULT 0, verified_at DATETIME(3) NOT NULL, consent_at DATETIME(3) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(class_id) REFERENCES classes(id)
);
CREATE TABLE IF NOT EXISTS otp_challenges (
 id CHAR(36) PRIMARY KEY, mobile VARCHAR(16) NOT NULL, purpose ENUM('register','login') NOT NULL,
 code_hash CHAR(64) NOT NULL, expires_at DATETIME(3) NOT NULL, attempts INT NOT NULL DEFAULT 0,
 consumed_at DATETIME(3), created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX idx_otp(mobile,purpose,created_at)
);
CREATE TABLE IF NOT EXISTS admins (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(150) NOT NULL, email VARCHAR(254) NOT NULL UNIQUE,
 password_hash VARCHAR(255) NOT NULL, role ENUM('superadmin','staff') NOT NULL DEFAULT 'staff',
 permissions JSON NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE, token_version INT NOT NULL DEFAULT 0,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
CREATE TABLE IF NOT EXISTS questions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, class_id BIGINT UNSIGNED NOT NULL,
 subject_id BIGINT UNSIGNED NOT NULL, stage_id BIGINT UNSIGNED NOT NULL, topic_id BIGINT UNSIGNED NULL,
 question TEXT NOT NULL, options JSON NOT NULL, correct_index TINYINT UNSIGNED NOT NULL,
 explanation TEXT NOT NULL, difficulty ENUM('Easy','Medium','Hard') NOT NULL DEFAULT 'Medium',
 content_hash CHAR(64) NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_question(class_id,subject_id,stage_id,content_hash),
 INDEX idx_bank(class_id,stage_id,subject_id,active),
 FOREIGN KEY(class_id) REFERENCES classes(id), FOREIGN KEY(subject_id) REFERENCES subjects(id),
 FOREIGN KEY(stage_id) REFERENCES stages(id), FOREIGN KEY(topic_id) REFERENCES topics(id),
 CHECK(correct_index<4)
);
CREATE TABLE IF NOT EXISTS exams (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, class_id BIGINT UNSIGNED NOT NULL, stage_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(200) NOT NULL, fee_paise INT UNSIGNED NOT NULL,
 subscription_opens DATETIME(3) NOT NULL, subscription_closes DATETIME(3) NOT NULL,
 exam_opens DATETIME(3) NOT NULL, exam_closes DATETIME(3) NOT NULL,
 total_questions INT NOT NULL DEFAULT 30, duration_seconds INT NOT NULL DEFAULT 900, question_seconds INT NOT NULL DEFAULT 30,
 marks_per_question DECIMAL(8,2) NOT NULL DEFAULT 1, negative_marks DECIMAL(8,2) NOT NULL DEFAULT 0,
 pass_percentage DECIMAL(5,2) NOT NULL DEFAULT 40, violation_limit INT NOT NULL DEFAULT 0,
 prerequisite ENUM('none','completed','qualified') NOT NULL DEFAULT 'none',
 status ENUM('draft','active','archived') NOT NULL DEFAULT 'draft',
 published_at DATETIME(3), created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_exam(class_id,stage_id),
 FOREIGN KEY(class_id) REFERENCES classes(id), FOREIGN KEY(stage_id) REFERENCES stages(id),
 CHECK(total_questions=30 AND duration_seconds=900 AND question_seconds=30),
 CHECK(fee_paise>0 AND marks_per_question>0 AND negative_marks>=0 AND pass_percentage BETWEEN 0 AND 100),
 CHECK(subscription_opens<subscription_closes AND exam_opens<exam_closes AND subscription_closes<=exam_closes)
);
CREATE TABLE IF NOT EXISTS exam_distribution (
 exam_id BIGINT UNSIGNED NOT NULL, subject_id BIGINT UNSIGNED NOT NULL, question_count INT NOT NULL,
 PRIMARY KEY(exam_id,subject_id), FOREIGN KEY(exam_id) REFERENCES exams(id) ON DELETE CASCADE,
 FOREIGN KEY(subject_id) REFERENCES subjects(id), CHECK(question_count BETWEEN 1 AND 30)
);
CREATE TABLE IF NOT EXISTS payments (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, student_id BIGINT UNSIGNED NOT NULL, exam_id BIGINT UNSIGNED NOT NULL,
 receipt_code VARCHAR(48) NOT NULL UNIQUE, provider ENUM('demo','razorpay') NOT NULL,
 provider_order_id VARCHAR(100) UNIQUE, provider_payment_id VARCHAR(100) UNIQUE,
 amount_paise INT UNSIGNED NOT NULL, currency CHAR(3) NOT NULL DEFAULT 'INR',
 status ENUM('pending','paid','failed','refunded') NOT NULL DEFAULT 'pending',
 paid_at DATETIME(3), created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_student_order(student_id,exam_id),
 FOREIGN KEY(student_id) REFERENCES students(id), FOREIGN KEY(exam_id) REFERENCES exams(id)
);
CREATE TABLE IF NOT EXISTS subscriptions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, student_id BIGINT UNSIGNED NOT NULL, exam_id BIGINT UNSIGNED NOT NULL,
 payment_id BIGINT UNSIGNED NOT NULL UNIQUE, status ENUM('active','revoked') NOT NULL DEFAULT 'active',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_subscription(student_id,exam_id), FOREIGN KEY(student_id) REFERENCES students(id),
 FOREIGN KEY(exam_id) REFERENCES exams(id), FOREIGN KEY(payment_id) REFERENCES payments(id)
);
CREATE TABLE IF NOT EXISTS attempts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, student_id BIGINT UNSIGNED NOT NULL, exam_id BIGINT UNSIGNED NOT NULL,
 subscription_id BIGINT UNSIGNED NOT NULL, session_id CHAR(36) NOT NULL,
 state ENUM('in_progress','submitted','timed_out','violation') NOT NULL DEFAULT 'in_progress',
 current_position INT NULL, started_at DATETIME(3) NOT NULL, deadline_at DATETIME(3) NOT NULL,
 cursor_at DATETIME(3) NOT NULL, finished_at DATETIME(3), violation_count INT NOT NULL DEFAULT 0,
 UNIQUE KEY uq_attempt(student_id,exam_id), INDEX idx_due(state,deadline_at),
 FOREIGN KEY(student_id) REFERENCES students(id), FOREIGN KEY(exam_id) REFERENCES exams(id),
 FOREIGN KEY(subscription_id) REFERENCES subscriptions(id)
);
CREATE TABLE IF NOT EXISTS attempt_questions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, attempt_id BIGINT UNSIGNED NOT NULL,
 position INT NOT NULL, question_id BIGINT UNSIGNED NOT NULL, subject_id BIGINT UNSIGNED NOT NULL,
 subject_name VARCHAR(100) NOT NULL, question TEXT NOT NULL, options JSON NOT NULL,
 correct_index TINYINT UNSIGNED NOT NULL, explanation TEXT NOT NULL,
 remaining_ms INT NOT NULL DEFAULT 30000, selected_index TINYINT UNSIGNED NULL,
 visited BOOLEAN NOT NULL DEFAULT FALSE, locked_at DATETIME(3), expired BOOLEAN NOT NULL DEFAULT FALSE,
 UNIQUE KEY uq_position(attempt_id,position), UNIQUE KEY uq_attempt_question(attempt_id,question_id),
 FOREIGN KEY(attempt_id) REFERENCES attempts(id), FOREIGN KEY(question_id) REFERENCES questions(id),
 FOREIGN KEY(subject_id) REFERENCES subjects(id)
);
CREATE TABLE IF NOT EXISTS results (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, attempt_id BIGINT UNSIGNED NOT NULL UNIQUE,
 student_id BIGINT UNSIGNED NOT NULL, exam_id BIGINT UNSIGNED NOT NULL,
 correct_count INT NOT NULL, wrong_count INT NOT NULL, skipped_count INT NOT NULL,
 score DECIMAL(10,2) NOT NULL, max_score DECIMAL(10,2) NOT NULL, percentage DECIMAL(8,2) NOT NULL,
 passed BOOLEAN NOT NULL, elapsed_seconds INT NOT NULL, subject_breakdown JSON NOT NULL,
 ranking INT NULL, published_at DATETIME(3), created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX idx_ranking(exam_id,score,elapsed_seconds),
 FOREIGN KEY(attempt_id) REFERENCES attempts(id), FOREIGN KEY(student_id) REFERENCES students(id),
 FOREIGN KEY(exam_id) REFERENCES exams(id)
);
CREATE TABLE IF NOT EXISTS violations (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, attempt_id BIGINT UNSIGNED NOT NULL,
 event_type VARCHAR(50) NOT NULL, detail VARCHAR(500), created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(attempt_id) REFERENCES attempts(id)
);
CREATE TABLE IF NOT EXISTS reward_rules (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, exam_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(150) NOT NULL, max_rank INT NULL, requires_pass BOOLEAN NOT NULL DEFAULT FALSE,
 certificate BOOLEAN NOT NULL DEFAULT TRUE, reward_description VARCHAR(500),
 FOREIGN KEY(exam_id) REFERENCES exams(id)
);
CREATE TABLE IF NOT EXISTS awards (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, result_id BIGINT UNSIGNED NOT NULL,
 rule_id BIGINT UNSIGNED NOT NULL, certificate_code VARCHAR(64) UNIQUE,
 title VARCHAR(150) NOT NULL, reward_description VARCHAR(500), issued_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_award(result_id,rule_id), FOREIGN KEY(result_id) REFERENCES results(id),
 FOREIGN KEY(rule_id) REFERENCES reward_rules(id)
);
CREATE TABLE IF NOT EXISTS sms_templates (
 event VARCHAR(50) PRIMARY KEY, template TEXT NOT NULL, enabled BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS sms_outbox (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, event VARCHAR(50) NOT NULL, mobile VARCHAR(16) NOT NULL,
 message TEXT NOT NULL, dedupe_key VARCHAR(150) NOT NULL UNIQUE,
 status ENUM('queued','sending','sent','failed') NOT NULL DEFAULT 'queued',
 attempts INT NOT NULL DEFAULT 0, next_attempt_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 provider_id VARCHAR(255), last_error VARCHAR(500), created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 sent_at DATETIME(3), INDEX idx_sms(status,next_attempt_at)
);
CREATE TABLE IF NOT EXISTS support_tickets (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, student_id BIGINT UNSIGNED NOT NULL, subject VARCHAR(200) NOT NULL,
 message TEXT NOT NULL, status ENUM('open','resolved') NOT NULL DEFAULT 'open', response TEXT,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 FOREIGN KEY(student_id) REFERENCES students(id)
);
CREATE TABLE IF NOT EXISTS settings (
 setting_key VARCHAR(100) PRIMARY KEY, value JSON NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_logs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, admin_id BIGINT UNSIGNED NULL,
 action VARCHAR(100) NOT NULL, entity VARCHAR(100) NOT NULL, entity_id VARCHAR(100),
 details JSON, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(admin_id) REFERENCES admins(id)
);
CREATE TABLE IF NOT EXISTS webhook_events (
 event_id VARCHAR(150) PRIMARY KEY, received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);
