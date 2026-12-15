CREATE TABLE scene_previews (
    project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    scene_id uuid NOT NULL,
    dependency_key text NOT NULL CHECK (dependency_key ~ '^[a-f0-9]{64}$'),
    id uuid NOT NULL UNIQUE,
    sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
    size_bytes integer NOT NULL CHECK (size_bytes > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, scene_id, dependency_key)
);
