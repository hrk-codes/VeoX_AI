-- Widen the service allowlist without modifying existing encrypted credentials.
ALTER TABLE director_keys DROP CONSTRAINT director_keys_service_check,
  ADD CONSTRAINT director_keys_service_check CHECK(service IN ('planning','visuals','music'));
