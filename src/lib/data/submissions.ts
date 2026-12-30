import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { apiUrl } from '../api';

/** SIGNAL is curated (0152): the team publishes, members send their best shot and may be featured. */

let openCache: boolean | null = null;

/** Can members publish on their own? Closed unless the database says otherwise. */
export function useSignalPostingOpen(): boolean {
  const [open, setOpen] = useState(openCache ?? false);
  useEffect(() => {
    void supabase.rpc('signal_posting_open').then(({ data, error }) => {
      openCache = !error && data === true;
      setOpen(openCache);
    });
  }, []);
  return open;
}

export async function setSignalPostingOpen(open: boolean): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('admin_set_signal_posting', { p_open: open });
  if (!error) openCache = open;
  return { error: error?.message ?? null };
}

export interface MySubmission {
  id: string;
  status: 'pending' | 'published' | 'declined';
  mediaPaths: string[];
  postId: string | null;
  createdAt: string;
}

export async function fetchMySubmissions(userId: string): Promise<MySubmission[]> {
  const { data, error } = await supabase
    .from('signal_submissions')
    .select('id, status, media_paths, post_id, created_at')
    .eq('user_id', userId)
    // a published shot whose post was deleted keeps its row (post_id goes null): nothing left to show
    .or('status.neq.published,post_id.not.is.null')
    .order('created_at', { ascending: false })
    .limit(6);
  if (error || !data) return [];
  return data.map((r) => ({ id: r.id, status: r.status, mediaPaths: r.media_paths, postId: r.post_id, createdAt: r.created_at }));
}

/** Push to the team's phones. Fire and forget: the shot is already in the queue. */
async function notifyTeam(): Promise<void> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    await fetch(apiUrl('/api/notify-message'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ type: 'signal_submitted' }),
    });
  } catch {
    /* the inbox notice still arrives */
  }
}

export async function submitContent(mediaPaths: string[], note: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('submit_signal_content', { p_media_paths: mediaPaths, p_note: note });
  if (!error) void notifyTeam();
  return { error: error?.message ?? null };
}

export interface TeamSubmission {
  id: string;
  userId: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  mediaPaths: string[];
  note: string;
  createdAt: string;
}

export async function fetchTeamSubmissions(): Promise<{ items: TeamSubmission[]; error: string | null }> {
  const { data, error } = await supabase.rpc('list_signal_submissions');
  if (error || !Array.isArray(data)) return { items: [], error: error?.message ?? null };
  return {
    error: null,
    items: (data as { id: string; user_id: string; name: string | null; username: string | null; avatar_url: string | null; media_paths: string[]; note: string; created_at: string }[])
      .map((r) => ({ id: r.id, userId: r.user_id, name: r.name ?? 'CX user', username: r.username, avatarUrl: r.avatar_url, mediaPaths: r.media_paths, note: r.note, createdAt: r.created_at })),
  };
}

export async function decideSubmission(id: string, publish: boolean, text = ''): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('decide_signal_submission', { p_id: id, p_publish: publish, p_text: text });
  return { error: error?.message ?? null };
}

/** The member whose shot a post carries. */
export interface PostCredit { id: string; name: string; username: string | null; avatarUrl: string | null }

export async function withCredits<T extends { id: string; publisherType?: string; credit?: PostCredit | null }>(items: T[]): Promise<T[]> {
  const ids = items.filter((i) => i.publisherType === 'cx' || i.publisherType === 'self').map((i) => i.id);
  if (ids.length === 0) return items;
  const { data, error } = await supabase.rpc('fetch_post_credits', { p_ids: ids });
  if (error || !Array.isArray(data) || data.length === 0) return items;
  const map = new Map(
    (data as { post_id: string; user_id: string; name: string | null; username: string | null; avatar_url: string | null }[])
      .map((r) => [r.post_id, { id: r.user_id, name: r.name ?? 'CX user', username: r.username, avatarUrl: r.avatar_url }]),
  );
  return items.map((i) => (map.has(i.id) ? { ...i, credit: map.get(i.id)! } : i));
}

export async function fetchFeaturedPostIds(userId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('fetch_featured_post_ids', { p_user_id: userId });
  if (error || !Array.isArray(data)) return [];
  return (data as { post_id: string }[]).map((r) => r.post_id);
}
