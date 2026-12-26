create table if not exists leads (id bigint generated always as identity primary key,
  company_id uuid not null references companies, user_id uuid not null references users,
  name text, phone text not null, room text, style text, budget text,
  created_at timestamptz not null default now());
alter table leads enable row level security;
