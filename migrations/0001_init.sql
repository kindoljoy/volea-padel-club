-- Volea Padel Club: initial schema (D1 / SQLite). Money = integer rupiah,
-- dates = 'YYYY-MM-DD' (WIB), timestamps = epoch ms.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('customer','staff','manager')),
  password_hash TEXT,
  totp_secret TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE courts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('panoramic','outdoor')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','maintenance')),
  sort INTEGER NOT NULL
);

CREATE TABLE price_rules (
  court_type TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('regular','peak')),
  price_per_hour INTEGER NOT NULL,
  PRIMARY KEY (court_type, kind)
);

CREATE TABLE holidays (date TEXT PRIMARY KEY, name TEXT NOT NULL);

CREATE TABLE bookings (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  user_id TEXT REFERENCES users(id),
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  court_id INTEGER NOT NULL REFERENCES courts(id),
  date TEXT NOT NULL,
  start_hour INTEGER NOT NULL,
  duration_min INTEGER NOT NULL CHECK (duration_min IN (60,90,120)),
  rackets INTEGER NOT NULL DEFAULT 0 CHECK (rackets BETWEEN 0 AND 4),
  court_total INTEGER NOT NULL,
  racket_total INTEGER NOT NULL,
  subtotal INTEGER NOT NULL,
  service_fee INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('hold','paid','checked_in','expired','cancelled','refunded','no_show')),
  hold_until INTEGER,
  checked_in_at INTEGER,
  created_at INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online','walkin')),
  method TEXT,
  rescheduled INTEGER NOT NULL DEFAULT 0,
  affected_by_maintenance INTEGER NOT NULL DEFAULT 0,
  open_match_filled INTEGER,
  open_match_level TEXT
);
CREATE INDEX bookings_date ON bookings (date);
CREATE INDEX bookings_user ON bookings (user_id);
CREATE INDEX bookings_status ON bookings (status);

CREATE TABLE blocks (
  id TEXT PRIMARY KEY,
  court_id INTEGER NOT NULL REFERENCES courts(id),
  date TEXT NOT NULL,
  hour INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- One row per occupied court-hour. The UNIQUE constraint is what prevents
-- double booking: a conflicting insert fails and the whole batch rolls back.
CREATE TABLE booking_slots (
  court_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  hour INTEGER NOT NULL,
  booking_id TEXT REFERENCES bookings(id) ON DELETE CASCADE,
  block_id TEXT REFERENCES blocks(id) ON DELETE CASCADE,
  UNIQUE (court_id, date, hour),
  CHECK ((booking_id IS NULL) <> (block_id IS NULL))
);
CREATE INDEX booking_slots_booking ON booking_slots (booking_id);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  order_id TEXT NOT NULL UNIQUE,
  method TEXT NOT NULL,
  gross INTEGER NOT NULL,
  gateway_fee INTEGER NOT NULL DEFAULT 0,
  net INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('pending','paid','failed','expired','refunded','partial_refund')),
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  va_number TEXT,
  qr_string TEXT
);
CREATE INDEX payments_booking ON payments (booking_id);
CREATE INDEX payments_paid_at ON payments (paid_at);

CREATE TABLE refunds (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES payments(id),
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  processed_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'done',
  created_at INTEGER NOT NULL
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  user_name TEXT NOT NULL,
  action TEXT NOT NULL,
  object TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX audit_logs_created ON audit_logs (created_at);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('customer','admin','admin_2fa')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE otp_codes (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
