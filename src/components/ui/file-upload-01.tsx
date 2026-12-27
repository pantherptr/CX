import { useState, type ReactNode } from 'react';
import { CircleHelp } from 'lucide-react';
import { useLocale } from '../../lib/i18n';

/** The dialog frame from 21st.dev "file-upload-01": heading, body, and a footer bar with help on the left
 *  and the actions on the right. Help opens in place (a hover tooltip does nothing on a phone). */
export function UploadDialog({ titleId, title, text, badge, help, children, consent, actions }: {
  titleId: string;
  title: string;
  text: string;
  badge?: ReactNode;
  help: string;
  children: ReactNode;
  consent?: ReactNode;
  actions: ReactNode;
}) {
  const { t } = useLocale();
  const [showHelp, setShowHelp] = useState(false);
  return (
    <div>
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="font-display text-lead font-semibold text-ink">{title}</h2>
          {badge}
        </div>
        <p className="mt-1 text-detail text-muted">{text}</p>
        {children}
      </div>

      <div className="border-t border-line bg-panel/40 px-5 pb-5 pt-4">
        {consent}
        {showHelp && <p id={`${titleId}-help`} className="mt-3 rounded-xl border border-line bg-surface p-3 text-caption text-ink-soft">{help}</p>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setShowHelp((v) => !v)} aria-expanded={showHelp} aria-controls={`${titleId}-help`} className="inline-flex min-h-11 items-center gap-1.5 text-detail font-semibold text-muted hover:text-ink">
            <CircleHelp size={16} aria-hidden="true" />
            {t('Need help?')}
          </button>
          <div className="ml-auto flex gap-2">{actions}</div>
        </div>
      </div>
    </div>
  );
}
