create table companies (id uuid primary key default gen_random_uuid(), name text not null,
  monthly_fee int not null default 1000000, price_per_image int not null default 3500,
  monthly_cap int not null default 500, active boolean not null default true);
create table users (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies,
  name text not null, role text not null default 'staff', code_hash text not null unique, active boolean not null default true);
create table usage (id bigint generated always as identity primary key, company_id uuid not null references companies,
  user_id uuid not null references users, action text not null, images int not null, price int not null,
  created_at timestamptz not null default now());
create view month_usage with (security_invoker = true) as
  select company_id, user_id, to_char(created_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM') as month,
         sum(images)::int as images, sum(images * price)::int as amount
  from usage group by 1, 2, 3;
-- Bật RLS, không tạo policy: chỉ server (service_role) đọc ghi được
alter table companies enable row level security;
alter table users enable row level security;
alter table usage enable row level security;
