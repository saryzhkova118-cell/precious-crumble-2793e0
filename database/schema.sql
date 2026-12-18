-- Run once in a new, empty Supabase project. No real student data belongs in Git.
begin;
create table if not exists public.edu_students (
  id uuid primary key default gen_random_uuid(),
  nickname text not null check (char_length(nickname) between 1 and 60),
  grade int not null check (grade between 1 and 11),
  code_hash text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.edu_sessions (
  token_hash text primary key,
  role text not null check(role in ('teacher','student')),
  student_id uuid references public.edu_students(id) on delete cascade,
  expires_at timestamptz not null,
  check ((role = 'teacher' and student_id is null) or (role = 'student' and student_id is not null))
);
create table if not exists public.edu_assignments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.edu_students(id) on delete cascade,
  material text not null,
  due_date date,
  note text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.edu_attempts (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.edu_assignments(id) on delete cascade,
  student_id uuid not null references public.edu_students(id) on delete cascade,
  material text not null,
  score int not null,
  total int not null,
  mistakes jsonb not null,
  duration_seconds int not null check(duration_seconds between 0 and 86400),
  created_at timestamptz not null default now(),
  check(score between 0 and total and total > 0)
);
create table if not exists public.edu_rate_limits (
  key text primary key,
  bucket timestamptz not null,
  hits int not null
);
create index if not exists edu_attempt_student on public.edu_attempts(student_id, created_at desc);
create index if not exists edu_assignment_student on public.edu_assignments(student_id);
create index if not exists edu_session_expiry on public.edu_sessions(expires_at);
alter table public.edu_students enable row level security;
alter table public.edu_sessions enable row level security;
alter table public.edu_assignments enable row level security;
alter table public.edu_attempts enable row level security;
alter table public.edu_rate_limits enable row level security;
revoke all on public.edu_students, public.edu_sessions, public.edu_assignments, public.edu_attempts, public.edu_rate_limits from anon, authenticated;
grant select,insert,update,delete on public.edu_students, public.edu_sessions, public.edu_assignments, public.edu_attempts, public.edu_rate_limits to service_role;
create or replace function public.edu_check_rate(p_key text, p_limit int)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare n int;
declare b timestamptz := date_trunc('hour', now());
begin
  insert into public.edu_rate_limits(key, bucket, hits) values(p_key, b, 1)
  on conflict(key) do update set
    hits = case when edu_rate_limits.bucket = b then edu_rate_limits.hits + 1 else 1 end,
    bucket = b
  returning hits into n;
  return n <= p_limit;
end;
$$;
revoke all on function public.edu_check_rate(text,int) from public, anon, authenticated;
grant execute on function public.edu_check_rate(text,int) to service_role;
commit;
