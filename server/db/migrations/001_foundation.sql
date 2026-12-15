CREATE TABLE projects (
    id uuid PRIMARY KEY,
    owner_id uuid NOT NULL,
    current_revision integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz
);
CREATE INDEX projects_owner_active ON projects (owner_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE project_revisions (
    project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    revision integer NOT NULL CHECK (revision > 0),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    fps_num integer NOT NULL CHECK (fps_num > 0),
    fps_den integer NOT NULL CHECK (fps_den > 0),
    width integer NOT NULL CHECK (width > 0),
    height integer NOT NULL CHECK (height > 0),
    PRIMARY KEY (project_id, revision)
);

ALTER TABLE projects ADD CONSTRAINT projects_current_revision
    FOREIGN KEY (id, current_revision) REFERENCES project_revisions (project_id, revision)
    DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE scene_revisions (
    project_id uuid NOT NULL,
    revision integer NOT NULL,
    scene_id uuid NOT NULL,
    position integer NOT NULL CHECK (position >= 0),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    start_frame integer NOT NULL CHECK (start_frame >= 0),
    frame_count integer NOT NULL CHECK (frame_count > 0),
    spec jsonb NOT NULL,
    PRIMARY KEY (project_id, revision, scene_id),
    UNIQUE (project_id, revision, position),
    FOREIGN KEY (project_id, revision) REFERENCES project_revisions (project_id, revision) ON DELETE CASCADE
);

CREATE TABLE jobs (
    id uuid PRIMARY KEY,
    project_id uuid NOT NULL,
    revision integer NOT NULL,
    kind text NOT NULL CHECK (kind IN ('project_manifest', 'delete_assets')),
    state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    available_at timestamptz NOT NULL DEFAULT now(),
    lease_token uuid,
    lease_until timestamptz,
    error_code text,
    UNIQUE (project_id, revision, kind),
    FOREIGN KEY (project_id, revision) REFERENCES project_revisions (project_id, revision) ON DELETE CASCADE,
    CHECK ((state = 'running' AND lease_token IS NOT NULL AND lease_until IS NOT NULL)
        OR (state <> 'running' AND lease_token IS NULL AND lease_until IS NULL))
);
CREATE INDEX jobs_claim ON jobs (available_at, id) WHERE state IN ('queued', 'running');

CREATE TABLE assets (
    id uuid PRIMARY KEY REFERENCES jobs (id) ON DELETE CASCADE,
    media_type text NOT NULL,
    size_bytes integer NOT NULL CHECK (size_bytes >= 0),
    sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE worker_heartbeat (
    id uuid PRIMARY KEY,
    seen_at timestamptz NOT NULL
);
