-- Earlier projects remain unchanged. Each new storyboard belongs to its project revision.
ALTER TABLE project_revisions ADD COLUMN creative_spec jsonb
    CHECK (creative_spec IS NULL OR jsonb_typeof(creative_spec) = 'object');
