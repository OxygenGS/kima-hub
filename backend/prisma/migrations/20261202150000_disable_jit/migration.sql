-- Postgres JIT compilation added 200+ ms to the analytic queries Kima runs (library genres, the
-- Stats page), far more than it saves on queries of this size. Turn it off for sessions on this
-- database. The owner (the AIO image's role, and Compose's POSTGRES_USER) sets the database default;
-- a role that does not own the database (an external server) sets the same default for its own
-- sessions instead. Takes effect for new connections; nothing else changes.
DO $$
BEGIN
    EXECUTE format('ALTER DATABASE %I SET jit = off', current_database());
EXCEPTION WHEN insufficient_privilege THEN
    EXECUTE format('ALTER ROLE %I SET jit = off', current_user);
END
$$;
