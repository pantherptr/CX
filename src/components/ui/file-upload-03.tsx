import { useDropzone } from 'react-dropzone';
import { Camera, Trash2 } from 'lucide-react';
import { useLocale } from '../../lib/i18n';
import { isImageFile, isVideoFile } from '../../lib/media';

export interface PickedFile { file: File; url: string }

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** Drop area + list of the chosen photos / videos (from 21st.dev "file-upload-03", in CX's own classes).
 *  Controlled: the parent keeps the files and their preview URLs. */
export function FileUpload({ files, max, progress, onAdd, onRemove }: {
  files: PickedFile[];
  max: number;
  /** 0..1 per preview url, while sending */
  progress?: Record<string, number> | null;
  onAdd: (files: File[]) => void;
  onRemove: (url: string) => void;
}) {
  const { t } = useLocale();
  const sending = Boolean(progress);
  const full = files.length >= max || sending;
  // No `accept` here: some browsers give HEIC an empty type, so the check is by our own helpers.
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: (dropped) => onAdd(dropped.filter((f) => isImageFile(f) || isVideoFile(f))),
    disabled: full,
    useFsAccessApi: false,
  });

  return (
    <div>
      <div
        {...getRootProps({ 'aria-label': t('Choose a photo or video') })}
        className={`flex flex-col items-center rounded-2xl border border-dashed px-4 text-center transition-colors duration-200 ${
          isDragActive ? 'border-accent-bright bg-accent-bright/10' : 'border-line-strong bg-panel/40'
        } ${full ? 'opacity-50' : 'cursor-pointer'} ${files.length ? 'py-4' : 'py-8'}`}
      >
        <input {...getInputProps({ accept: 'image/*,video/*' })} />
        <span className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-surface text-accent"><Camera size={20} aria-hidden="true" /></span>
        <span className="mt-3 text-body font-semibold text-ink">{t('Choose a photo or video')}</span>
        <span className="mt-0.5 text-caption text-muted">{t('Up to 5 files')}</span>
      </div>

      {files.length > 0 && (
        <ul className="mt-3 space-y-2">
          {files.map(({ file, url }) => (
            <li key={url} className="flex items-center gap-3 rounded-2xl border border-line p-2.5">
              {isVideoFile(file)
                ? <video src={url} muted playsInline preload="metadata" className="h-12 w-12 shrink-0 rounded-xl bg-panel object-cover" />
                : <img src={url} alt="" className="h-12 w-12 shrink-0 rounded-xl bg-panel object-cover" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-detail font-semibold text-ink">{file.name}</span>
                <span className="block text-caption tabular-nums text-muted">{size(file.size)}</span>
                {progress && (
                  <span className="mt-1.5 flex items-center gap-2">
                    <span role="progressbar" aria-label={file.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((progress[url] ?? 0) * 100)} className="h-1.5 flex-1 overflow-hidden rounded-full bg-panel">
                      <span className="block h-full rounded-full bg-accent-bright transition-[width] duration-200" style={{ width: `${(progress[url] ?? 0) * 100}%` }} />
                    </span>
                    <span className="text-caption tabular-nums text-muted">{Math.round((progress[url] ?? 0) * 100)}%</span>
                  </span>
                )}
              </span>
              <button type="button" disabled={sending} onClick={() => onRemove(url)} aria-label={t('Remove')} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:text-danger disabled:opacity-30">
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
