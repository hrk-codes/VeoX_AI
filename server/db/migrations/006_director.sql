CREATE TABLE director_keys (
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  service text CHECK(service IN ('planning','visuals')),
  sealed bytea NOT NULL,
  PRIMARY KEY(workspace_id,service)
);
CREATE VIEW director_access AS
  SELECT w.id AS workspace_id, a.cloud_enabled FROM workspaces w JOIN accounts a ON a.id=w.account_id;
CREATE TABLE director_chats (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  queued boolean NOT NULL,
  lease uuid,
  expires timestamptz,
  updated timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id,id)
);
CREATE INDEX director_recent ON director_chats(workspace_id,updated DESC);
CREATE INDEX director_pending ON director_chats(updated) WHERE queued;
CREATE TABLE director_requests (
  workspace_id uuid NOT NULL,
  request_id uuid NOT NULL,
  fingerprint text NOT NULL,
  chat_id uuid NOT NULL,
  previous jsonb,
  PRIMARY KEY(workspace_id,request_id),
  FOREIGN KEY(workspace_id,chat_id) REFERENCES director_chats(workspace_id,id) ON DELETE CASCADE
);
