import { Link } from 'react-router-dom';
import { Icon } from '../Icon';
import { useLocale } from '../../lib/i18n';
import { resolveSignalIdentity } from '../../lib/data/signalIdentity';
import { SignalIdentityAvatar, SignalIdentityBadge } from './SignalIdentityBadge';
import type { PostCredit } from '../../lib/data/submissions';

/** Top of a picked shot, like a collab post: the member first, CX with them. */
export function SignalCollabHeader({ credit, base, when }: { credit: PostCredit; base: string; when: string }) {
  const { t } = useLocale();
  const cx = resolveSignalIdentity('cx', '', null);
  const member = `${base}/profile/${credit.id}`;
  const name = 'min-w-0 truncate font-display text-[15.5px] font-semibold leading-tight text-ink hover:underline';
  return (
    <>
      <Link to={member} viewTransition aria-label={credit.name} className="relative shrink-0">
        {credit.avatarUrl ? (
          <img src={credit.avatarUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
        ) : (
          <span className="grid h-10 w-10 place-items-center rounded-full bg-panel text-ink-soft"><Icon name="user" size={20} /></span>
        )}
        <span aria-hidden="true" className="absolute -bottom-1 -right-1.5 rounded-full ring-2 ring-surface">
          <SignalIdentityAvatar identity={cx} size={20} />
        </span>
      </Link>
      <div className="min-w-0 flex-1 pl-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <Link to={member} viewTransition translate="no" className={name}>{credit.name}</Link>
          <span className="shrink-0 text-[13px] text-muted">&amp;</span>
          <Link to={`${base}/profile/cx`} viewTransition className="flex shrink-0 items-center gap-1.5">
            <span className={name}>{cx.name}</span>
            <SignalIdentityBadge identity={cx} />
          </Link>
        </div>
        <div className="mt-0.5 truncate text-[13px] leading-tight text-muted">
          {credit.username ? `@${credit.username} · ` : ''}{when} · {t('Picked by CX')}
        </div>
      </div>
    </>
  );
}
