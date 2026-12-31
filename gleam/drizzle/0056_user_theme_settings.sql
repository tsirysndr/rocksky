CREATE TABLE IF NOT EXISTS user_theme_settings (
  user_id text PRIMARY KEY REFERENCES users(xata_id) ON DELETE CASCADE,
  current_theme text,
  themes jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
