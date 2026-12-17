-- Student feedback for Bazi-Khane Arabic
-- Run this migration in the Supabase SQL Editor after creating the project.
create extension if not exists pgcrypto;

create table if not exists public.feedback_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.game_feedback (
  id uuid primary key default gen_random_uuid(),
  game_url text not null,
  game_name text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  difficulty text not null check (difficulty in ('easy','medium','hard')),
  comment text not null default '' check (char_length(comment) <= 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (game_url, user_id)
);

create index if not exists game_feedback_public_idx
  on public.game_feedback (game_url, status, created_at desc);
create index if not exists game_feedback_admin_idx
  on public.game_feedback (status, created_at desc);

alter table public.feedback_admins enable row level security;
alter table public.game_feedback enable row level security;
revoke all on public.feedback_admins from anon, authenticated;
revoke all on public.game_feedback from anon, authenticated;

create or replace function public.is_feedback_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.feedback_admins a
    where a.user_id = (select auth.uid())
  );
$$;

create or replace function public.submit_game_feedback(
  p_game_url text,
  p_game_name text,
  p_rating integer,
  p_difficulty text,
  p_comment text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_updated boolean := false;
begin
  if v_user_id is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'true' then
    raise exception 'anonymous_student_session_required';
  end if;
  if p_game_url is null or p_game_url !~ '^https?://' or length(p_game_url) > 2000 then
    raise exception 'invalid_game_url';
  end if;
  if coalesce(trim(p_game_name),'') = '' or length(p_game_name) > 200 then
    raise exception 'invalid_game_name';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'invalid_rating';
  end if;
  if p_difficulty not in ('easy','medium','hard') then
    raise exception 'invalid_difficulty';
  end if;
  if length(coalesce(p_comment,'')) > 1000 then
    raise exception 'comment_too_long';
  end if;

  insert into public.game_feedback (
    game_url, game_name, user_id, rating, difficulty, comment, status
  ) values (
    trim(p_game_url), trim(p_game_name), v_user_id, p_rating,
    p_difficulty, trim(coalesce(p_comment,'')), 'pending'
  )
  on conflict (game_url, user_id) do update set
    game_name = excluded.game_name,
    rating = excluded.rating,
    difficulty = excluded.difficulty,
    comment = excluded.comment,
    status = 'pending',
    updated_at = now();

  return jsonb_build_object('ok', true, 'status', 'pending');
end;
$$;

create or replace function public.get_public_game_feedback(p_game_url text)
returns table (
  rating smallint,
  difficulty text,
  comment text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select f.rating, f.difficulty, f.comment, f.created_at
  from public.game_feedback f
  where f.game_url = p_game_url and f.status = 'approved'
  order by f.created_at desc
  limit 50;
$$;

create or replace function public.get_admin_game_feedback()
returns table (
  id uuid,
  game_url text,
  game_name text,
  student_ref text,
  rating smallint,
  difficulty text,
  comment text,
  status text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_feedback_admin() then
    raise exception 'not_authorized';
  end if;
  return query
    select f.id, f.game_url, f.game_name,
      left(f.user_id::text, 8),
      f.rating, f.difficulty, f.comment, f.status, f.created_at
    from public.game_feedback f
    order by
      case f.status when 'pending' then 0 when 'approved' then 1 else 2 end,
      f.created_at desc
    limit 500;
end;
$$;

create or replace function public.moderate_game_feedback(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_feedback_admin() then
    raise exception 'not_authorized';
  end if;
  if p_status not in ('approved','rejected') then
    raise exception 'invalid_status';
  end if;
  update public.game_feedback
    set status = p_status, updated_at = now()
    where id = p_id;
end;
$$;

create or replace function public.delete_game_feedback(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_feedback_admin() then
    raise exception 'not_authorized';
  end if;
  delete from public.game_feedback where id = p_id;
end;
$$;

revoke all on function public.is_feedback_admin() from public, anon, authenticated;
revoke all on function public.submit_game_feedback(text,text,integer,text,text) from public, anon, authenticated;
revoke all on function public.get_public_game_feedback(text) from public, anon, authenticated;
revoke all on function public.get_admin_game_feedback() from public, anon, authenticated;
revoke all on function public.moderate_game_feedback(uuid,text) from public, anon, authenticated;
revoke all on function public.delete_game_feedback(uuid) from public, anon, authenticated;

grant execute on function public.submit_game_feedback(text,text,integer,text,text) to authenticated;
grant execute on function public.get_public_game_feedback(text) to anon, authenticated;
grant execute on function public.get_admin_game_feedback() to authenticated;
grant execute on function public.moderate_game_feedback(uuid,text) to authenticated;
grant execute on function public.delete_game_feedback(uuid) to authenticated;

-- After creating the teacher's Supabase Auth account, register it as an admin:
-- insert into public.feedback_admins(user_id)
-- select id from auth.users where email = 'TEACHER_EMAIL' on conflict do nothing;
