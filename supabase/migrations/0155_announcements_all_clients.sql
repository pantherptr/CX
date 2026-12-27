-- 0155 — Announcements to ALL clients (verified or not). "Verified clients" (0135) left out everyone not yet verified.

alter table public.system_announcements drop constraint if exists system_announcements_audience_check;
alter table public.system_announcements add constraint system_announcements_audience_check
  check (audience in ('all', 'hosts', 'renters', 'clients', 'team', 'people'));

create or replace function public.send_system_announcement(
  p_title text,
  p_body text,
  p_audience text,
  p_user_ids uuid[] default null,
  p_cta_label text default null,
  p_cta_url text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_count integer;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_label text := nullif(btrim(coalesce(p_cta_label, '')), '');
  v_url text := nullif(btrim(coalesce(p_cta_url, '')), '');
begin
  if auth.uid() is null
     or not exists (select 1 from public.profiles where id = auth.uid() and (is_owner or is_admin)) then
    raise exception 'Not allowed';
  end if;
  if v_title = '' or v_body = '' then raise exception 'Title and message are required'; end if;
  if p_audience not in ('all', 'hosts', 'renters', 'clients', 'team', 'people') then raise exception 'Unknown audience'; end if;
  if p_audience = 'people' and coalesce(array_length(p_user_ids, 1), 0) = 0 then raise exception 'Choose at least one person'; end if;
  -- a button needs both parts, and may only open a place inside the app
  if (v_label is null) <> (v_url is null) then raise exception 'A button needs a label and a destination'; end if;
  if v_url is not null and (left(v_url, 1) <> '/' or left(v_url, 2) = '//') then raise exception 'The button must open a page of the app'; end if;

  insert into public.system_announcements (title, body, audience, recipient_ids, cta_label, cta_url, created_by)
  values (left(v_title, 80), left(v_body, 500), p_audience, case when p_audience = 'people' then p_user_ids end,
          left(v_label, 30), v_url, auth.uid())
  returning id into v_id;

  insert into public.app_notifications (user_id, kind, title, body, url, cta_label, announcement_id)
  select p.id, 'announcement', left(v_title, 80), left(v_body, 500), v_url, left(v_label, 30), v_id
  from public.profiles p
  where case p_audience
    when 'all' then true
    when 'hosts' then p.is_host
    when 'renters' then not (coalesce(p.is_host, false) or coalesce(p.is_owner, false) or coalesce(p.is_admin, false))
    when 'clients' then p.is_verified_client
    when 'team' then (p.is_owner or p.is_admin)
    when 'people' then p.id = any (p_user_ids)
    else false
  end;
  get diagnostics v_count = row_count;

  update public.system_announcements set recipients_count = v_count where id = v_id;
  return v_count;
end;
$$;

revoke all on function public.send_system_announcement(text, text, text, uuid[], text, text) from public;
revoke all on function public.send_system_announcement(text, text, text, uuid[], text, text) from anon;
grant execute on function public.send_system_announcement(text, text, text, uuid[], text, text) to authenticated;
