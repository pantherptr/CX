-- 0152 — SIGNAL is curated: only the team publishes. Members send a photo / video and the team decides whether
-- to publish it, as a CX post with the member's profile under the media. admin_set_signal_posting(true) reopens
-- posting to everyone.

create table if not exists public.signal_posting_config (id boolean primary key default true check (id), open boolean not null default false);
insert into public.signal_posting_config (id) values (true) on conflict do nothing;
alter table public.signal_posting_config enable row level security;

create or replace function public.signal_posting_open()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce((select open from public.signal_posting_config where id), false); $$;
grant execute on function public.signal_posting_open() to anon, authenticated;

create or replace function public.admin_set_signal_posting(p_open boolean)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Not allowed'; end if;
  update public.signal_posting_config set open = p_open where id;
end;
$$;
revoke all on function public.admin_set_signal_posting(boolean) from public, anon;
grant execute on function public.admin_set_signal_posting(boolean) to authenticated;

-- ---------------------------------------------------------------- the block
create or replace function public.signal_block_member_posting()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_who uuid;
begin
  if public.signal_posting_open() then return new; end if;
  if tg_table_name = 'empire_story_slides' then v_who := auth.uid(); else v_who := new.author_id; end if;
  -- editing your own post stays possible, swapping in new photos / videos does not
  if tg_op = 'UPDATE' then
    if new.media_paths <@ old.media_paths then return new; end if;
    v_who := coalesce(auth.uid(), v_who);
  end if;
  if v_who is null or public.is_admin(v_who) or public.is_owner(v_who) then return new; end if;
  raise exception 'Only the CX team publishes on SIGNAL. Send us your photo or video instead.';
end;
$$;

drop trigger if exists signal_curated_posts on public.empire_posts;
create trigger signal_curated_posts before insert or update of media_paths on public.empire_posts
  for each row execute function public.signal_block_member_posting();
drop trigger if exists signal_curated_stories on public.empire_stories;
create trigger signal_curated_stories before insert on public.empire_stories
  for each row execute function public.signal_block_member_posting();
drop trigger if exists signal_curated_slides on public.empire_story_slides;
create trigger signal_curated_slides before insert on public.empire_story_slides
  for each row execute function public.signal_block_member_posting();
drop trigger if exists signal_curated_visions on public.signal_visions;
create trigger signal_curated_visions before insert on public.signal_visions
  for each row execute function public.signal_block_member_posting();
drop trigger if exists signal_curated_scheduled on public.empire_scheduled_posts;
create trigger signal_curated_scheduled before insert on public.empire_scheduled_posts
  for each row execute function public.signal_block_member_posting();

-- a member's post scheduled before the block must not make the whole publishing run fail
delete from public.empire_scheduled_posts s
where s.published_post_id is null and not public.is_admin(s.author_id) and not public.is_owner(s.author_id);

-- ---------------------------------------------------------------- submissions
create table if not exists public.signal_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_paths text[] not null,
  note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'published', 'declined')),
  post_id uuid references public.empire_posts(id) on delete set null,
  consented_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists signal_submissions_user_idx on public.signal_submissions (user_id, created_at desc);
create index if not exists signal_submissions_pending_idx on public.signal_submissions (created_at) where status = 'pending';
alter table public.signal_submissions enable row level security;
drop policy if exists "read own or team" on public.signal_submissions;
create policy "read own or team" on public.signal_submissions for select
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create table if not exists public.signal_post_credits (
  post_id uuid primary key references public.empire_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade
);
create index if not exists signal_post_credits_user_idx on public.signal_post_credits (user_id);
alter table public.signal_post_credits enable row level security;

create or replace function public.submit_signal_content(p_media_paths text[], p_note text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not authorized'; end if;
  if coalesce(array_length(p_media_paths, 1), 0) not between 1 and 5 then raise exception 'Send between 1 and 5 photos or videos'; end if;
  if exists (select 1 from unnest(p_media_paths) m where m not like auth.uid()::text || '/%') then raise exception 'Not authorized'; end if;
  if (select count(*) from public.signal_submissions where user_id = auth.uid() and status = 'pending') >= 3 then
    raise exception 'You already have 3 waiting. We will look at them first.';
  end if;
  insert into public.signal_submissions (user_id, media_paths, note)
  values (auth.uid(), p_media_paths, left(trim(coalesce(p_note, '')), 500))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.submit_signal_content(text[], text) from public, anon;
grant execute on function public.submit_signal_content(text[], text) to authenticated;

create or replace function public.list_signal_submissions()
returns table (id uuid, user_id uuid, name text, username text, avatar_url text, media_paths text[], note text, created_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select s.id, s.user_id, p.full_name, p.username, p.avatar_url, s.media_paths, s.note, s.created_at
  from public.signal_submissions s join public.profiles p on p.id = s.user_id
  where s.status = 'pending' and public.is_admin()
  order by s.created_at
  limit 50;
$$;
revoke all on function public.list_signal_submissions() from public, anon;
grant execute on function public.list_signal_submissions() to authenticated;

create or replace function public.decide_signal_submission(p_id uuid, p_publish boolean, p_text text default '')
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  s public.signal_submissions;
  v_post uuid;
  v_lang text;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Not allowed'; end if;
  select * into s from public.signal_submissions where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Already decided'; end if;

  if p_publish then
    insert into public.empire_posts (author_id, category, title, body, media_paths, comments_disabled, publisher_type)
    values (auth.uid(), 'feature', null, coalesce(nullif(trim(p_text), ''), chr(8203)), s.media_paths, false, 'cx')
    returning id into v_post;
    insert into public.signal_post_credits (post_id, user_id) values (v_post, s.user_id);
    select lang into v_lang from public.user_notification_prefs where user_id = s.user_id;
    perform public.create_app_notification(
      s.user_id, 'signal_featured',
      case v_lang when 'it' then 'CX ti ha pubblicato' when 'ro' then 'CX te-a publicat' when 'es' then 'CX te ha publicado' else 'CX featured you' end,
      case v_lang when 'it' then 'Il tuo scatto è su SIGNAL.' when 'ro' then 'Fotografia ta e pe SIGNAL.' when 'es' then 'Tu foto está en SIGNAL.' else 'Your shot is live on SIGNAL.' end,
      '/signal/post/' || v_post
    );
  end if;

  update public.signal_submissions
  set status = case when p_publish then 'published' else 'declined' end, post_id = v_post, decided_at = now()
  where id = p_id;
  return v_post;
end;
$$;
revoke all on function public.decide_signal_submission(uuid, boolean, text) from public, anon;
grant execute on function public.decide_signal_submission(uuid, boolean, text) to authenticated;

create or replace function public.fetch_post_credits(p_ids uuid[])
returns table (post_id uuid, user_id uuid, name text, username text, avatar_url text)
language sql stable security definer set search_path = public
as $$
  select c.post_id, c.user_id, p.full_name, p.username, p.avatar_url
  from public.signal_post_credits c join public.profiles p on p.id = c.user_id
  where c.post_id = any(p_ids[1:200]);
$$;
grant execute on function public.fetch_post_credits(uuid[]) to authenticated;

create or replace function public.fetch_featured_post_ids(p_user_id uuid)
returns table (post_id uuid)
language sql stable security definer set search_path = public
as $$
  select c.post_id from public.signal_post_credits c join public.empire_posts e on e.id = c.post_id
  where c.user_id = p_user_id order by e.created_at desc limit 12;
$$;
grant execute on function public.fetch_featured_post_ids(uuid) to authenticated;

-- ---------------------------------------------------------------- Keychain: the card stays, without a Community post
create or replace function public.publish_trip_memory(p_booking_id uuid, p_body text, p_visibility text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  b public.bookings%rowtype;
  v_city text;
  v_body text := left(btrim(coalesce(p_body, '')), 400);
  v_post uuid;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if p_visibility not in ('public', 'private') then raise exception 'Invalid visibility'; end if;

  select * into b from public.bookings where id = p_booking_id and renter_id = auth.uid();
  if not found then raise exception 'Booking not found'; end if;
  if not (b.status = 'completed' or (b.status = 'confirmed' and b.end_date < current_date)) then
    raise exception 'The trip is not over yet';
  end if;
  if exists (select 1 from public.signal_trip_memories where booking_id = p_booking_id) then
    raise exception 'This trip already has a Keychain card';
  end if;

  select c.city into v_city from public.cars c where c.id = b.car_id;
  if v_city is null then raise exception 'Car not found'; end if;

  if p_visibility = 'public' and (public.signal_posting_open() or public.is_admin()) then
    insert into public.empire_posts (author_id, category, title, body, media_paths, comments_disabled, publisher_type, vehicle_id)
    values (auth.uid(), 'community', null, case when v_body = '' then chr(8203) else v_body end, '{}', true, 'self', b.car_id)
    returning id into v_post;
  end if;

  insert into public.signal_trip_memories (booking_id, user_id, car_id, city, start_date, end_date, body, visibility, post_id)
  values (b.id, auth.uid(), b.car_id, v_city, b.start_date, b.end_date, v_body, p_visibility, v_post)
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function public.publish_trip_memory(uuid, text, text) to authenticated;
