-- LoopCasts database schema (replaces orders 2026.xlsx and the invoice register).
-- Load with:  ddev mysql < db/schema.sql
-- Amounts are stored in cents (integers) so there are no rounding surprises.

-- Simulated payment provider. Shaped like Mollie's payment object on purpose
-- (id, status, amount, metadata, webhook URL), so the real provider can replace it later.
CREATE TABLE IF NOT EXISTS payments (
  id            VARCHAR(40)  NOT NULL PRIMARY KEY,            -- like tr_test_ab12cd34
  status        ENUM('open','paid','failed','canceled','expired') NOT NULL DEFAULT 'open',
  amount_cents  INT UNSIGNED NOT NULL,
  currency      CHAR(3)      NOT NULL DEFAULT 'EUR',
  description   VARCHAR(200) NOT NULL,
  metadata      TEXT         NOT NULL,                        -- JSON with the order form details
  webhook_url   VARCHAR(300) NOT NULL,
  redirect_url  VARCHAR(300) NOT NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at       DATETIME     NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- The order, written by n8n once a payment is confirmed as paid.
-- UNIQUE(payment_id): the same payment can never create two orders.
CREATE TABLE IF NOT EXISTS orders (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  payment_id       VARCHAR(40)  NOT NULL,
  plan             ENUM('monthly','yearly','team','single') NOT NULL,
  course           VARCHAR(100) NULL,                          -- only for single courses
  name             VARCHAR(120) NOT NULL,
  email            VARCHAR(190) NOT NULL,
  company          VARCHAR(160) NULL,
  vat_number       VARCHAR(20)  NULL,
  country          CHAR(2)      NOT NULL,
  amount_excl_cents INT UNSIGNED NOT NULL,
  vat_cents        INT UNSIGNED NOT NULL DEFAULT 0,
  vat_rule         ENUM('belgian_21','reverse_charge') NOT NULL,
  status           ENUM('paid','invoiced','account_pending','account_created','failed') NOT NULL DEFAULT 'paid',
  created_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_orders_payment (payment_id),
  KEY idx_orders_status (status),
  KEY idx_orders_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Gap-free invoice numbering. The number is handed out by the procedure create_invoice() below, inside one
-- transaction, so two people (or two workflows) can never get the same number, which is what went wrong in February.
CREATE TABLE IF NOT EXISTS invoice_counters (
  year         SMALLINT UNSIGNED NOT NULL PRIMARY KEY,
  last_number  INT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS invoices (
  invoice_number VARCHAR(12) NOT NULL PRIMARY KEY,             -- 2026-0001
  order_id       INT UNSIGNED NOT NULL,
  issued_on      DATE         NOT NULL,
  total_cents    INT UNSIGNED NOT NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_invoices_order (order_id),
  CONSTRAINT fk_invoices_order FOREIGN KEY (order_id) REFERENCES orders (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- When the invoice email was claimed for sending. The workflow claims it with one UPDATE ... WHERE emailed_at IS NULL,
-- so if the webhook arrives twice, only one run gets to send the email.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS emailed_at DATETIME NULL;
-- Which n8n run claimed the email. After claiming, a run reads the invoice back and sends only if its own
-- execution number is there (the Execute SQL node does not tell how many rows an UPDATE changed).
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS email_claim_execution INT UNSIGNED NULL;

-- Customers and staff who can log in. Passwords are bcrypt hashes (never MD5, never plain text).
-- A new member has no password yet (password_hash IS NULL) and gets a one-time link to set one.
-- Roles: member (default customer), staff (read + support approval), admin (full control). Admins are created via CLI only.
CREATE TABLE IF NOT EXISTS members (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email          VARCHAR(190) NOT NULL,                        -- always stored in lower case (or short dev login)
  name           VARCHAR(120) NOT NULL,
  role           ENUM('member','staff','admin') NOT NULL DEFAULT 'member',
  password_hash  VARCHAR(255) NULL,
  access_until   DATE NULL,                                    -- subscription end date; the members area enforces it
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at  DATETIME NULL,
  UNIQUE KEY uq_members_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE members ADD COLUMN IF NOT EXISTS role ENUM('member','staff','admin') NOT NULL DEFAULT 'member';
-- Tracks the expiry date we last reminded this member about, so the daily renewal workflow never emails twice for the same period.
ALTER TABLE members ADD COLUMN IF NOT EXISTS renewal_reminded_until DATE NULL;
ALTER TABLE members ADD COLUMN IF NOT EXISTS renewal_claim_execution INT UNSIGNED NULL;

-- One-time links to set or reset a password. Only a hash of the link's secret is stored, so a leaked
-- database cannot be used to take over accounts.
CREATE TABLE IF NOT EXISTS password_tokens (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  member_id   INT UNSIGNED NOT NULL,
  token_hash  CHAR(64) NOT NULL,
  purpose     ENUM('set','reset') NOT NULL,
  expires_at  DATETIME NOT NULL,
  used_at     DATETIME NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_token_hash (token_hash),
  KEY idx_tokens_member (member_id),
  CONSTRAINT fk_tokens_member FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Failed logins and password-reset requests, to slow down guessing.
CREATE TABLE IF NOT EXISTS login_attempts (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email         VARCHAR(200) NOT NULL,
  ip            VARCHAR(45)  NOT NULL,
  attempted_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_attempts_email (email, attempted_at),
  KEY idx_attempts_ip (ip, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Set once access has been granted for an order, so a repeated webhook never grants (or extends) access twice.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS access_granted_at DATETIME NULL;

-- Support tickets: emails from customers and requests made in the profile (cancel, delete my account).
-- The AI step fills category, language, draft_reply and needs_human; a person approves the draft in the admin panel.
CREATE TABLE IF NOT EXISTS tickets (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  source           ENUM('email','profile','web') NOT NULL,
  member_id        INT UNSIGNED NULL,
  from_email       VARCHAR(190) NOT NULL,
  subject          VARCHAR(200) NOT NULL,
  body             TEXT NOT NULL,
  received_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  category         ENUM('login_access','invoice_request','order_status','content_question','video_problem','team_seats',
                        'cancel_or_refund','idea_or_partnership','scam_or_spam','privacy_request','other') NOT NULL DEFAULT 'other',
  language         ENUM('nl','en','fr','other') NULL,
  needs_human      TINYINT(1) NOT NULL DEFAULT 1,
  confidence       DECIMAL(3,2) NULL,
  draft_reply      TEXT NULL,
  validation_note  VARCHAR(300) NULL,
  status           ENUM('new','needs_human','drafted','approved','sent','rejected','closed') NOT NULL DEFAULT 'new',
  handled_by       INT UNSIGNED NULL,
  handled_at       DATETIME NULL,
  KEY idx_tickets_status (status, received_at),
  KEY idx_tickets_member (member_id),
  CONSTRAINT fk_tickets_member FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE tickets MODIFY COLUMN source ENUM('email','profile','web') NOT NULL;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS triage_claim_execution INT UNSIGNED NULL;

-- Who did what, and when. Every admin action and every export of personal data is written here.
CREATE TABLE IF NOT EXISTS audit_log (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_id     INT UNSIGNED NULL,
  actor_email  VARCHAR(190) NOT NULL,
  action       VARCHAR(60) NOT NULL,
  target       VARCHAR(120) NULL,
  details      VARCHAR(500) NULL,
  ip           VARCHAR(45) NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- create_invoice(order_id, year): gives an order its invoice number, exactly once.
--  * locks the order row first, so two runs for the same order take turns (the second one just gets the same number back)
--  * locks the counter row of that year, so two different orders take turns (numbers are unique and have no gaps)
--  * if anything fails, everything is rolled back and the counter does not move
-- Returns one row: invoice_number. Reload this file at any time, CREATE OR REPLACE updates it.
DELIMITER //
CREATE OR REPLACE PROCEDURE create_invoice(IN p_order_id INT UNSIGNED, IN p_year SMALLINT UNSIGNED)
BEGIN
  DECLARE v_total  INT UNSIGNED DEFAULT NULL;
  DECLARE v_number VARCHAR(12)  DEFAULT NULL;
  DECLARE v_next   INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  -- Make sure the counter row of this year exists. This is its own instant step, before the transaction:
  -- creating it inside the transaction made two callers hold a read lock and both wait for a write lock (a deadlock).
  INSERT IGNORE INTO invoice_counters (year, last_number) VALUES (p_year, 0);

  -- READ COMMITTED: the default level takes "gap" locks on the invoices index during the existence check below, and
  -- two callers holding such locks then block each other's insert (a deadlock found by the stress test).
  SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
  START TRANSACTION;

  SELECT amount_excl_cents + vat_cents INTO v_total FROM orders WHERE id = p_order_id FOR UPDATE;
  IF v_total IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Order not found';
  END IF;

  SET v_number = (SELECT invoice_number FROM invoices WHERE order_id = p_order_id);
  IF v_number IS NULL THEN
    SELECT last_number + 1 INTO v_next FROM invoice_counters WHERE year = p_year FOR UPDATE;
    UPDATE invoice_counters SET last_number = v_next WHERE year = p_year;
    SET v_number = CONCAT(p_year, '-', LPAD(v_next, 4, '0'));
    INSERT INTO invoices (invoice_number, order_id, issued_on, total_cents)
      VALUES (v_number, p_order_id, CURDATE(), v_total);
    UPDATE orders SET status = 'invoiced' WHERE id = p_order_id AND status = 'paid';
  END IF;

  COMMIT;
  SELECT v_number AS invoice_number;
END//
DELIMITER ;