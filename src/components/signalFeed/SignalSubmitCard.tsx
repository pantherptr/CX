import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../Icon';
import { Modal } from '../primitives';
import { useApp } from '../../lib/store';
import { useLocale } from '../../lib/i18n';
import { uiLocale } from '../../lib/i18n/uiLocale';
import { isImageFile, isVideoFile } from '../../lib/media';
import { uploadEmpirePostMedia, mediaKindFromPath } from '../../lib/data/empireFeed';
import { supabase } from '../../lib/supabase';
import { fetchMySubmissions, submitContent, type MySubmission } from '../../lib/data/submissions';

const MAX_FILES = 5;
const STATUS = { pending: 'Waiting for CX', published: 'Published', declined: 'Not picked this time' } as const;
const STEPS = ['You send it', 'CX picks', 'It goes on SIGNAL'] as const;

function Thumb({ path }: { path?: string }) {
  const box = 'h-11 w-11 shrink-0 rounded-xl bg-panel object-cover';
  if (!path) return <span className={box} />;
  const url = supabase.storage.from('empire-post-media').getPublicUrl(path).data.publicUrl;
  return mediaKindFromPath(path) === 'video'
    ? <video src={url} muted playsInline preload="metadata" className={box} />
    : <img src={url} alt="" loading="lazy" className={box} />;
}

/** Where a member's composer used to be: send your best photo / video, CX publishes the ones it picks. */
export function SignalSubmitCard({ userId }: { userId: string }) {
  const { t } = useLocale();
  const { toast } = useApp();
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState<MySubmission[]>([]);
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const refresh = () => void fetchMySubmissions(userId).then(setMine);
  useEffect(refresh, [userId]);

  const add = (list: FileList | null) => {
    const picked = Array.from(list ?? []).filter((f) => isImageFile(f) || isVideoFile(f));
    setFiles((prev) => [...prev, ...picked.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, MAX_FILES));
  };
  const remove = (url: string) => {
    URL.revokeObjectURL(url);
    setFiles((prev) => prev.filter((f) => f.url !== url));
  };

  const send = async () => {
    setSending(true);
    try {
      const paths: string[] = [];
      for (const { file } of files) paths.push((await uploadEmpirePostMedia(file)).path);
      const { error } = await submitContent(paths, note);
      if (error) throw new Error(error);
      files.forEach((f) => URL.revokeObjectURL(f.url));
      setFiles([]); setNote(''); setConsent(false); setOpen(false);
      toast({ title: t('Sent to CX'), desc: t('We will let you know if we publish it.'), icon: 'checkCircle' });
      refresh();
    } catch (e) {
      toast({ title: t('Could not send it'), desc: e instanceof Error ? e.message : undefined, icon: 'info' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="card mb-3 p-4">
      <div className="flex items-center gap-3.5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-bright/15 text-accent"><Icon name="camera" size={22} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-lead font-semibold leading-tight text-ink">{t('Send us your shot')}</span>
          <span className="mt-0.5 block text-detail text-muted">{t('CX publishes the best ones, with your profile.')}</span>
        </span>
      </div>

      <ol className="mt-4 grid grid-cols-3 gap-2">
        {STEPS.map((step, i) => (
          <li key={step} className="border-t-2 border-line pt-2 first:border-accent-bright">
            <span className="block text-caption font-semibold tabular-nums text-accent">{i + 1}</span>
            <span className="block text-caption text-ink-soft">{t(step)}</span>
          </li>
        ))}
      </ol>

      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary mt-4 w-full">
        <Icon name="plus" size={17} />
        {t('Choose a photo or video')}
      </button>

      {mine.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-line pt-3">
          {mine.slice(0, 3).map((s) => (
            <li key={s.id} className="flex items-center gap-3">
              <Thumb path={s.mediaPaths[0]} />
              <span className="min-w-0 flex-1 text-caption text-muted">{new Date(s.createdAt).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' })}</span>
              {s.status === 'published' && s.postId ? (
                <Link to={`/signal/post/${s.postId}`} className="inline-flex min-h-11 items-center gap-1 text-caption font-semibold text-accent">{t(STATUS.published)}<Icon name="chevronRight" size={14} /></Link>
              ) : (
                <span className="rounded-full border border-line px-2.5 py-1 text-caption font-semibold text-ink-soft">{t(STATUS[s.status])}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal open={open} onClose={() => !sending && setOpen(false)} labelledBy="submit-title">
        <div>
          <div className="p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 id="submit-title" className="font-display text-lead font-semibold text-ink">{t('Send us your shot')}</h2>
              <span className="shrink-0 rounded-full bg-panel px-2.5 py-1 text-caption font-semibold tabular-nums text-ink-soft">{files.length}/{MAX_FILES}</span>
            </div>
            <p className="mt-1 text-detail text-muted">{t('Your best photos or a video. If CX picks it, it goes on SIGNAL with your profile.')}</p>

            <input ref={input} type="file" accept="image/*,video/*" multiple className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
            <div className="mt-4" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}>
              {files.length === 0 ? (
                <button type="button" onClick={() => input.current?.click()} className="pressable flex w-full flex-col items-center rounded-2xl border border-dashed border-line-strong bg-panel/40 px-4 py-7 text-center">
                  <span className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-surface text-accent"><Icon name="camera" size={20} /></span>
                  <span className="mt-3 text-body font-semibold text-ink">{t('Choose a photo or video')}</span>
                  <span className="mt-0.5 text-caption text-muted">{t('Up to 5 files')}</span>
                </button>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {files.map(({ file, url }) => (
                    <div key={url} className="relative aspect-square overflow-hidden rounded-xl bg-panel">
                      {isVideoFile(file) ? <video src={url} muted playsInline className="h-full w-full object-cover" /> : <img src={url} alt="" className="h-full w-full object-cover" />}
                      <button type="button" onClick={() => remove(url)} aria-label={t('Remove')} className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-white">
                        <span className="grid h-7 w-7 place-items-center rounded-full bg-black/65"><Icon name="x" size={14} /></span>
                      </button>
                    </div>
                  ))}
                  {files.length < MAX_FILES && (
                    <button type="button" onClick={() => input.current?.click()} className="pressable grid aspect-square place-items-center rounded-xl border border-dashed border-line-strong text-ink-soft">
                      <span className="flex flex-col items-center gap-1 text-caption font-semibold"><Icon name="plus" size={20} />{t('Add')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <label htmlFor="submit-note" className="mt-4 block text-detail font-semibold text-ink">{t('A line about it (optional)')}</label>
            <textarea id="submit-note" value={note} maxLength={500} rows={2} onChange={(e) => setNote(e.target.value)} placeholder={t('Which car, where, when')} className="input mt-1.5 w-full resize-none" />
          </div>

          <div className="border-t border-line bg-panel/40 p-5">
            <label className="flex cursor-pointer items-start gap-3 text-detail text-ink-soft">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-accent-bright" />
              {t('This is my own content and CX may publish it on SIGNAL with my name.')}
            </label>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setOpen(false)} disabled={sending} className="btn btn-secondary shrink-0">{t('Cancel')}</button>
              <button type="button" onClick={send} disabled={sending || files.length === 0 || !consent} className="btn btn-primary min-w-0 flex-1">
                {sending ? t('Sending…') : t('Send to CX')}
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
