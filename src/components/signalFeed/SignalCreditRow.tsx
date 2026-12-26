import { Link } from 'react-router-dom';
import { Icon } from '../Icon';
import { useLocale } from '../../lib/i18n';
import type { PostCredit } from '../../lib/data/submissions';

/** Under a CX post: whose photo / video it is. */
export function SignalCreditRow({ credit, base }: { credit: PostCredit; base: string }) {
  const { t } = useLocale();
  return (
    <Link
      to={`${base}/profile/${credit.id}`}
      onClick={(e) => e.stopPropagation()}
      className="pressable mx-4 mb-3 flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-panel/60 px-3 py-2 transition-colors hover:bg-panel sm:mx-5"
    >
      {credit.avatarUrl ? (
        <img src={credit.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-ink-soft"><Icon name="user" size={18} /></span>
      )}
      <span className="min-w-0">
        <span translate="no" className="block truncate text-[14.5px] font-semibold leading-tight text-ink">{credit.name}</span>
        <span className="mt-0.5 block truncate text-caption text-muted">
          {credit.username ? `@${credit.username} · ` : ''}{t('Picked by CX')}
        </span>
      </span>
      <Icon name="chevronRight" size={16} className="ml-auto shrink-0 text-faint" />
    </Link>
  );
}
