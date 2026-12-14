-- Interest-signal store for non-sellable category endings (issue #541).
-- One row per deterministic event_id (more-requested:<visitorId>:<categoryId>).
-- Idempotent: safe to run any number of times.

create table if not exists more_requests (
  event_id    text        primary key,
  category_id text        not null,
  created_at  timestamptz not null default now()
);
