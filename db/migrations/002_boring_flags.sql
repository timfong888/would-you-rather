-- Boring flag storage (issue #539). One row per device per question. Idempotent: safe to run twice.
--
-- device_key for non-kids: the anonymous visitor UUID (same source as votes.player_id).
-- device_key for kids: a random one-off UUID prefixed 'boring-kids:' — COPPA: no persistent
-- device identifier is stored or linkable across questions. Client-side dedup applies instead.
-- A flag does not store the choice or any answer text: it only records "this device found
-- this question boring" for the count dashboard.

create table if not exists boring_flags (
  id          bigint generated always as identity primary key,
  question_id text        not null,
  device_key  text        not null,
  kids        boolean     not null default false,
  created_at  timestamptz not null default now(),
  constraint boring_flags_one_per_device unique (question_id, device_key)
);
