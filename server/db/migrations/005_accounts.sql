CREATE TABLE accounts (
  id uuid PRIMARY KEY,
  email text UNIQUE NOT NULL CHECK(email=lower(email)),
  display_name text NOT NULL,
  password_hash text NOT NULL,
  cloud_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE workspaces (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name text NOT NULL,
  plan text NOT NULL DEFAULT 'Free' CHECK(plan IN ('Free','Studio')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account_id,id)
);
CREATE TABLE account_sessions (
  digest text PRIMARY KEY,
  account_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  FOREIGN KEY(account_id,workspace_id) REFERENCES workspaces(account_id,id) ON DELETE CASCADE
);
CREATE INDEX sessions_expiration ON account_sessions(expires_at);
CREATE INDEX sessions_user ON account_sessions(account_id);
CREATE TABLE daily_usage (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  exports integer NOT NULL DEFAULT 0 CHECK(exports>=0),
  PRIMARY KEY(workspace_id,day)
);
CREATE TABLE test_subscriptions (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  plan text NOT NULL CHECK(plan IN ('Free','Studio')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,request_id)
);
-- Older project owners remain independent until an authenticated import with the signed cookie.
CREATE TABLE legacy_imports (
  owner_id uuid PRIMARY KEY,
  imported_at timestamptz NOT NULL DEFAULT now()
);
