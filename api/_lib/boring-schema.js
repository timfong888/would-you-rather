// The boring_flags table (issue #539). Single source for the "create it on first use"
// path in boring.js. db/migrations/002_boring_flags.sql holds the same statement with
// comments, for people and for `npm run db:migrate`; tests/unit keeps the two
// identical. Idempotent: safe to run any number of times.
export const BORING_MIGRATION_STATEMENTS = [
  `create table if not exists boring_flags (
  id          bigint generated always as identity primary key,
  question_id text        not null,
  device_key  text        not null,
  kids        boolean     not null default false,
  created_at  timestamptz not null default now(),
  constraint boring_flags_one_per_device unique (question_id, device_key)
)`,
];
