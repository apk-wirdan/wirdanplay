-- WirdanPlay — Skema Database Cloudflare D1 SQLite
-- Jalankan langsung melalui Cloudflare Dashboard -> Workers & Pages -> D1 -> Console

CREATE TABLE IF NOT EXISTS admin_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  admin_password TEXT NOT NULL DEFAULT 'admin123',
  paywall_enabled INTEGER NOT NULL DEFAULT 1,
  package_price TEXT NOT NULL DEFAULT 'Rp 49.000',
  vip_code TEXT NOT NULL DEFAULT 'WIRDAN-FULL2026',
  allow_download INTEGER NOT NULL DEFAULT 1,
  locked_video_ids_json TEXT NOT NULL DEFAULT '[]',
  menu_visibility_json TEXT NOT NULL DEFAULT '{}',
  card_visibility_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL,
  sub_topic TEXT NOT NULL,
  title TEXT NOT NULL,
  duration INTEGER NOT NULL DEFAULT 60,
  description TEXT DEFAULT '',
  formula TEXT DEFAULT '',
  video_url TEXT DEFAULT '',
  thumbnail_url TEXT DEFAULT '',
  thumb_fit TEXT DEFAULT 'cover',
  thumb_pos TEXT DEFAULT 'center',
  is_locked INTEGER NOT NULL DEFAULT 1,
  quiz_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  is_paid INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rankings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  is_paid INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quiz_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_name TEXT NOT NULL,
  user_email TEXT NOT NULL,
  video_id INTEGER NOT NULL,
  sub_topic TEXT NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0,
  is_paid INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id INTEGER NOT NULL,
  author_name TEXT NOT NULL,
  author_email TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT 'free',
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payment_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  buyer_name TEXT NOT NULL,
  buyer_email TEXT DEFAULT '',
  method TEXT NOT NULL,
  ref_note TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Menunggu Verifikasi',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_comments_video_id ON comments(video_id);
CREATE INDEX IF NOT EXISTS idx_rankings_paid_score ON rankings(is_paid, score DESC);
CREATE INDEX IF NOT EXISTS idx_quiz_logs_email ON quiz_logs(user_email);

-- Seed pengaturan admin default
INSERT OR IGNORE INTO admin_settings (
  id, admin_password, paywall_enabled, package_price, vip_code, allow_download
) VALUES (
  1, 'admin123', 1, 'Rp 49.000', 'WIRDAN-FULL2026', 1
);

-- Seed peringkat awal user berbayar
INSERT OR IGNORE INTO rankings (email, name, score, correct_count, is_paid) VALUES
  ('raka.pratama@wirdanplay.id', 'Raka Pratama', 325, 13, 1),
  ('nadia.putri@wirdanplay.id', 'Nadia Putri', 250, 10, 1),
  ('dimas.s@wirdanplay.id', 'Dimas Saputra', 175, 7, 1);

-- Seed komentar awal
INSERT OR IGNORE INTO comments (id, video_id, author_name, author_email, author_role, body) VALUES
  (1, 7, 'Raka Pratama', 'raka.pratama@wirdanplay.id', 'full', 'Trik selisih tingkat ke-2 sangat membantu! Waktu kerjakan TIU jadi jauh lebih cepat.'),
  (2, 1, 'Nadia Putri', 'nadia.putri@wirdanplay.id', 'full', 'Penjelasan beda Nasionalisme dan Bela Negara mudah sekali dipahami.');
