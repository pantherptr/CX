-- 0153 — Tell the team when a member sends a photo / video for SIGNAL (0152).
-- The Owner and each admin get an update in their inbox that opens Admin → SIGNAL inbox.
-- The phone push is sent by api/notify-message (type 'signal_submitted'), so the trigger skips it.

insert into public.cx_texts (key, lang, body) values
  ('submission_t', 'en', 'New shot for SIGNAL'),
  ('submission_t', 'it', 'Nuovo scatto per SIGNAL'),
  ('submission_t', 'ro', 'Fotografie nouă pentru SIGNAL'),
  ('submission_t', 'es', 'Nueva foto para SIGNAL'),
  ('submission_b', 'en', 'Open Admin → SIGNAL inbox to see it.'),
  ('submission_b', 'it', 'Apri Admin → SIGNAL inbox per vederlo.'),
  ('submission_b', 'ro', 'Deschide Admin → SIGNAL inbox ca să o vezi.'),
  ('submission_b', 'es', 'Abre Admin → SIGNAL inbox para verla.')
on conflict (key, lang) do nothing;

create or replace function public.notify_team_signal_submission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_lang text;
begin
  for r in select id from public.profiles where is_owner = true or is_admin = true loop
    continue when r.id = new.user_id;
    v_lang := public.user_lang(r.id);
    perform public.create_app_notification(
      r.id, 'signal_submission',
      public.cx_text('submission_t', v_lang),
      public.cx_text('submission_b', v_lang),
      '/admin#submissions',
      true
    );
  end loop;
  return new;
end;
$$;

drop trigger if exists signal_submissions_notify_team on public.signal_submissions;
create trigger signal_submissions_notify_team
  after insert on public.signal_submissions
  for each row execute function public.notify_team_signal_submission();

-- shots already waiting (sent before this migration) show up in the inbox too
do $$
declare
  r record;
  v_lang text;
begin
  if not exists (select 1 from public.signal_submissions where status = 'pending') then return; end if;
  for r in select id from public.profiles where is_owner = true or is_admin = true loop
    continue when exists (select 1 from public.app_notifications n where n.user_id = r.id and n.kind = 'signal_submission');
    v_lang := public.user_lang(r.id);
    perform public.create_app_notification(
      r.id, 'signal_submission',
      public.cx_text('submission_t', v_lang),
      public.cx_text('submission_b', v_lang),
      '/admin#submissions',
      true
    );
  end loop;
end;
$$;
