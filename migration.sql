-- NOYON X TECH Cloudflare D1 final migration (additive; preserves existing data)
-- Run this in D1 > noyonxtech_db > Console.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS email_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('verify','reset')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_time ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_conversations_user_status ON conversations(user_id, status);
CREATE INDEX IF NOT EXISTS idx_projects_visibility_order ON projects(published, sort_order, created_at);

-- After registering and verifying ownership of noyonxtech@gmail.com,
-- promote that account from the D1 Console with the separate statement in README.
