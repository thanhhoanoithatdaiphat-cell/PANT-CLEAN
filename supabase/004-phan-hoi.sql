create table if not exists feedback (id bigint generated always as identity primary key,
  company_id uuid not null references companies, user_id uuid not null references users,
  liked boolean not null, idea text not null, room text, style text,
  created_at timestamptz not null default now());
alter table feedback enable row level security;
