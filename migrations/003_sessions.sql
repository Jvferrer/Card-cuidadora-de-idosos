create table if not exists sessions (
  token_hash text primary key,
  created_at timestamptz not null default now()
);
