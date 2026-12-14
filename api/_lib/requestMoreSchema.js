export const MIGRATION_STATEMENTS = [
  `create table if not exists more_requests (
  event_id    text        primary key,
  category_id text        not null,
  created_at  timestamptz not null default now()
)`,
];
