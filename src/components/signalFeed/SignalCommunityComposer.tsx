import { ActionLabel } from '../ui/loading-button';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icon';
import { Img, useMediaQuery, vibrateTap } from '../motion';
import {
  createEmpirePost, updateEmpirePost, scheduleEmpirePost, uploadEmpirePostMedia, mediaKindFromPath,
  type EmpirePost, type EmpireVehicleRef,
} from '../../lib/data/empireFeed';
import { validateVideoFile, VIDEO_MIME_TYPES, isImageFile, isVideoFile } from '../../lib/media';
import {
  MAX_MEDIA, MAX_BYTES, MAX_VIDEO_BYTES, MAX_VIDEO_DURATION_SEC, ACCEPTED_TYPES, type PendingMedia,
} from './SignalPostComposer';
import { useAuth } from '../../lib/auth';
import { fireConfetti } from '../../lib/confetti';
import { fetchHostCars } from '../../lib/data/cars';
import type { Car } from '../../data/types';
import { ProfileAvatar } from './SignalIdentityBadge';
import { motion, AnimatePresence, useReducedMotion, SPRING_SMOOTH, SPRING_SNAPPY, Tap } from '../motionKit';
import { CONTACT_WARNING, hasContactInfo } from '../../lib/contactGuard';
import { SignalPollEditor, cleanPollOptions } from './SignalPollEditor';
import { createEmpirePoll } from '../../lib/data/empirePolls';
import { useApp } from '../../lib/store';
import { loadHashtags } from '../../lib/data/hashtags';
import { VisibilityPicker } from './VisibilityPicker';
import { CollabPicker, collabAllowed } from './CollabPicker';
import { inviteCollaborator, type CollabInfo, type CollabPerson } from '../../lib/data/collab';
import { DEFAULT_POST_VISIBILITY, fetchMyVisibility, setContentVisibility, type Visibility } from '../../lib/data/privacy';
import { useLocale } from '../../lib/i18n';
import { useSignalPostingOpen } from '../../lib/data/submissions';
import { uiLocale } from '../../lib/i18n/uiLocale';
import { useTeamOnlyPublisher } from './SignalPublisherPicker';

const MAX_COLLAPSED_HEIGHT = 22; // px — matches one line of text-body, before it ever grows
const MAX_TEXTAREA_HEIGHT = 220; // px — caps auto-grow; content beyond this scrolls inside instead

/** SIGNAL Community's own composer — an original CX Rent take on a
 *  native social-app composer (X/Twitter's interaction density and
 *  structure as a reference for UX shape only — no shared branding,
 *  colors, icons or layout copied), replacing what used to be a form-
 *  card shared with Official publishing.
 *
 *  Deliberately its own component rather than a `mode` branch on
 *  `SignalPostComposer`: Official's picker/categories/title genuinely
 *  don't exist here (Community has no editorial system at all — the
 *  server forces `category: 'community'` regardless), and the two now
 *  share nothing UI-shaped worth a common render path. What they DO
 *  share (media staging limits/validation, the upload+publish RPCs) is
 *  imported from `SignalPostComposer` itself rather than duplicated.
 *
 *  One persistent bar, not a modal: collapsed it's just the real avatar
 *  (same identity system as everywhere else in the app — never a
 *  separate SIGNAL one) next to a single line of placeholder text;
 *  tapping/focusing it expands in place (Motion's own `layout`
 *  animation, a soft spring — see motionKit's own guidance on why a
 *  large surface gets `SPRING_SMOOTH` rather than the snappier default)
 *  to a real multi-line textarea with a compact Photo/Video (/Vehicle,
 *  Host-only) icon row and one Publish action. Collapses itself back
 *  down on blur once genuinely empty; a non-empty draft only ever
 *  closes through the explicit ✕, and only after confirming if there's
 *  something to lose.
 *
 *  `editing` reuses this same component in place of a post's own card
 *  (SignalPostCard's "Edit post") — always rendered open, pre-filled,
 *  no collapse behavior (there's nothing to collapse back into there). */
/**
 * Keeps the full-screen composer exactly on the part of the screen you can see. On iPhone, Safari shrinks the
 * visual viewport (and pans the page) while the keyboard comes up; the sheet's top / height are written straight
 * from each visualViewport event — no React state, so no frame where it is a step behind — and the page behind
 * is pinned so it cannot slide under the sheet. The scroll position is given back on close.
 */
function useFullScreenSheet(active: boolean, ref: React.RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    if (!active) return;
    const v = window.visualViewport;
    const place = () => {
      const el = ref.current;
      if (!el) return;
      el.style.top = `${Math.round(v?.offsetTop ?? 0)}px`;
      el.style.height = `${Math.round(v?.height ?? window.innerHeight)}px`;
    };
    place();
    v?.addEventListener('resize', place);
    v?.addEventListener('scroll', place);
    const lockY = window.scrollY;
    const bs = document.body.style;
    const prev = { overflow: bs.overflow, position: bs.position, top: bs.top, width: bs.width };
    bs.overflow = 'hidden';
    bs.position = 'fixed';
    bs.top = `-${lockY}px`;
    bs.width = '100%';
    return () => {
      v?.removeEventListener('resize', place);
      v?.removeEventListener('scroll', place);
      bs.overflow = prev.overflow;
      bs.position = prev.position;
      bs.top = prev.top;
      bs.width = prev.width;
      const root = document.documentElement;
      const before = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      window.scrollTo(0, lockY);
      requestAnimationFrame(() => { window.scrollTo(0, lockY); root.style.scrollBehavior = before; });
    };
  }, [active, ref]);
}

export function SignalCommunityComposer({
  editing,
  expanded = false,
  onExpand,
  onCollapse,
  onCancel,
  onDone,
}: {
  editing?: EmpirePost;
  /** Forces the composer open from outside (e.g. the Quick Control's
   *  "Create Post" shortcut) — the composer also opens itself the
   *  moment the user taps/focuses it directly, so this only matters for
   *  triggering it from elsewhere in the UI. */
  expanded?: boolean;
  /** Fired the moment a still-collapsed composer is focused, so a
   *  caller-owned `expanded` can track reality if it cares to. */
  onExpand?: () => void;
  /** Fired when an empty composer collapses (blur) or a non-empty one
   *  is explicitly dismissed and confirmed — never fired while `editing`. */
  onCollapse?: () => void;
  /** `editing` only — backs out of an edit-in-progress with no confirm,
   *  same as the original form's own Cancel button. Unused otherwise:
   *  the persistent bar's own dismiss is `onCollapse`, above. */
  onCancel?: () => void;
  onDone: (post: EmpirePost) => void;
}) {
  const { profile } = useAuth();
  const teamOnly = useTeamOnlyPublisher();
  // While only CX publishes, a member can change the words of their post but not add files (the database refuses).
  const postingOpen = useSignalPostingOpen();
  const canAddMedia = postingOpen || Boolean(profile?.is_admin || profile?.is_owner);
  const { toast } = useApp();
  const { t } = useLocale();
  const reduceMotion = useReducedMotion();
  const objectUrls = useRef<string[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const blurTimerRef = useRef<number>(0);

  const [focused, setFocused] = useState(false);
  // Tapping the "who can see this" / Collab pickers takes focus off the text box; without this the
  // composer would fold itself away (and the picker with it) before the menu could open.
  const [pickerHold, setPickerHold] = useState(false);
  const draftKey = `signal:draft:${profile?.id ?? 'anon'}`;
  const [body, setBody] = useState(() => {
    if (editing) return editing.body;
    try { return window.localStorage.getItem(draftKey) ?? ''; } catch { return ''; }
  });
  // Publish later: '' = now, otherwise a local date-time ('YYYY-MM-DDTHH:mm').
  const [scheduleAt, setScheduleAt] = useState('');
  const [showSchedule, setShowSchedule] = useState(false);
  // The text of a post in progress is kept on this device, so closing the app doesn't lose it.
  useEffect(() => {
    if (editing) return;
    try {
      if (body.trim()) window.localStorage.setItem(draftKey, body);
      else window.localStorage.removeItem(draftKey);
    } catch { /* storage is optional */ }
  }, [body, draftKey, editing]);
  const [existingPaths, setExistingPaths] = useState<string[]>(editing?.mediaPaths ?? []);
  const [existingUrls, setExistingUrls] = useState<string[]>(editing?.mediaUrls ?? []);
  const [pending, setPending] = useState<PendingMedia[]>([]);
  // 0..1 per pending item while it uploads (shown as a bar on its thumbnail)
  const [uploadProgress, setUploadProgress] = useState<Record<number, number>>({});
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [validatingVideo, setValidatingVideo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justPublished, setJustPublished] = useState(false);

  const [vehiclePickerOpen, setVehiclePickerOpen] = useState(false);
  const [hostCars, setHostCars] = useState<Car[] | null>(null);
  const [loadingCars, setLoadingCars] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<EmpireVehicleRef | null>(editing?.vehicle ?? null);
  const canAttachVehicle = Boolean(profile?.is_host);

  // A poll (2–4 options) rides along with a new post; the post's text is the question.
  const [pollOptions, setPollOptions] = useState<string[] | null>(null);
  const [tagPool, setTagPool] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    loadHashtags().then((tags) => { if (!cancelled) setTagPool(tags); });
    return () => { cancelled = true; };
  }, []);
  const tagTyping = body.match(/(?:^|\s)#([\p{L}\p{N}_]*)$/u);
  const tagPrefix = tagTyping ? `#${tagTyping[1].toLowerCase()}` : null;
  const tagSuggestions = tagPrefix === null ? [] : tagPool.filter((tg) => tg.startsWith(tagPrefix) && tg !== tagPrefix).slice(0, 6);
  const pickTag = (tag: string) => {
    setBody((b) => b.replace(/#[\p{L}\p{N}_]*$/u, `${tag} `));
    textareaRef.current?.focus();
  };
  const pollValid = !pollOptions || (cleanPollOptions(pollOptions).length >= 2 && body.trim().length > 0);
  const totalMedia = existingPaths.length + pending.length;
  // Who may see it — new posts start with followers only.
  const [visibility, setVisibility] = useState<Visibility>(DEFAULT_POST_VISIBILITY);
  // CX Collab: one optional person from your CX Circle, invited once the post is up.
  const [collaborator, setCollaborator] = useState<CollabPerson | null>(null);
  useEffect(() => {
    if (!editing) return;
    let cancelled = false;
    fetchMyVisibility('post', [editing.id]).then((m) => { if (!cancelled) setVisibility(m.get(editing.id) ?? 'public'); });
    return () => { cancelled = true; };
  }, [editing]);
  const isOpen = Boolean(editing) || expanded || focused || pickerHold || body.trim().length > 0 || totalMedia > 0 || Boolean(pollOptions);
  // On a phone, tapping the composer opens it as a focused full-height sheet that follows the keyboard:
  // text on top, tools and Post pinned right above the keyboard — the way every social app does it.
  const isPhone = useMediaQuery('(max-width: 639px)');
  const full = isPhone && isOpen && !editing;
  const sheetRef = useRef<HTMLDivElement>(null);
  // the height this composer takes in the feed, so the feed does not jump up (and back) while the sheet is open
  const feedHeight = useRef(0);
  useLayoutEffect(() => {
    if (!full && sheetRef.current) feedHeight.current = sheetRef.current.offsetHeight;
  });
  useFullScreenSheet(full, sheetRef);
  const canPublish = (body.trim().length > 0 || totalMedia > 0) && pollValid && !submitting;

  useEffect(() => () => objectUrls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => () => window.clearTimeout(blurTimerRef.current), []);

  // Auto-grow — recomputed on every keystroke and whenever the composer
  // opens/closes, capped so a very long draft scrolls inside itself
  // rather than pushing the whole feed down indefinitely.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!isOpen) {
      el.style.height = `${MAX_COLLAPSED_HEIGHT}px`;
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
  }, [body, isOpen]);

  const carToVehicleRef = (car: Car): EmpireVehicleRef => ({
    id: car.id, slug: car.slug, make: car.make, model: car.model, year: car.year,
    city: car.city, pricePerDay: car.pricePerDay, imageUrl: car.images[0] ?? null,
  });

  const openVehiclePicker = () => {
    setVehiclePickerOpen((v) => !v);
    if (!hostCars && !loadingCars && profile?.id) {
      setLoadingCars(true);
      fetchHostCars(profile.id).then(setHostCars).catch(() => setHostCars([])).finally(() => setLoadingCars(false));
    }
  };

  // One picker for photos and videos together: each file is checked by its
  // own kind, and the 4-item limit counts everything accepted so far.
  const addMediaFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setMediaError(null);
    const accepted: PendingMedia[] = [];
    let firstError: string | null = null;
    let hasVideo = false;
    for (const file of Array.from(list)) {
      if (isVideoFile(file)) hasVideo = true;
    }
    if (hasVideo) setValidatingVideo(true);
    try {
      for (const file of Array.from(list)) {
        if (totalMedia + accepted.length >= MAX_MEDIA) {
          firstError ??= `You can add up to ${MAX_MEDIA} items.`;
          break;
        }
        if (isVideoFile(file)) {
          const result = await validateVideoFile(file, { maxBytes: MAX_VIDEO_BYTES, maxDurationSec: MAX_VIDEO_DURATION_SEC });
          if (!result.ok) {
            firstError ??= result.error ?? `"${file.name}" couldn't be added.`;
            continue;
          }
          const preview = URL.createObjectURL(file);
          objectUrls.current.push(preview);
          accepted.push({ file, preview, mediaKind: 'video' });
          continue;
        }
        if (!isImageFile(file)) {
          firstError ??= `“${file.name}” must be a JPEG, PNG or WebP image.`;
          continue;
        }
        if (file.size > MAX_BYTES) {
          firstError ??= `“${file.name}” is larger than 5MB.`;
          continue;
        }
        const preview = URL.createObjectURL(file);
        objectUrls.current.push(preview);
        accepted.push({ file, preview, mediaKind: 'image' });
      }
      if (accepted.length) setPending((p) => [...p, ...accepted]);
      setMediaError(firstError);
    } finally {
      setValidatingVideo(false);
    }
  };

  const removeExisting = (index: number) => {
    setExistingPaths((p) => p.filter((_, i) => i !== index));
    setExistingUrls((u) => u.filter((_, i) => i !== index));
  };

  const removePending = (index: number) => {
    setPending((p) => {
      const target = p[index];
      if (target) URL.revokeObjectURL(target.preview);
      return p.filter((_, i) => i !== index);
    });
    setMediaError(null);
  };

  const resetDraft = () => {
    pickerHoldRef.current = false;
    setPickerHold(false);
    setBody('');
    setCollaborator(null);
    setPollOptions(null);
    pending.forEach((m) => URL.revokeObjectURL(m.preview));
    setPending([]);
    setExistingPaths([]);
    setExistingUrls([]);
    setSelectedVehicle(null);
    setVehiclePickerOpen(false);
    setMediaError(null);
    setError(null);
  };

  // Clicking a toolbar control (Photo/Video/Vehicle/Publish/✕) must never
  // fight the textarea's own blur-to-collapse behavior below — preventing
  // the mousedown's default keeps focus exactly where it already is
  // instead of racing a blur event against the click that follows it.
  const holdFocus = (e: React.MouseEvent) => e.preventDefault();
  const pickerHoldRef = useRef(false);
  const holdForPicker = () => { pickerHoldRef.current = true; setPickerHold(true); };

  const handleFocus = () => {
    window.clearTimeout(blurTimerRef.current);
    pickerHoldRef.current = false;
    setPickerHold(false);
    if (!focused && !expanded) onExpand?.();
    setFocused(true);
  };

  // A short grace window rather than collapsing the instant focus
  // leaves the textarea — opening a file picker (Photo/Video) also
  // blurs it, and by the time this fires, a chosen file has already
  // landed in `pending`, so a real selection never gets mistaken for
  // "the user walked away from an empty composer."
  const handleBlur = () => {
    setFocused(false);
    if (editing) return;
    blurTimerRef.current = window.setTimeout(() => {
      if (pickerHoldRef.current) return;
      if (body.trim().length === 0 && totalMedia === 0) onCollapse?.();
    }, 160);
  };

  const handleClose = () => {
    window.clearTimeout(blurTimerRef.current);
    const hasDraft = body.trim().length > 0 || totalMedia > 0;
    if (hasDraft && !window.confirm('Discard this post?')) return;
    resetDraft();
    setFocused(false);
    pickerHoldRef.current = false;
    setPickerHold(false);
    onCollapse?.();
  };

  const handleSubmit = async () => {
    if (!canPublish) return;
    if (hasContactInfo(body)) {
      setError(CONTACT_WARNING);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const uploaded: string[] = [];
      for (let i = 0; i < pending.length; i += 1) {
        const { path } = await uploadEmpirePostMedia(pending[i].file, (f) => setUploadProgress((p) => ({ ...p, [i]: f })));
        uploaded.push(path);
      }
      const mediaPaths = [...existingPaths, ...uploaded];
      const input = {
        category: 'community' as const, body: body.trim(), mediaPaths, publisherType: (teamOnly ? 'cx' : 'self') as 'cx' | 'self',
        vehicleId: selectedVehicle?.id ?? null,
      };
      if (scheduleAt && !editing) {
        const when = new Date(scheduleAt);
        const sched = await scheduleEmpirePost(input, when);
        if (sched.error) {
          setError(sched.error);
          return;
        }
        toast({ title: t('Post scheduled'), desc: when.toLocaleString(uiLocale(), { dateStyle: 'medium', timeStyle: 'short' }), icon: 'check' });
        resetDraft();
        setScheduleAt('');
        setShowSchedule(false);
        onCollapse?.();
        return;
      }
      const result = editing ? await updateEmpirePost(editing.id, input) : await createEmpirePost(input);
      if (result.error || !result.post) {
        setError(result.error ?? 'Something went wrong — try again.');
        return;
      }
      let collab: CollabInfo | null = null;
      if (!editing && collaborator && collabAllowed(visibility)) {
        // The visibility is stored first: Collab only exists on public / followers content.
        await setContentVisibility('post', result.post.id, visibility);
        const inv = await inviteCollaborator('post', result.post.id, collaborator.id);
        if (inv.error) toast({ title: 'The post is up, but the invitation could not be sent', desc: inv.error, icon: 'info' });
        else collab = { status: 'pending', primary: { id: profile?.id ?? '', name: profile?.full_name || 'CX user', username: profile?.username ?? null }, collaborator };
      } else {
        void setContentVisibility('post', result.post.id, visibility);
      }
      if (!editing && pollOptions) {
        const pr = await createEmpirePoll(result.post.id, cleanPollOptions(pollOptions));
        if (pr.error) toast({ title: 'The post is up, but the poll could not be added', desc: pr.error, icon: 'info' });
      }
      // create_empire_post returns a bare row with no joined author
      // columns (see mapCreatedPost) — Official's own composer got away
      // with leaving those blank because it always did a full `refresh()`
      // afterward, which re-fetches through the real join. This composer
      // prepends the post locally instead (no reload, no scroll jump —
      // see SignalCommunityComposer's own header comment), so a blank
      // name/avatar would actually be visible; filled in here from the
      // real signed-in profile already on hand, same reasoning the
      // original code already applied to `vehicle`.
      const finalPost: EmpirePost = editing ? {
        ...result.post,
        likeCount: editing.likeCount, commentCount: editing.commentCount, saveCount: editing.saveCount,
        viewCount: editing.viewCount, shareCount: editing.shareCount, likedByMe: editing.likedByMe, savedByMe: editing.savedByMe,
        authorUsername: editing.authorUsername,
        authorIsOwner: editing.authorIsOwner, authorIsAdmin: editing.authorIsAdmin,
        authorIsHost: editing.authorIsHost, authorIsVerifiedClient: editing.authorIsVerifiedClient,
        pinnedToProfile: editing.pinnedToProfile, isArchived: editing.isArchived,
        vehicle: selectedVehicle,
        collab: collabAllowed(visibility) ? editing.collab ?? null : null,
      } : {
        ...result.post,
        authorName: profile?.full_name || 'CX Rent user',
        authorAvatarUrl: profile?.avatar_url ?? null,
        authorUsername: profile?.username ?? null,
        authorRole: profile?.is_host ? 'host' : 'client',
        authorIsOwner: Boolean(profile?.is_owner),
        authorIsAdmin: Boolean(profile?.is_admin),
        authorIsHost: Boolean(profile?.is_host),
        authorIsVerifiedClient: Boolean(profile?.is_verified_client),
        vehicle: selectedVehicle,
        collab,
      };
      if (!editing) {
        vibrateTap();
        void fireConfetti();
        setJustPublished(true);
        window.setTimeout(() => setJustPublished(false), 260);
        resetDraft();
      }
      onDone(finalPost);
    } finally {
      setSubmitting(false);
      setUploadProgress({});
    }
  };

  const avatarFallback = (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-panel text-ink-soft">
      <Icon name="user" size={19} />
    </span>
  );

  const node = (
    <motion.div
      ref={sheetRef}
      layout={!reduceMotion && !full}
      transition={SPRING_SMOOTH}
      className={
        full
          ? 'fixed inset-x-0 top-0 z-[260] flex h-[100dvh] animate-sheet-in flex-col overflow-y-auto overscroll-contain bg-surface px-4 pb-0 pt-[max(0.75rem,env(safe-area-inset-top))]'
          : `relative mb-3 rounded-2xl border border-line bg-surface px-3.5 shadow-hair ${isOpen ? 'py-3.5' : 'py-3.5 transition-colors hover:border-line-strong'}`
      }
    >
      {!isOpen && (
        <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center">
          <label aria-label="Add photo or video" className="pressable grid h-10 w-10 cursor-pointer place-items-center rounded-full text-accent-700 transition-colors hover:bg-accent-050">
            <Icon name="image" size={21} />
            <input
              type="file"
              accept={[...ACCEPTED_TYPES, ...VIDEO_MIME_TYPES].join(',')}
              multiple
              className="hidden"
              onChange={(e) => { void addMediaFiles(e.target.files); e.target.value = ''; }}
            />
          </label>
          {!editing && (
            <Tap onClick={() => setPollOptions(['', ''])} aria-label="Add a poll" className="grid h-10 w-10 place-items-center rounded-full text-accent-700 transition-colors hover:bg-accent-050">
              <Icon name="chart" size={21} />
            </Tap>
          )}
        </div>
      )}
      <div className={`flex gap-3 ${full ? 'flex-1 items-stretch' : 'items-start'}`}>
        <span className="shrink-0 self-start">
          {profile?.avatar_url ? (
            <ProfileAvatar src={profile.avatar_url} size={40} />
          ) : avatarFallback}
        </span>

        <div className={`min-w-0 flex-1 ${full ? 'flex flex-col' : ''}`}>
          <textarea
            ref={textareaRef}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onFocus={handleFocus}
            onBlur={handleBlur}
            placeholder="Share something…"
            rows={1}
            className={`mt-[9px] w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-[16px] leading-[22px] text-ink placeholder:text-muted focus:outline-none focus:ring-0 ${isOpen ? '' : 'pr-24'}`}
            style={{ height: full ? undefined : MAX_COLLAPSED_HEIGHT, minHeight: full ? 120 : undefined, maxHeight: full ? undefined : MAX_TEXTAREA_HEIGHT, overflowY: 'auto' }}
          />

          {tagSuggestions.length > 0 && (
            <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto">
              {tagSuggestions.map((tg) => (
                <button
                  key={tg}
                  type="button"
                  onMouseDown={holdFocus}
                  onClick={() => pickTag(tg)}
                  className="pressable shrink-0 rounded-full bg-accent-050 px-3 py-1.5 text-detail font-semibold text-accent-700"
                >
                  {tg}
                </button>
              ))}
            </div>
          )}

          <AnimatePresence initial={false}>
            {isOpen && (existingUrls.length > 0 || pending.length > 0) && (
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
                transition={SPRING_SMOOTH}
                className="overflow-hidden"
              >
                <div className="mt-2.5 flex gap-2 overflow-x-auto no-scrollbar">
                  {existingUrls.map((url, i) => {
                    const isVideo = mediaKindFromPath(url) === 'video';
                    return (
                      <div key={`existing-${url}`} className="group relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-2xl bg-panel">
                        {isVideo ? (
                          <video src={url} muted playsInline className="h-full w-full object-cover" />
                        ) : (
                          <Img
                            src={url}
                            alt=""
                            className="h-full w-full object-cover"
                            fallback={<span className="grid h-full w-full place-items-center text-muted"><Icon name="image" size={14} /></span>}
                          />
                        )}
                        {isVideo && (
                          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/20">
                            <Icon name="play" size={14} className="text-white" />
                          </div>
                        )}
                        <button
                          onMouseDown={holdFocus}
                          onClick={() => removeExisting(i)}
                          aria-label="Remove media"
                          className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white"
                        >
                          <Icon name="x" size={11} />
                        </button>
                      </div>
                    );
                  })}
                  {pending.map((media, i) => (
                    <div key={media.preview} className="group relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-2xl bg-panel">
                      {media.mediaKind === 'video' ? (
                        <video src={media.preview} muted playsInline className="h-full w-full object-cover" />
                      ) : (
                        <img src={media.preview} alt="" className="h-full w-full object-cover" />
                      )}
                      {media.mediaKind === 'video' && (
                        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/20">
                          <Icon name="play" size={14} className="text-white" />
                        </div>
                      )}
                      {submitting && uploadProgress[i] !== undefined && (
                        <div className="absolute inset-x-0 bottom-0 bg-black/55 px-1.5 pb-1.5 pt-1" role="progressbar" aria-valuenow={Math.round(uploadProgress[i] * 100)} aria-valuemin={0} aria-valuemax={100}>
                          <div className="h-1 overflow-hidden rounded-full bg-white/30">
                            <div className="h-full rounded-full bg-accent-bright transition-[width] duration-150" style={{ width: `${Math.round(uploadProgress[i] * 100)}%` }} />
                          </div>
                          <p className="mt-0.5 text-center text-[10px] font-semibold tabular-nums text-white">{Math.round(uploadProgress[i] * 100)}%</p>
                        </div>
                      )}
                      <button
                        onMouseDown={holdFocus}
                        onClick={() => removePending(i)}
                        aria-label="Remove media"
                        className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white"
                      >
                        <Icon name="x" size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {isOpen && !editing && pollOptions && (
            <>
              <SignalPollEditor options={pollOptions} onChange={setPollOptions} onRemove={() => setPollOptions(null)} />
              {!pollValid && (
                <p className="mt-2 text-caption font-medium text-ink-soft">
                  {body.trim().length === 0 ? 'Write the poll question above, then add at least two options.' : 'Add at least two options to publish the poll.'}
                </p>
              )}
            </>
          )}

          {isOpen && (
            <div className="mt-3 flex items-center gap-2" onPointerDownCapture={holdForPicker}>
              <span className="text-caption text-faint">{t('Who can see this')}</span>
              <VisibilityPicker value={visibility} onChange={setVisibility} disabled={submitting} />
            </div>
          )}

          {isOpen && !editing && showSchedule && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-caption text-faint">{t('Publish later')}</span>
              <input
                type="datetime-local"
                value={scheduleAt}
                min={new Date(Date.now() + 5 * 60_000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16)}
                onChange={(e) => setScheduleAt(e.target.value)}
                className="rounded-xl border border-line bg-bg px-3 py-2 text-detail text-ink"
              />
              {scheduleAt && (
                <button type="button" onClick={() => setScheduleAt('')} className="text-caption font-semibold text-muted underline">
                  {t('Post now instead')}
                </button>
              )}
            </div>
          )}

          {isOpen && !editing && (
            <div className="mt-2" onPointerDownCapture={holdForPicker}>
              <CollabPicker value={collaborator} onChange={setCollaborator} visibility={visibility} disabled={submitting} />
            </div>
          )}

          {mediaError && (
            <p className="mt-1.5 text-caption font-medium text-danger">
              {mediaError}
              {/Creator/.test(mediaError) && (
                <>
                  {' '}
                  <a href="/signal/creator" className="underline underline-offset-2">{t('See Creator')}</a>
                </>
              )}
            </p>
          )}
          {error && <p className="mt-1.5 text-caption font-medium text-danger">{error}</p>}

          <AnimatePresence initial={false}>
            {isOpen && (
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
                transition={SPRING_SMOOTH}
                className={full ? 'sticky bottom-0 mt-auto overflow-hidden bg-surface pb-[max(0.5rem,env(safe-area-inset-bottom))]' : 'overflow-hidden'}
              >
                {!editing && body.trim().length > 0 && (
                  <p className="mt-2 flex items-center gap-1.5 text-caption text-faint">
                    <Icon name="check" size={12} /> Draft saved on this device
                  </p>
                )}
                <div className="mt-3 flex items-center gap-1 border-t border-line pt-3">
                  {canAddMedia && <label
                    onMouseDown={holdFocus}
                    aria-label="Add photo or video"
                    className={`pressable inline-flex min-h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-accent-050 px-4 text-detail font-semibold text-accent-700 transition-colors hover:bg-accent-100 ${totalMedia >= MAX_MEDIA || validatingVideo ? 'pointer-events-none opacity-40' : ''}`}
                  >
                    {validatingVideo ? <span className="skeleton h-4 w-4 rounded-full" /> : <Icon name="image" size={20} />}
                    {validatingVideo ? 'Checking…' : 'Photo / Video'}
                    <input
                      type="file"
                      accept={[...ACCEPTED_TYPES, ...VIDEO_MIME_TYPES].join(',')}
                      multiple
                      className="hidden"
                      onChange={(e) => { void addMediaFiles(e.target.files); e.target.value = ''; }}
                    />
                  </label>}
                  {full && canAddMedia && (
                    // straight to the phone's camera: most posts are made on the spot
                    <label
                      onMouseDown={holdFocus}
                      aria-label="Take a photo"
                      className={`pressable grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full text-accent-700 transition-colors hover:bg-accent-050 ${totalMedia >= MAX_MEDIA || validatingVideo ? 'pointer-events-none opacity-40' : ''}`}
                    >
                      <Icon name="camera" size={20} />
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => { void addMediaFiles(e.target.files); e.target.value = ''; }}
                      />
                    </label>
                  )}
                  {!editing && (
                    <Tap
                      onMouseDown={holdFocus}
                      onClick={() => setPollOptions((p) => (p ? null : ['', '']))}
                      aria-pressed={Boolean(pollOptions)}
                      aria-label="Add a poll"
                      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-accent-050 ${pollOptions ? 'bg-accent-050 text-accent-700' : 'text-accent-700'}`}
                    >
                      <Icon name="chart" size={20} />
                    </Tap>
                  )}
                  {canAttachVehicle && (
                    <Tap
                      onMouseDown={holdFocus}
                      onClick={openVehiclePicker}
                      aria-expanded={vehiclePickerOpen}
                      aria-label="Attach vehicle"
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-accent-700 transition-colors hover:bg-accent-050"
                    >
                      <Icon name="car" size={20} fill={Boolean(selectedVehicle)} />
                    </Tap>
                  )}

                  {!editing && (
                    <Tap
                      onMouseDown={holdFocus}
                      onClick={() => setShowSchedule((v) => !v)}
                      aria-pressed={showSchedule || Boolean(scheduleAt)}
                      aria-label={t('Publish later')}
                      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-accent-050 ${scheduleAt ? 'bg-accent-050 text-accent-700' : 'text-accent-700'}`}
                    >
                      <Icon name="clock" size={20} />
                    </Tap>
                  )}

                  <span className="flex-1" />

                  <Tap
                    onMouseDown={holdFocus}
                    onClick={handleSubmit}
                    disabled={!canPublish}
                    animate={{ scale: justPublished ? 1.05 : 1 }}
                    transition={{ scale: SPRING_SNAPPY }}
                    className={`min-h-10 rounded-full px-5 py-2 text-[15px] font-semibold transition-colors ${
                      canPublish ? 'bg-ink text-white hover:bg-ink/90' : 'bg-panel text-faint'
                    }`}
                  >
                    <ActionLabel busy={submitting} busyLabel="Posting…">{editing ? t('Save') : scheduleAt ? t('Schedule') : 'Post'}</ActionLabel>
                  </Tap>

                  {editing ? (
                    <button
                      type="button"
                      onMouseDown={holdFocus}
                      onClick={onCancel}
                      className="pressable min-h-10 shrink-0 rounded-full px-4 text-[15px] font-semibold text-muted hover:bg-panel hover:text-ink"
                    >
                      {t('Cancel')}
                    </button>
                  ) : (
                    <button
                      onMouseDown={holdFocus}
                      onClick={handleClose}
                      aria-label="Close composer"
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-panel hover:text-ink"
                    >
                      <Icon name="x" size={18} />
                    </button>
                  )}
                </div>

                {canAttachVehicle && vehiclePickerOpen && (
                  <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto rounded-xl border border-line bg-panel p-2">
                    {loadingCars ? (
                      <p className="px-2 py-3 text-detail text-muted">Loading your vehicles…</p>
                    ) : !hostCars || hostCars.length === 0 ? (
                      <p className="px-2 py-3 text-detail text-muted">You don't have any listed vehicles yet.</p>
                    ) : (
                      hostCars.map((car) => {
                        const isSelected = selectedVehicle?.id === car.id;
                        return (
                          <button
                            key={car.id}
                            type="button"
                            onMouseDown={holdFocus}
                            onClick={() => { setSelectedVehicle(isSelected ? null : carToVehicleRef(car)); setVehiclePickerOpen(false); }}
                            className={`pressable flex shrink-0 flex-col overflow-hidden rounded-lg border text-left transition-colors ${
                              isSelected ? 'border-accent ring-2 ring-accent-100' : 'border-line hover:border-line-strong'
                            }`}
                            style={{ width: 108 }}
                          >
                            <span className="block h-16 w-full bg-surface">
                              {car.images[0] && (
                                <Img
                                  src={car.images[0]}
                                  alt=""
                                  className="h-full w-full object-cover"
                                  fallback={<span className="grid h-full w-full place-items-center text-muted"><Icon name="car" size={18} /></span>}
                                />
                              )}
                            </span>
                            <span className="truncate px-1.5 py-1 text-[11px] font-semibold text-ink">{car.make} {car.model}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}

                {selectedVehicle && !vehiclePickerOpen && (
                  <div className="mt-2 flex items-center gap-2 rounded-xl bg-panel px-2.5 py-1.5">
                    {selectedVehicle.imageUrl && (
                      <Img
                        src={selectedVehicle.imageUrl}
                        alt=""
                        className="h-7 w-7 rounded-md object-cover"
                        fallback={<span className="grid h-7 w-7 place-items-center rounded-md bg-surface text-muted"><Icon name="car" size={13} /></span>}
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate text-caption font-medium text-ink">
                      {selectedVehicle.make} {selectedVehicle.model} · {selectedVehicle.year}
                    </span>
                    <button onMouseDown={holdFocus} onClick={() => setSelectedVehicle(null)} aria-label="Remove vehicle" className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted hover:text-danger">
                      <Icon name="x" size={12} />
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
  // The full-screen sheet is drawn on <body>: `position: fixed` inside the feed's transformed wrappers is
  // relative to them, which is what let the feed show through and the toolbar float mid-screen.
  return full ? (
    <>
      <div aria-hidden="true" className="mb-3" style={{ height: feedHeight.current }} />
      {createPortal(node, document.body)}
    </>
  ) : node;
}
