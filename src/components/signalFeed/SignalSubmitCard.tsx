import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../Icon';
import { Modal } from '../primitives';
import { useApp } from '../../lib/store';
import { useLocale } from '../../lib/i18n';
import { uiLocale } from '../../lib/i18n/uiLocale';
import { isImageFile, isVideoFile } from '../../lib/media';
import { uploadEmpirePostMedia } from '../../lib/data/empireFeed';
import { fetchMySubmissions, submitContent, type MySubmission } from '../../lib/data/submissions';

const MAX_FILES = 5;
const STATUS = { pending: 'Waiting for CX', published: 'Published', declined: 'Not picked this time' } as const;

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
    <div className="card mb-3 p-3.5">
      <button type="button" onClick={() => setOpen(true)} className="pressable flex w-full items-center gap-3 text-left">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-white"><Icon name="camera" size={19} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-ink">{t('Send us your shot')}</span>
          <span className="block text-caption text-muted">{t('CX publishes the best ones, with your profile.')}</span>
        </span>
        <Icon name="chevronRight" size={16} className="shrink-0 text-faint" />
      </button>

      {mine.length > 0 && (
        <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
          {mine.slice(0, 3).map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 text-caption">
              <span className="text-muted">{t('Your shot')} · {new Date(s.createdAt).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' })}</span>
              {s.status === 'published' && s.postId ? (
                <Link to={`/signal/post/${s.postId}`} className="font-semibold text-accent">{t(STATUS.published)}</Link>
              ) : (
                <span className="font-semibold text-ink-soft">{t(STATUS[s.status])}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal open={open} onClose={() => !sending && setOpen(false)} labelledBy="submit-title">
        <div className="p-5">
          <h2 id="submit-title" className="font-display text-lead font-semibold text-ink">{t('Send us your shot')}</h2>
          <p className="mt-1 text-detail text-muted">{t('Your best photos or a video. If CX picks it, it goes on SIGNAL with your profile.')}</p>

          <input ref={input} type="file" accept="image/*,video/*" multiple className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
          <div className="mt-4 grid grid-cols-3 gap-2">
            {files.map(({ file, url }) => (
              <div key={url} className="relative aspect-square overflow-hidden rounded-xl bg-panel">
                {isVideoFile(file) ? <video src={url} muted playsInline className="h-full w-full object-cover" /> : <img src={url} alt="" className="h-full w-full object-cover" />}
                <button type="button" onClick={() => remove(url)} aria-label={t('Remove')} className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white">
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))}
            {files.length < MAX_FILES && (
              <button type="button" onClick={() => input.current?.click()} className="pressable grid aspect-square place-items-center rounded-xl border border-dashed border-line-strong text-ink-soft">
                <span className="flex flex-col items-center gap-1 text-caption font-semibold"><Icon name="plus" size={20} />{t('Add')}</span>
              </button>
            )}
          </div>

          <label htmlFor="submit-note" className="mt-4 block text-detail font-semibold text-ink">{t('A line about it (optional)')}</label>
          <textarea id="submit-note" value={note} maxLength={500} rows={2} onChange={(e) => setNote(e.target.value)} className="input mt-1.5 w-full resize-none" />

          <label className="mt-3 flex items-start gap-3 text-detail text-ink-soft">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-current" />
            {t('This is my own content and CX may publish it on SIGNAL with my name.')}
          </label>

          <button type="button" onClick={send} disabled={sending || files.length === 0 || !consent} className="btn btn-primary mt-4 w-full">
            {sending ? t('Sending…') : t('Send to CX')}
          </button>
        </div>
      </Modal>
    </div>
  );
}
