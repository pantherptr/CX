import { useEffect, useState } from 'react';
import { useApp } from '../../lib/store';
import { uiLocale } from '../../lib/i18n/uiLocale';
import { supabase } from '../../lib/supabase';
import { mediaKindFromPath } from '../../lib/data/empireFeed';
import {
  fetchTeamSubmissions, decideSubmission, useSignalPostingOpen, setSignalPostingOpen, type TeamSubmission,
} from '../../lib/data/submissions';

const urlFor = (path: string) => supabase.storage.from('empire-post-media').getPublicUrl(path).data.publicUrl;

/** What members sent for SIGNAL: publish it in Community under their name, or pass. */
export function SubmissionsPanel() {
  const { toast } = useApp();
  const [items, setItems] = useState<TeamSubmission[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const openNow = useSignalPostingOpen();
  const [open, setOpen] = useState(openNow);
  useEffect(() => setOpen(openNow), [openNow]);

  const refresh = () => void fetchTeamSubmissions().then((r) => { setItems(r.items); setError(r.error); });
  useEffect(refresh, []);

  const decide = async (id: string, publish: boolean) => {
    setBusy(id);
    const r = await decideSubmission(id, publish, text[id] ?? items?.find((s) => s.id === id)?.note ?? '');
    setBusy(null);
    if (r.error) { toast({ title: 'Could not save', desc: r.error, icon: 'info' }); return; }
    toast({ title: publish ? 'Published in Community' : 'Passed', icon: 'checkCircle' });
    refresh();
  };

  const toggle = async () => {
    if (!open && !window.confirm('Let every member post and add stories on their own again?')) return;
    const r = await setSignalPostingOpen(!open);
    if (r.error) toast({ title: 'Could not save', desc: r.error, icon: 'info' });
    else setOpen(!open);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-detail font-semibold text-ink">{open ? 'Everyone can post' : 'Only the team posts'}</p>
          <p className="text-caption text-muted">{open ? 'Members publish posts and stories on their own.' : 'Members send their shot here and you choose.'}</p>
        </div>
        <button type="button" onClick={toggle} className="btn btn-secondary btn-sm">{open ? 'Back to team only' : 'Open posting to everyone'}</button>
      </div>

      {error && <p role="alert" className="text-detail text-danger">Could not load: {error}. Has migration 0152 been run?</p>}
      {items && !error && items.length === 0 && <p className="py-10 text-center text-detail text-muted">Nothing waiting.</p>}

      {items?.map((s) => (
        <article key={s.id} className="card overflow-hidden">
          <header className="flex items-center gap-3 p-4">
            {s.avatarUrl ? <img src={s.avatarUrl} alt="" className="h-10 w-10 rounded-full object-cover" /> : <span className="h-10 w-10 rounded-full bg-panel" />}
            <div className="min-w-0">
              <p className="truncate text-detail font-semibold text-ink">{s.name}{s.username ? ` · @${s.username}` : ''}</p>
              <p className="text-caption text-muted">{new Date(s.createdAt).toLocaleString(uiLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
            </div>
          </header>
          {s.note && <p className="px-4 pb-3 text-detail text-ink-soft">“{s.note}”</p>}
          <div className={`grid gap-1 ${s.mediaPaths.length > 1 ? 'grid-cols-2' : ''}`}>
            {s.mediaPaths.map((p) =>
              mediaKindFromPath(p) === 'video'
                ? <video key={p} src={urlFor(p)} controls playsInline preload="metadata" className="max-h-[420px] w-full bg-black" />
                : <img key={p} src={urlFor(p)} alt="" loading="lazy" className="max-h-[420px] w-full object-cover" />,
            )}
          </div>
          <div className="space-y-2 p-4">
            <label htmlFor={`text-${s.id}`} className="block text-detail font-semibold text-ink">Post text (optional)</label>
            <textarea id={`text-${s.id}`} rows={2} value={text[s.id] ?? s.note} onChange={(e) => setText((t) => ({ ...t, [s.id]: e.target.value }))} className="input w-full resize-none" />
            <div className="flex gap-2">
              <button type="button" disabled={busy === s.id} onClick={() => decide(s.id, true)} className="btn btn-primary btn-sm flex-1">Publish in Community</button>
              <button type="button" disabled={busy === s.id} onClick={() => decide(s.id, false)} className="btn btn-secondary btn-sm">Pass</button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
