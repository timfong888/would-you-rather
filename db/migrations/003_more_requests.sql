-- Interest-signal store for non-sellable category endings (issue #541).
-- One row per deterministic event_id (more-requested:<visitorId>:<categoryId>).
-- Idempotent: safe to run any number of times.
--
-- Migration authorization: Tim, 2026-12-14 — "1 yes" approves the additive
-- anonymous migrations in PRs 549 and 554 only (they do not run until Tim says build).

create table if not exists more_requests (
  event_id    text        primary key,
  category_id text        not null,
  created_at  timestamptz not null default now()
);
