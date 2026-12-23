alter table public.study_progress
  add column if not exists mastery text not null default 'unseen'
  check (mastery in ('unseen', 'fuzzy', 'mastered'));
