-- Run once in the Gym Log Supabase SQL Editor.
-- Anonymous and signed-in users may submit feedback, but cannot read it.
create table if not exists public.gl_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  rating smallint not null check (rating between 1 and 5),
  feedback text not null default '' check (char_length(feedback) <= 2000),
  platform text not null check (platform in ('web','android','ios'))
);
alter table public.gl_feedback enable row level security;
revoke all on table public.gl_feedback from public, anon, authenticated;
grant insert (rating, feedback, platform) on public.gl_feedback to anon, authenticated;
drop policy if exists "Submit app feedback" on public.gl_feedback;
create policy "Submit app feedback" on public.gl_feedback
  for insert to anon, authenticated with check (true);
