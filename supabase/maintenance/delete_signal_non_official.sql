-- One-off: removes everything in SIGNAL that is not Official. Paste into the Supabase SQL Editor and run once.
-- Removes: Community posts and stories, their scheduled posts, profile Visions, and the demo posts.
-- Keeps:   Official posts, stories and Highlights (owner / assistant / cx), Spotlight and the Visions it shows.
-- A copy of the deleted rows stays in the private "backup" schema (not reachable from the site).
-- The photo / video files stay in Storage: Supabase does not allow deleting them from SQL.
-- Running it a second time stops with "already exists" and changes nothing.

begin;

create schema if not exists backup;
revoke all on schema backup from anon, authenticated;

create table backup.signal_posts as
  select * from public.empire_posts where publisher_type = 'self' and body <> '[[signal-spotlight]]';
create table backup.signal_comments as
  select * from public.empire_post_comments where post_id in (select id from backup.signal_posts);
create table backup.signal_stories as
  select * from public.empire_stories where publisher_type = 'self';
create table backup.signal_story_slides as
  select * from public.empire_story_slides where story_id in (select id from backup.signal_stories);
create table backup.signal_visions as
  select * from public.signal_visions v
  where not exists (select 1 from public.signal_spotlight_entries e where e.source_vision_id = v.id);
create table backup.signal_demo_posts as
  select * from public.signal_demo_posts;

delete from public.empire_scheduled_posts where publisher_type = 'self' and published_post_id is null;
delete from public.empire_posts where id in (select id from backup.signal_posts);
delete from public.empire_stories where id in (select id from backup.signal_stories);
delete from public.signal_visions where id in (select id from backup.signal_visions);

-- otherwise the demo engine would fill Community again on the next visit
update public.signal_demo_settings set enabled = false;
delete from public.signal_demo_posts;

commit;

select
  (select count(*) from backup.signal_posts) as posts_removed,
  (select count(*) from backup.signal_stories) as stories_removed,
  (select count(*) from backup.signal_visions) as visions_removed,
  (select count(*) from backup.signal_demo_posts) as demo_posts_removed,
  (select count(*) from public.empire_posts) as posts_left;
