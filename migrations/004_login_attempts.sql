create table if not exists login_attempts (
  ip text primary key,
  fails integer not null,
  blocked_until timestamptz
);
