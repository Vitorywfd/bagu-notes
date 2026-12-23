alter table public.questions
  add column if not exists key_points text not null default '',
  add column if not exists notes text not null default '',
  add column if not exists tags text[] not null default '{}'::text[];

alter table public.public_questions
  add column if not exists key_points text not null default '',
  add column if not exists tags text[] not null default '{}'::text[];

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

notify pgrst, 'reload schema';
