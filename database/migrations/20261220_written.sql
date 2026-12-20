create table public.edu_written (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.edu_students(id),
 token text not null unique check (char_length(token)=43),
 subject text not null check (char_length(subject) between 1 and 80),
 title text not null check (char_length(title) between 1 and 200),
 instruction text not null default '' check (char_length(instruction)<=1000),
 state text not null default 'waiting' check (state in ('waiting','uploading','submitted','reviewed','closed')),
 photos jsonb not null default '[]'::jsonb check (jsonb_typeof(photos)='array' and jsonb_array_length(photos)<=3),
 reserved_bytes integer not null default 0 check (reserved_bytes between 0 and 6291456),
 comment text not null default '' check (char_length(comment)<=4000),
 mark text not null default '' check (char_length(mark)<=80),
 created_at timestamptz not null default now(),
 submitted_at timestamptz,
 reviewed_at timestamptz,
 upload_until timestamptz not null default now()+interval '14 days'
);
alter table public.edu_written enable row level security;
revoke all on public.edu_written from public, anon, authenticated;
grant select,insert,update on public.edu_written to service_role;

create function public.edu_written_storage_limit() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.reserved_bytes > 0 then
   perform pg_catalog.pg_advisory_xact_lock(804521);
   if (select coalesce(sum(reserved_bytes),0) from public.edu_written where id<>new.id)+new.reserved_bytes > 125829120 then
     raise exception 'Written work storage limit reached';
   end if;
 end if;
 return new;
end;
$$;
revoke all on function public.edu_written_storage_limit() from public, anon, authenticated;
grant execute on function public.edu_written_storage_limit() to service_role;
create trigger edu_written_storage_limit before insert or update of reserved_bytes on public.edu_written
for each row execute function public.edu_written_storage_limit();
