CREATE TABLE productions (
    id uuid PRIMARY KEY,
    project_id uuid NOT NULL,
    revision integer NOT NULL,
    request_id uuid,
    payload jsonb NOT NULL,
    available_at timestamptz NOT NULL DEFAULT now(),
    lease_token uuid,
    lease_until timestamptz,
    UNIQUE (project_id, revision),
    FOREIGN KEY (project_id, revision) REFERENCES project_revisions(project_id, revision) ON DELETE CASCADE,
    CHECK (payload->>'state' IN ('queued','running','waiting','failed','cancelled','complete')),
    CHECK (payload->>'mode' IN ('manual','assisted','autonomous')),
    CHECK ((payload->>'state' = 'running') = (lease_token IS NOT NULL AND lease_until IS NOT NULL))
);
CREATE INDEX production_queue ON productions(available_at) WHERE payload->>'state' IN ('queued','running');
CREATE UNIQUE INDEX production_request ON productions(request_id) WHERE request_id IS NOT NULL;
