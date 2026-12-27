-- 0154 — A picked shot is published in COMMUNITY, as the member's own post (not as CX in Official).
-- The team still decides what goes up: members cannot post by themselves (0152).

-- The team may create a post for someone else; members stay blocked.
create or replace function public.signal_block_member_posting()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_who uuid;
begin
  if public.signal_posting_open() then return new; end if;
  if auth.uid() is not null and public.is_admin() then return new; end if;
  if tg_table_name = 'empire_story_slides' then v_who := auth.uid(); else v_who := new.author_id; end if;
  if tg_op = 'UPDATE' then
    if new.media_paths <@ old.media_paths then return new; end if;
    v_who := coalesce(auth.uid(), v_who);
  end if;
  if v_who is null or public.is_admin(v_who) or public.is_owner(v_who) then return new; end if;
  raise exception 'Only the CX team publishes on SIGNAL. Send us your photo or video instead.';
end;
$$;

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
    values (s.user_id, 'community', null, coalesce(nullif(trim(p_text), ''), chr(8203)), s.media_paths, false, 'self')
    returning id into v_post;
    insert into public.signal_post_credits (post_id, user_id) values (v_post, s.user_id);
    select lang into v_lang from public.user_notification_prefs where user_id = s.user_id;
    perform public.create_app_notification(
      s.user_id, 'signal_featured',
      case v_lang when 'it' then 'CX ti ha pubblicato' when 'ro' then 'CX te-a publicat' when 'es' then 'CX te ha publicado' else 'CX featured you' end,
      case v_lang when 'it' then 'Il tuo scatto è in Community.' when 'ro' then 'Fotografia ta e în Community.' when 'es' then 'Tu foto está en Community.' else 'Your shot is live in Community.' end,
      '/signal/community/post/' || v_post
    );
  end if;

  update public.signal_submissions
  set status = case when p_publish then 'published' else 'declined' end, post_id = v_post, decided_at = now()
  where id = p_id;
  return v_post;
end;
$$;

-- Shots already published the old way (as CX in Official) move to Community under the member's name.
update public.empire_posts e
set author_id = c.user_id, publisher_type = 'self', category = 'community'
from public.signal_post_credits c
where c.post_id = e.id;

-- Every picked shot keeps the member + CX header, also one that lost its credit.
insert into public.signal_post_credits (post_id, user_id)
select s.post_id, s.user_id from public.signal_submissions s
where s.status = 'published' and s.post_id is not null
on conflict (post_id) do nothing;

-- "Featured" on a profile lists only posts that are not already the person's own.
create or replace function public.fetch_featured_post_ids(p_user_id uuid)
returns table (post_id uuid)
language sql stable security definer set search_path = public
as $$
  select c.post_id from public.signal_post_credits c join public.empire_posts e on e.id = c.post_id
  where c.user_id = p_user_id and e.author_id <> p_user_id order by e.created_at desc limit 12;
$$;
