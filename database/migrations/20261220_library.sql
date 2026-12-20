create table public.edu_library (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  subject text not null check (char_length(subject) between 1 and 80),
  grade smallint not null check (grade between 0 and 11),
  kind text not null check (kind in ('presentation','worksheet','trainer','test','game','other')),
  description text not null default '' check (char_length(description) <= 1000),
  source text not null check (source in ('link','file')),
  link text,
  object_path text,
  file_name text,
  mime text,
  size_bytes integer check (size_bytes between 1 and 26214400),
  state text not null default 'pending' check (state in ('pending','ready')),
  shared boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  check ((source='link' and link is not null and object_path is null and state='ready') or
         (source='file' and link is null and object_path is not null and file_name is not null and mime is not null and size_bytes is not null))
);
alter table public.edu_library enable row level security;
revoke all on public.edu_library from public, anon, authenticated;
grant select,insert,update on public.edu_library to service_role;
