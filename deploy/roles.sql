-- Apply to a fresh, migrated private application database as its administrator.
-- Provision these two non-owner LOGIN roles and their secrets separately.
BEGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO veox_api, veox_worker;
GRANT SELECT, INSERT, UPDATE ON accounts, workspaces, daily_usage, projects, jobs, productions TO veox_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON account_sessions TO veox_api;
GRANT SELECT, INSERT ON test_subscriptions, legacy_imports, project_revisions, scene_revisions, scene_previews TO veox_api;
GRANT SELECT ON assets, worker_heartbeat, schema_migrations TO veox_api;
GRANT SELECT, UPDATE, DELETE ON projects TO veox_worker;
GRANT SELECT, UPDATE ON jobs, productions TO veox_worker;
GRANT SELECT, INSERT ON scene_previews, assets TO veox_worker;
GRANT SELECT ON project_revisions, scene_revisions TO veox_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON worker_heartbeat TO veox_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON director_keys TO veox_api;
GRANT SELECT, INSERT, UPDATE ON director_chats TO veox_api;
GRANT SELECT, INSERT ON director_requests TO veox_api;
GRANT SELECT ON director_keys, director_access TO veox_worker;
GRANT SELECT, UPDATE ON director_chats TO veox_worker;
COMMIT;
