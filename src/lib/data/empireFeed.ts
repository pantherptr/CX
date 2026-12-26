import { rememberPosts } from './seedCache';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../supabase';
import { useAuth } from '../auth';
import { roleFromFlags, blockedIdSet, type ParticipantRole } from './messages';
import type { SignalPublisherType } from './signalIdentity';
import { fetchSignalDemoPosts } from './signalDemo';
import { withoutHidden } from './privacy';
import { withCollabs, type CollabInfo } from './collab';
import { withCredits, fetchFeaturedPostIds, type PostCredit } from './submissions';
import { planImageUpload, withVariantPaths } from '../imageVariants';
import { shrinkImage } from '../shrinkImage';

/**
 * SIGNAL — the official CX Rent social/news feed (renamed from "Empire";
 * this file, its tables and its RPCs deliberately kept their original
 * `empire_*`/`Empire*` names — internal implementation details invisible
 * to users, not worth the migration risk of renaming a working schema for
 * a UI-facing rebrand; see supabase/migrations/0040_empire_feed.sql).
 * Owner/Admin publish (news, announcements, new vehicles, events, offers);
 * every signed-in user can view, like, comment, save and share. All
 * writes go through security-definer RPCs — `is_admin()` gates posting/
 * editing/deleting/pinning and already returns true for the Owner too.
 * This file never inserts/updates/deletes a table directly, only ever
 * calls `.rpc(...)`, matching the rest of the app's data-access convention.
 */

// 'community' is never user-chosen — the server forces it on every
// self-published post (see create_empire_post/update_empire_post) since
// Community has no editorial category system at all; it exists purely
// so the column keeps a real, honest value instead of a borrowed
// official one. EMPIRE_CATEGORIES below (the Official composer/filter's
// own options) deliberately excludes it.
export type EmpireCategory = 'news' | 'update' | 'new_car' | 'feature' | 'event' | 'offer' | 'announcement' | 'exclusive' | 'community';

export const EMPIRE_CATEGORIES: { value: EmpireCategory; label: string }[] = [
  { value: 'news', label: 'News' },
  { value: 'update', label: 'Update' },
  { value: 'new_car', label: 'New Car' },
  { value: 'feature', label: 'Feature' },
  { value: 'event', label: 'Event' },
  { value: 'offer', label: 'Offer' },
  { value: 'announcement', label: 'Announcement' },
  { value: 'exclusive', label: 'Exclusive' },
];

const MEDIA_BUCKET = 'empire-post-media';
const FEED_PAGE_SIZE = 20;

/** The body of a Signal Spotlight's team post — it carries no text of its own;
 *  the card is drawn from the Spotlight entry. Lists that aren't showing the
 *  special card (Official, search, profiles) drop these posts. */
export const SPOTLIGHT_POST_MARKER = '[[signal-spotlight]]';
export const withoutSpotlightPosts = <T extends { body: string }>(rows: T[]): T[] => rows.filter((r) => r.body !== SPOTLIGHT_POST_MARKER);

/** What a normal feed list shows: no Spotlight marker posts, nothing the viewer may not see. */
/** Posts by people I blocked never show up in my feeds. */
const withoutBlocked = async <T extends { authorId: string }>(rows: T[]): Promise<T[]> => {
  const blocked = await blockedIdSet().catch(() => new Set<string>());
  return blocked.size ? rows.filter((r) => !blocked.has(r.authorId)) : rows;
};
const viewablePosts = async (rows: EmpirePost[]): Promise<EmpirePost[]> => withCollabs('post', await withoutHidden('post', await withoutBlocked(withoutSpotlightPosts(rows))));


/** `create_empire_post` rejects an empty body, but a post may be just a photo or
 *  video. A media-only post is stored with this invisible character instead;
 *  every row read from the database goes through `fromStoredBody` so the rest
 *  of the app only ever sees an empty string. */
export const BLANK_BODY = '\u200B';
export const toStoredBody = (body: string) => (body.trim() === '' ? BLANK_BODY : body);
export const fromStoredBody = (body: string) => body.replace(/\u200B/g, '');

export interface EmpirePost {
  id: string;
  /** CX Collab: the second person on this post (accepted), or a pending invitation (author only). */
  collab?: CollabInfo | null;
  /** The member a CX post features (their photo / video), shown under the media. */
  credit?: PostCredit | null;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
  /** `null` until the real author has chosen one — see
   *  setSignalUsername in signalProfile.ts. Not returned by every read
   *  RPC yet (pinned/featured/trending/saved/search still predate this);
   *  mapEmpirePost defaults those to null, same pattern already used for
   *  `vehicle`. */
  authorUsername: string | null;
  /** Always 'owner' or 'admin' in practice — only they can author a post
   *  — but typed as the same union messages.ts uses so `<VerifiedBadge>`
   *  takes it directly with no cast. */
  authorRole: ParticipantRole;
  /** Only meaningful for a `publisherType === 'self'` post (any signed-in
   *  user publishing under their own real identity) — used by
   *  `resolveSignalIdentity` to pick the right badge, so an Owner/Admin
   *  posting as themselves (not the fixed 'owner' voice) still shows
   *  their real tier instead of falling through to a plain Client mark.
   *  Sourced live from the author's own current profile flags on every
   *  fetch, never stored on the post itself. */
  authorIsOwner: boolean;
  authorIsAdmin: boolean;
  authorIsHost: boolean;
  authorIsVerifiedClient: boolean;
  category: EmpireCategory;
  title: string | null;
  body: string;
  mediaPaths: string[];
  mediaUrls: string[];
  isPinned: boolean;
  isFeatured: boolean;
  /** A regular publisher's own "pin to my profile" — distinct from
   *  `isPinned` (the single, global, Owner/Admin "Pinned Announcement").
   *  At most one true per author, enforced server-side. Only returned by
   *  the RPCs that actually need it (feed, post-by-id, posts-by-author);
   *  falls back to `false` elsewhere — see mapEmpirePost. */
  pinnedToProfile: boolean;
  /** Hidden from the public feed/other viewers' view of the profile, but
   *  still visible to its own author (fetch_empire_posts_by_author's own
   *  author-scoped exception) — never deleted. */
  isArchived: boolean;
  commentsDisabled: boolean;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
  likeCount: number;
  commentCount: number;
  saveCount: number;
  viewCount: number;
  /** Real completed-share events (native share sheet or copy-link) — see
   *  incrementEmpirePostShare. None of these four counts are shown to
   *  regular users; SignalPostCard only surfaces them in its
   *  Owner/Admin-only "Post performance" line. */
  shareCount: number;
  likedByMe: boolean;
  savedByMe: boolean;
  /** Which of SIGNAL's three voices this post is permanently recorded
   *  as speaking under — see signalIdentity.ts. Independent of
   *  `authorId`/`authorName`, which stay the real audit trail of which
   *  admin account clicked publish. */
  publisherType: SignalPublisherType;
  /** A reference to one of the author's own real CX Rent vehicle
   *  listings — resolved live from `cars`/`car_images` at read time
   *  (see 0052_signal_follow_and_vehicle_posts.sql), never a copy of
   *  vehicle data. `null` for every ordinary post. */
  vehicle: EmpireVehicleRef | null;
  /** True only for a row from SIGNAL's demo content engine (see
   *  signalDemo.ts) — a fully separate table, never a real post. Absent/
   *  false for every real post. Only ever read to route an action
   *  (Respect/Save) to the demo-specific RPC instead of the real one;
   *  never used to change what's rendered — a demo post must look
   *  exactly like a real one. */
  isDemo?: boolean;
}

export interface EmpireVehicleRef {
  id: string;
  slug: string;
  make: string;
  model: string;
  year: number;
  city: string;
  pricePerDay: number;
  imageUrl: string | null;
}

interface EmpireVehicleRefRow {
  id: string;
  slug: string;
  make: string;
  model: string;
  year: number;
  city: string;
  price_per_day: number;
  image_url: string | null;
}

function mapVehicleRef(row: EmpireVehicleRefRow | null | undefined): EmpireVehicleRef | null {
  if (!row) return null;
  return {
    id: row.id, slug: row.slug, make: row.make, model: row.model, year: row.year,
    city: row.city, pricePerDay: row.price_per_day, imageUrl: row.image_url,
  };
}

interface EmpirePostRow {
  id: string;
  author_id: string;
  author_name: string | null;
  author_avatar_url: string | null;
  author_username?: string | null;
  author_is_owner: boolean;
  author_is_admin: boolean;
  author_is_host: boolean;
  author_is_verified_client: boolean;
  category: EmpireCategory;
  title: string | null;
  body: string;
  media_paths: string[];
  is_pinned: boolean;
  is_featured: boolean;
  /** Only actually present on rows from RPCs that select it — absent
   *  (undefined at runtime) from the older pinned/featured/trending/
   *  saved/search functions, same as `vehicle` below; mapEmpirePost
   *  defaults both to false/null rather than assuming every RPC has
   *  caught up. */
  pinned_to_profile?: boolean;
  is_archived?: boolean;
  comments_disabled: boolean;
  created_at: string;
  updated_at: string;
  edited_at: string | null;
  like_count: number;
  comment_count: number;
  save_count: number;
  view_count: number;
  share_count: number;
  liked_by_me: boolean;
  saved_by_me: boolean;
  publisher_type: SignalPublisherType;
  vehicle: EmpireVehicleRefRow | null;
}

function mediaUrlFor(path: string): string {
  return supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v', '3gp', 'mkv']);

/** A post's `media_paths` stays a plain text[] of storage paths — no
 *  schema change for video support there (unlike Stories, which needed
 *  media_type/poster_path columns for their circular-thumbnail viewer
 *  context). The path's own extension is enough to tell SignalPostCard/
 *  SignalMediaViewer whether to render an <img> or a <video>. */
export function mediaKindFromPath(path: string): 'image' | 'video' {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return VIDEO_EXTENSIONS.has(ext) ? 'video' : 'image';
}

function mapEmpirePost(row: EmpirePostRow): EmpirePost {
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_name ?? 'CX Rent',
    authorAvatarUrl: row.author_avatar_url,
    authorUsername: row.author_username ?? null,
    authorRole: roleFromFlags({ is_owner: row.author_is_owner, is_admin: row.author_is_admin, is_host: row.author_is_host }),
    authorIsOwner: row.author_is_owner,
    authorIsAdmin: row.author_is_admin,
    authorIsHost: row.author_is_host,
    authorIsVerifiedClient: row.author_is_verified_client,
    category: row.category,
    title: row.title,
    body: fromStoredBody(row.body),
    mediaPaths: row.media_paths ?? [],
    mediaUrls: (row.media_paths ?? []).map(mediaUrlFor),
    isPinned: row.is_pinned,
    isFeatured: row.is_featured,
    pinnedToProfile: row.pinned_to_profile ?? false,
    isArchived: row.is_archived ?? false,
    commentsDisabled: row.comments_disabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    editedAt: row.edited_at,
    likeCount: row.like_count,
    commentCount: row.comment_count,
    saveCount: row.save_count,
    viewCount: row.view_count,
    shareCount: row.share_count,
    likedByMe: row.liked_by_me,
    savedByMe: row.saved_by_me,
    publisherType: row.publisher_type,
    vehicle: mapVehicleRef(row.vehicle),
  };
}

/** `scope` is SIGNAL's Official/Community split — 'official' matches the
 *  three fixed voices, 'community' matches real Host/Verified Client
 *  posts ('self'), omitted keeps the old unfiltered behavior. `authorKind`
 *  only means anything alongside `scope: 'community'` (Discovery's
 *  Hosts/Verified Clients chips). See 0049_signal_split_official_community.sql. */
export interface EmpireFeedScope {
  scope?: 'official' | 'community';
  authorKind?: 'host' | 'verified_client';
  /** 'foryou': a ranked mix of new and older posts that reshuffles on every refresh (the X way);
   *  'following': newest first, only people you follow. Omitted = the plain newest-first feed. */
  ranked?: 'foryou' | 'following';
}

/** `beforeId` is the tie-break half of a real keyset cursor (see
 *  0061_signal_community_feed_engine.sql) — two posts can share the exact
 *  same `created_at` (bulk-seeded rows, or genuinely simultaneous
 *  inserts), and a single-timestamp cursor either skips or repeats
 *  whichever tied row lands on a page boundary. Optional and only ever
 *  meaningful alongside `before` — omitting it keeps the old (still
 *  correct for the non-tied case) behavior. */
export async function fetchEmpireFeed(
  limit: number = FEED_PAGE_SIZE, before?: string, category?: EmpireCategory | null, scopeOpts?: EmpireFeedScope,
  beforeId?: string,
): Promise<EmpirePost[]> {
  const { data, error } = await supabase.rpc('fetch_empire_feed', {
    p_limit: limit, p_before: before ?? null, p_category: category ?? null,
    p_publisher_scope: scopeOpts?.scope ?? null, p_author_kind: scopeOpts?.authorKind ?? null,
    p_before_id: beforeId ?? null,
  });
  if (error) throw error;
  return (data as EmpirePostRow[]).map(mapEmpirePost);
}

/** The ranked feeds (0097). `seed` and `since` fix one load: the same pair always gives the same
 *  order, so scrolling never repeats or skips; a new pair (a refresh) gives a new mix. */
export async function fetchForYouFeed(opts: {
  limit: number; offset: number; seed: number; since: string; mode: 'foryou' | 'following';
  scope?: 'official' | 'community'; authorKind?: 'host' | 'verified_client';
}): Promise<EmpirePost[]> {
  const { data, error } = await supabase.rpc('fetch_for_you_feed', {
    p_limit: opts.limit, p_offset: opts.offset, p_seed: opts.seed, p_since: opts.since, p_mode: opts.mode,
    p_publisher_scope: opts.scope ?? 'community', p_author_kind: opts.authorKind ?? null,
  });
  if (error) throw error;
  return (data as EmpirePostRow[]).map(mapEmpirePost);
}

// How often to quietly check for newer content while the feed is already
// loaded — a "peek" (one row, no cursor), not a re-fetch of the whole
// page. Frequent enough that new posts show up promptly, infrequent
// enough to be a non-event on the network/battery.
const NEW_POSTS_POLL_MS = 30_000;

/** Paginated feed — a plain `useX` hook isn't enough here since the list
 *  grows via `loadMore`, not a single re-fetch; `refresh` still resets it
 *  to the first page the same way every other hook's `refresh` re-runs
 *  its initial fetch. Pinned posts are never included here (fetched
 *  separately via `useEmpirePinnedPost` for the Featured section) — the
 *  feed RPC excludes `is_pinned` rows unconditionally. Re-fetches from
 *  the first page whenever `category`/`scope`/`authorKind` changes.
 *
 *  Also owns the "New posts" indicator: a quiet background poll compares
 *  the real current newest post against what's already on screen and
 *  flips `newPostsAvailable` when they diverge — never auto-prepended
 *  (that would yank the feed out from under someone mid-scroll, exactly
 *  what the brief calls out not to do); `loadNewPosts` is the one thing
 *  that actually merges them in, only ever called from a real tap. */
interface StreamCursor {
  createdAt: string;
  id: string;
}

/** One paginated source (real posts, or Community's demo filler) as a
 *  small read-ahead buffer — never more than one page deep — plus enough
 *  state to resume it later. `cursor` always tracks the last row this
 *  source has ever actually returned, independent of how much of the
 *  buffer has since been consumed by the merge below, so re-topping-up
 *  never re-fetches or skips a row. */
interface FeedSourceStream {
  buffer: EmpirePost[];
  exhausted: boolean;
  cursor: StreamCursor | undefined;
}

function createFeedSourceStream(): FeedSourceStream {
  return { buffer: [], exhausted: false, cursor: undefined };
}

function isStreamDrained(stream: FeedSourceStream): boolean {
  return stream.exhausted && stream.buffer.length === 0;
}

/** Refills a stream's buffer from its own last cursor, only when it's
 *  genuinely run dry (never tops up early — the merge below only ever
 *  needs to see each source's next-oldest row to make its next
 *  decision). A short page back means this source is exhausted. */
async function topUpFeedSourceStream(
  stream: FeedSourceStream,
  fetchPage: (cursor: StreamCursor | undefined) => Promise<EmpirePost[]>,
  /** Applied AFTER the cursor/exhausted bookkeeping, so dropping rows never
   *  makes a full page look short. */
  filterRows?: (rows: EmpirePost[]) => Promise<EmpirePost[]> | EmpirePost[],
): Promise<void> {
  if (stream.exhausted || stream.buffer.length > 0) return;
  const rows = await fetchPage(stream.cursor);
  const last = rows[rows.length - 1];
  if (last) stream.cursor = { createdAt: last.createdAt, id: last.id };
  if (rows.length < FEED_PAGE_SIZE) stream.exhausted = true;
  stream.buffer = filterRows ? await filterRows(rows) : rows;
}

/** One real+demo merge stream for the lifetime of a single `useEmpireFeed`
 *  instance — created fresh on every filter change (see `loadInitial`). */
function createMergedStream() {
  return { real: createFeedSourceStream(), demo: createFeedSourceStream() };
}

/** Pulls the next `pageSize` posts genuinely newest-first across real and
 *  (for Community) demo content — a true merge by `createdAt`, not real
 *  content bucketed entirely ahead of demo filler. Each call only ever
 *  fetches as many pages from each source as it actually needs to decide
 *  the next row, so a feed with plenty of real activity barely touches
 *  the demo source at all, while a quiet one blends in exactly as much
 *  demo content as there are real gaps for it to fill. */
async function pullMergedPage(
  stream: ReturnType<typeof createMergedStream>,
  pageSize: number,
  demoEligible: boolean,
  fetchRealPage: (cursor: StreamCursor | undefined) => Promise<EmpirePost[]>,
): Promise<{ rows: EmpirePost[]; more: boolean }> {
  const rows: EmpirePost[] = [];
  while (rows.length < pageSize) {
    await topUpFeedSourceStream(stream.real, fetchRealPage, viewablePosts);
    if (demoEligible) {
      await topUpFeedSourceStream(stream.demo, (cursor) => fetchSignalDemoPosts(FEED_PAGE_SIZE, cursor?.createdAt, cursor?.id));
    }

    const realHead = stream.real.buffer[0];
    const demoHead = demoEligible ? stream.demo.buffer[0] : undefined;
    if (!realHead && !demoHead) break;

    const takeReal = Boolean(realHead) && (!demoHead || realHead.createdAt >= demoHead.createdAt);
    rows.push(takeReal ? stream.real.buffer.shift()! : stream.demo.buffer.shift()!);
  }
  const more = !isStreamDrained(stream.real) || (demoEligible && !isStreamDrained(stream.demo));
  return { rows, more };
}

/** The last feed each person looked at, kept in memory for a few minutes: going to a car, a trip or a
 *  settings page and coming back puts the feed (and the scroll position) back exactly as it was instead of
 *  loading from the top again. Keyed by person + feed, so one account never sees another's cache. */
interface FeedCacheEntry {
  posts: EmpirePost[];
  hasMore: boolean;
  stream: ReturnType<typeof createMergedStream>;
  ranked: { seed: number; since: string; offset: number; demo: FeedSourceStream };
  scrollY: number;
  at: number;
}
const FEED_CACHE_TTL_MS = 10 * 60_000;
const feedCache = new Map<string, FeedCacheEntry>();

/** A small copy of each person's feed on the device, so opening the app cold paints the last posts at
 *  once while the fresh ones load behind them (stale-while-revalidate). Only the first few posts, only
 *  a short while, keyed per person; a failure to read or write it is never an error. */
const SNAP_PREFIX = 'cx-feed-snap:';
const SNAP_TTL_MS = 30 * 60_000;
const SNAP_POSTS = 10;
function readFeedSnapshot(key: string): EmpirePost[] | null {
  try {
    const raw = localStorage.getItem(SNAP_PREFIX + key);
    if (!raw) return null;
    const { at, posts } = JSON.parse(raw) as { at: number; posts: EmpirePost[] };
    if (!Array.isArray(posts) || posts.length === 0 || Date.now() - at > SNAP_TTL_MS) return null;
    return posts;
  } catch {
    return null;
  }
}
function writeFeedSnapshot(key: string, posts: EmpirePost[]) {
  try {
    const real = posts.filter((p) => !p.isDemo).slice(0, SNAP_POSTS);
    if (real.length === 0) return;
    localStorage.setItem(SNAP_PREFIX + key, JSON.stringify({ at: Date.now(), posts: real }));
  } catch {
    // storage full or blocked — the snapshot is only a nicety
  }
}

export function useEmpireFeed(category: EmpireCategory | null = null, scopeOpts?: EmpireFeedScope) {
  const { session } = useAuth();
  const [posts, setPosts] = useState<EmpirePost[] | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [newPostsInfo, setNewPostsInfo] = useState<{ count: number; avatars: (string | null)[] } | null>(null);
  const newPostsAvailable = newPostsInfo !== null;
  const setNewPostsAvailable = useCallback((v: boolean) => { if (!v) setNewPostsInfo(null); }, []);
  const scope = scopeOpts?.scope;
  const authorKind = scopeOpts?.authorKind;
  const ranked = scopeOpts?.ranked;
  // One ranked load = one seed + one moment + how far we have read.
  const rankedRef = useRef({ seed: 0, since: '', offset: 0, demo: createFeedSourceStream() });
  // Read inside the poll without making the effect below re-run (and thus
  // re-arm its interval) on every single post that loads — same ref
  // indirection Signal.tsx's own infinite-scroll observer already uses.
  const postsRef = useRef(posts);
  postsRef.current = posts;
  // Demo content only ever supplements Community. Real and demo posts
  // are two entirely separate sources (see this file's own header
  // comment, and signalDemo.ts's) that each page by their own createdAt
  // cursor — so "mixed, newest first" means a genuine merge-by-recency
  // between them, not real-then-demo bucketing. The old bucketed version
  // showed demo content only once real posts ran dry for the WHOLE feed
  // instance, which meant a demo post from minutes ago could sit behind
  // a real post from days ago, and — once real content did run out —
  // every demo post after that point regardless of age, oldest included.
  // `useMergedStream` below keeps one small read-ahead buffer per source
  // (never more than a page) so the merge always compares real, honest
  // "what's the next-oldest thing from each source" before deciding
  // which one is actually more recent.
  const demoEligible = scope === 'community';
  const streamRef = useRef(createMergedStream());

  /** One page of a ranked feed: the next slice of this load's ordering, topped up with Community's
   *  demo filler only when the real posts run short (so a quiet community never looks empty). */
  const pullRanked = useCallback(async (reset: boolean): Promise<{ rows: EmpirePost[]; more: boolean }> => {
    if (reset) rankedRef.current = { seed: Math.floor(Math.random() * 2147483000), since: new Date().toISOString(), offset: 0, demo: createFeedSourceStream() };
    const r = rankedRef.current;
    const raw = await fetchForYouFeed({ limit: FEED_PAGE_SIZE, offset: r.offset, seed: r.seed, since: r.since, mode: ranked ?? 'foryou', scope, authorKind });
    r.offset += raw.length;
    let rows = await viewablePosts(raw);
    let more = raw.length === FEED_PAGE_SIZE;
    if (!more && demoEligible && ranked !== 'following') {
      while (rows.length < FEED_PAGE_SIZE) {
        await topUpFeedSourceStream(r.demo, (cursor) => fetchSignalDemoPosts(FEED_PAGE_SIZE, cursor?.createdAt, cursor?.id));
        const next = r.demo.buffer.shift();
        if (!next) break;
        rows = [...rows, next];
      }
      more = !isStreamDrained(r.demo);
    }
    return { rows, more };
  }, [ranked, scope, authorKind, demoEligible]);

  const cacheKey = `${session?.user.id ?? 'anon'}|${scope ?? ''}|${category ?? ''}|${authorKind ?? ''}|${ranked ?? ''}`;
  const cacheKeyRef = useRef(cacheKey);
  cacheKeyRef.current = cacheKey;

  const loadInitial = useCallback(async (opts?: { fromCache?: boolean }) => {
    // Coming back to a feed seen a moment ago: show it as it was (a pull-to-refresh passes no flag).
    if (opts?.fromCache === true) {
      const hit = feedCache.get(cacheKey);
      if (hit && Date.now() - hit.at < FEED_CACHE_TTL_MS && hit.posts.length > 0) {
        streamRef.current = hit.stream;
        rankedRef.current = hit.ranked;
        setPosts(hit.posts);
        setHasMore(hit.hasMore);
        setNewPostsAvailable(false);
        const y = hit.scrollY;
        if (y > 0) window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.scrollTo(0, y)));
        return;
      }
    }
    streamRef.current = createMergedStream();
    // Cold start: paint the last feed from the device while the fresh one loads behind it.
    if (opts?.fromCache === true) {
      const snap = readFeedSnapshot(cacheKey);
      if (snap) setPosts(snap);
    }
    try {
      const { rows, more } = ranked
        ? await pullRanked(true)
        : await pullMergedPage(streamRef.current, FEED_PAGE_SIZE, demoEligible, () =>
            fetchEmpireFeed(FEED_PAGE_SIZE, undefined, category, { scope, authorKind }),
          );
      setPosts(rows);
      setHasMore(more);
      setLoadFailed(false);
      setNewPostsAvailable(false);
    } catch {
      // a load that failed is not an empty feed — the page offers a retry instead of "no posts yet"
      setLoadFailed(true);
      setPosts((cur) => cur ?? []);
      setHasMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, scope, authorKind, demoEligible, ranked, pullRanked, cacheKey]);

  useEffect(() => {
    setPosts(null);
    void loadInitial({ fromCache: true });
  }, [loadInitial]);

  // Remember where this feed is: its posts, how far it has been read, and the scroll position.
  useEffect(() => {
    if (!posts || posts.length === 0) return;
    feedCache.set(cacheKeyRef.current, {
      posts, hasMore, stream: streamRef.current, ranked: rankedRef.current,
      scrollY: window.scrollY, at: Date.now(),
    });
    writeFeedSnapshot(cacheKeyRef.current, posts);
    rememberPosts(posts);
  }, [posts, hasMore]);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const e = feedCache.get(cacheKeyRef.current);
        if (e) e.scrollY = window.scrollY;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  const loadMore = useCallback(async () => {
    if (!posts || posts.length === 0 || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const { rows, more } = ranked
        ? await pullRanked(false)
        : await pullMergedPage(streamRef.current, FEED_PAGE_SIZE, demoEligible, (cursor) =>
            fetchEmpireFeed(FEED_PAGE_SIZE, cursor?.createdAt, category, { scope, authorKind }, cursor?.id),
          );
      // a ranked reshuffle never lists the same post twice in one load
      setPosts((prev) => {
        const have = new Set((prev ?? []).map((p) => p.id));
        return [...(prev ?? []), ...rows.filter((r) => !have.has(r.id))];
      });
      setHasMore(more);
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts, loadingMore, hasMore, category, scope, authorKind, demoEligible, ranked, pullRanked]);

  // Keyed on primitives, not `posts` itself (which gets a new identity on
  // every page load/patch) — the interval is armed once per feed/filter
  // and left alone, exactly the same reasoning as `loadMoreFnRef` in
  // Signal.tsx. Only polls once a first page has actually landed, and
  // skips a beat while the tab is backgrounded (no point spending a
  // request on a peek nobody can see the result of yet).
  const hasPosts = Boolean(posts && posts.length > 0);
  useEffect(() => {
    if (!hasPosts || ranked === 'following') return;
    let cancelled = false;
    const tick = async () => {
      if (document.visibilityState !== 'visible') return;
      const current = postsRef.current;
      if (!current || current.length === 0) return;
      try {
        const peek = await viewablePosts(await fetchEmpireFeed(5, undefined, category, { scope, authorKind }));
        if (cancelled || peek.length === 0 || peek[0].id === current[0]?.id) return;
        const known = new Set(current.map((p) => p.id));
        const fresh = peek.filter((p) => !known.has(p.id));
        const authors = new Map<string, string | null>();
        for (const p of fresh) if (!authors.has(p.authorId)) authors.set(p.authorId, p.authorAvatarUrl);
        setNewPostsInfo({ count: fresh.length >= 5 ? 5 : Math.max(1, fresh.length), avatars: [...authors.values()].slice(0, 3) });
      } catch {
        // a failed background peek is silent — it just tries again next tick
      }
    };
    const id = window.setInterval(tick, NEW_POSTS_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [hasPosts, category, scope, authorKind, ranked]);

  /** Merges in whatever's actually new since the feed last loaded —
   *  refetches the first page and prepends only the rows not already
   *  present (by id), so a slow tap after more than one post landed still
   *  never duplicates anything already on screen. This bypasses the
   *  real/demo merge stream entirely (there's no "new demo posts"
   *  banner, only real ones), so a freshly-prepended real post also
   *  needs scrubbing out of `streamRef`'s own still-unconsumed real
   *  buffer — otherwise a real post that was fetched-but-not-yet-shown
   *  (buffered behind a more recent demo post, waiting its turn in the
   *  merge) could get shown here now AND still be sitting in that buffer
   *  for a later `loadMore` to emit a second time. */
  const loadNewPosts = useCallback(async () => {
    try {
      const rows = await viewablePosts(await fetchEmpireFeed(FEED_PAGE_SIZE, undefined, category, { scope, authorKind }));
      setPosts((prev) => {
        const existingIds = new Set((prev ?? []).map((p) => p.id));
        const fresh = rows.filter((r) => !existingIds.has(r.id));
        if (fresh.length > 0) {
          const freshIds = new Set(fresh.map((r) => r.id));
          streamRef.current.real.buffer = streamRef.current.real.buffer.filter((p) => !freshIds.has(p.id));
        }
        return [...fresh, ...(prev ?? [])];
      });
    } finally {
      setNewPostsAvailable(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, scope, authorKind]);

  /** Replaces one post in place (e.g. after a like/save toggle or an
   *  edit) without a full re-fetch. */
  const patchPost = useCallback((id: string, patch: Partial<EmpirePost>) => {
    setPosts((prev) => (prev ? prev.map((p) => (p.id === id ? { ...p, ...patch } : p)) : prev));
  }, []);

  const removePost = useCallback((id: string) => {
    setPosts((prev) => (prev ? prev.filter((p) => p.id !== id) : prev));
  }, []);

  /** Puts a just-published post straight at the top locally — no
   *  refetch, no scroll jump, no loading flash. Used by the Community
   *  composer so a real successful publish shows up exactly the way a
   *  native social app's own composer would (see SignalCommunityComposer's
   *  own header comment). */
  const prependPost = useCallback((post: EmpirePost) => {
    setPosts((prev) => [post, ...(prev ?? [])]);
  }, []);

  return {
    posts, loadMore, loadingMore, hasMore, refresh: loadInitial, patchPost, removePost, prependPost,
    newPostsAvailable, newPostsInfo, loadNewPosts, loadFailed,
  };
}

export async function fetchEmpirePinnedPost(): Promise<EmpirePost | null> {
  const { data, error } = await supabase.rpc('fetch_empire_pinned_post');
  if (error) throw error;
  const rows = data as EmpirePostRow[];
  if (rows.length === 0) return null;
  const post = mapEmpirePost(rows[0]);
  // A post the viewer may not see behaves exactly like one that does not exist.
  return (await withoutHidden('post', [post])).length > 0 ? (await withCredits([post]))[0] : null;
}

/** The Featured Announcement slot — independent of the paginated feed,
 *  `null` means "no pinned post right now" (a real, valid state, not
 *  loading — see the `loaded` flag for that distinction). */
export function useEmpirePinnedPost() {
  const [post, setPost] = useState<EmpirePost | null>(null);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(() => {
    fetchEmpirePinnedPost()
      .then((p) => {
        setPost(p);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { post, loaded, refresh, setPost };
}

export interface CreateEmpirePostInput {
  category: EmpireCategory;
  title?: string;
  body: string;
  mediaPaths?: string[];
  commentsDisabled?: boolean;
  publisherType: SignalPublisherType;
  /** One of the caller's own real `cars` rows — ownership is re-checked
   *  server-side regardless of what's sent (see the RPC). */
  vehicleId?: string | null;
}

export async function createEmpirePost(input: CreateEmpirePostInput): Promise<{ post: EmpirePost | null; error: string | null }> {
  const { data, error } = await supabase.rpc('create_empire_post', {
    p_category: input.category,
    p_title: input.title ?? null,
    p_body: toStoredBody(input.body),
    p_media_paths: input.mediaPaths ?? [],
    p_comments_disabled: input.commentsDisabled ?? false,
    p_publisher_type: input.publisherType,
    p_vehicle_id: input.vehicleId ?? null,
  });
  if (error) return { post: null, error: error.message };
  return { post: mapCreatedPost(data), error: null };
}

/** A post written now, published later (migration 0115). */
export async function scheduleEmpirePost(input: CreateEmpirePostInput, publishAt: Date): Promise<{ id: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc('schedule_empire_post', {
    p_category: input.category,
    p_title: input.title ?? null,
    p_body: toStoredBody(input.body),
    p_media_paths: input.mediaPaths ?? [],
    p_publisher_type: input.publisherType,
    p_vehicle_id: input.vehicleId ?? null,
    p_publish_at: publishAt.toISOString(),
  });
  if (error) return { id: null, error: error.message };
  return { id: data as string, error: null };
}

export interface ScheduledPost { id: string; category: string; title: string | null; body: string; mediaPaths: string[]; publishAt: string }

export async function fetchMyScheduledPosts(): Promise<ScheduledPost[]> {
  const { data, error } = await supabase.rpc('my_scheduled_posts');
  if (error) return [];
  return (data as { id: string; category: string; title: string | null; body: string; media_paths: string[]; publish_at: string }[]).map((r) => ({
    id: r.id, category: r.category, title: r.title, body: r.body, mediaPaths: r.media_paths, publishAt: r.publish_at,
  }));
}

export async function cancelScheduledPost(id: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('cancel_scheduled_post', { p_id: id });
  return { error: error?.message ?? null };
}

/** Publishes whatever is due. Cheap and idempotent — called when SIGNAL opens. */
export async function publishDueScheduledPosts(): Promise<number> {
  const { data, error } = await supabase.rpc('publish_due_scheduled_posts');
  return error ? 0 : (data as number) ?? 0;
}

export async function updateEmpirePost(
  postId: string,
  input: CreateEmpirePostInput
): Promise<{ post: EmpirePost | null; error: string | null }> {
  const { data, error } = await supabase.rpc('update_empire_post', {
    p_post_id: postId,
    p_category: input.category,
    p_title: input.title ?? null,
    p_body: toStoredBody(input.body),
    p_media_paths: input.mediaPaths ?? [],
    p_comments_disabled: input.commentsDisabled ?? false,
    p_publisher_type: input.publisherType,
    p_vehicle_id: input.vehicleId ?? null,
  });
  if (error) return { post: null, error: error.message };
  return { post: mapCreatedPost(data), error: null };
}

// create_empire_post/update_empire_post return a bare `empire_posts` row
// (no joined author/count/vehicle columns, unlike fetch_empire_feed) —
// map just enough to patch the feed's local state; callers already know
// the author (themselves) and starting counts (all zero) for a fresh
// post. `vehicle` is always mapped to `null` here even when `vehicle_id`
// was set — the composer already holds the full picked vehicle's details
// locally (it fetched them to build the picker) and merges them into the
// returned post itself rather than this function re-deriving them from a
// bare id, which would need a second round trip for no real benefit.
function mapCreatedPost(row: {
  id: string; author_id: string; category: EmpireCategory; title: string | null; body: string;
  media_paths: string[]; is_pinned: boolean; is_featured: boolean; comments_disabled: boolean;
  created_at: string; updated_at: string; edited_at: string | null; publisher_type: SignalPublisherType;
}): EmpirePost {
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: '',
    authorAvatarUrl: null,
    authorUsername: null,
    authorRole: 'admin',
    authorIsOwner: false,
    authorIsAdmin: false,
    authorIsHost: false,
    authorIsVerifiedClient: false,
    category: row.category,
    title: row.title,
    body: fromStoredBody(row.body),
    mediaPaths: row.media_paths ?? [],
    mediaUrls: (row.media_paths ?? []).map(mediaUrlFor),
    isPinned: row.is_pinned,
    isFeatured: row.is_featured,
    pinnedToProfile: false,
    isArchived: false,
    commentsDisabled: row.comments_disabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    editedAt: row.edited_at,
    likeCount: 0,
    commentCount: 0,
    saveCount: 0,
    viewCount: 0,
    shareCount: 0,
    likedByMe: false,
    savedByMe: false,
    publisherType: row.publisher_type,
    vehicle: null,
  };
}

/** Deletes the post, then cleans up its Storage objects using the paths
 *  the RPC hands back — otherwise every deleted post leaks orphaned
 *  files in the bucket forever. */
export async function deleteEmpirePost(postId: string): Promise<{ error: string | null }> {
  const { data, error } = await supabase.rpc('delete_empire_post', { p_post_id: postId });
  if (error) return { error: error.message };
  const paths = (data as { media_paths: string[] } | null)?.media_paths ?? [];
  if (paths.length > 0) {
    await supabase.storage.from(MEDIA_BUCKET).remove(withVariantPaths(paths));
  }
  return { error: null };
}

export async function setEmpirePostPinned(postId: string, pinned: boolean): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('set_empire_post_pinned', { p_post_id: postId, p_pinned: pinned });
  if (error) return { error: error.message };
  return { error: null };
}

/** A regular publisher's own "pin to my profile" — see set_empire_post_
 *  profile_pin's own comment for how this stays distinct from the
 *  Owner/Admin-only `setEmpirePostPinned` above. Author-only server-side;
 *  at most one true per author. */
export async function setEmpirePostProfilePin(postId: string, pinned: boolean): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('set_empire_post_profile_pin', { p_post_id: postId, p_pinned: pinned });
  if (error) return { error: error.message };
  return { error: null };
}

/** Hides a post from the public feed/other viewers without deleting it
 *  — the author can still see it themselves (fetch_empire_posts_by_
 *  author's own exception). Author-only server-side. */
export async function setEmpirePostArchived(postId: string, archived: boolean): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('set_empire_post_archived', { p_post_id: postId, p_archived: archived });
  if (error) return { error: error.message };
  return { error: null };
}

export async function toggleEmpirePostLike(postId: string): Promise<{ liked: boolean; error: string | null }> {
  const { data, error } = await supabase.rpc('toggle_empire_post_like', { p_post_id: postId });
  if (error) return { liked: false, error: error.message };
  return { liked: Boolean(data), error: null };
}

/** Owner/Admin only (0074): every call adds one more Respect. Resolves to how
 *  many Respects the caller has on the post now. */
export async function addEmpirePostRespect(postId: string, amount = 1): Promise<{ count: number; error: string | null }> {
  const { data, error } = await supabase.rpc('add_empire_post_respect', { p_post_id: postId, p_amount: amount });
  if (error) return { count: 0, error: error.message };
  return { count: Number(data) || 0, error: null };
}

/** How many Respects the caller has given this post (0 for everyone but the team, at most 1). */
export async function fetchMyRespectCount(postId: string): Promise<number> {
  const { data, error } = await supabase.rpc('my_empire_respect_count', { p_post_id: postId });
  if (error) return 0;
  return Number(data) || 0;
}

/** Takes back all of the caller's Respects on a post. */
export async function clearMyRespects(postId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('clear_empire_post_respects', { p_post_id: postId });
  return { error: error?.message ?? null };
}

/** Owner/Admin only (0075): every call adds one more Save. */
export async function addEmpirePostSave(postId: string, amount = 1): Promise<{ count: number; error: string | null }> {
  const { data, error } = await supabase.rpc('add_empire_post_save', { p_post_id: postId, p_amount: amount });
  if (error) return { count: 0, error: error.message };
  return { count: Number(data) || 0, error: null };
}
export async function fetchMySaveCount(postId: string): Promise<number> {
  const { data, error } = await supabase.rpc('my_empire_save_count', { p_post_id: postId });
  if (error) return 0;
  return Number(data) || 0;
}
export async function clearMySaves(postId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('clear_empire_post_saves', { p_post_id: postId });
  return { error: error?.message ?? null };
}

/** Owner/Admin only (0075): every call adds one more View. */
export async function addEmpirePostView(postId: string, amount = 1): Promise<{ count: number; error: string | null }> {
  const { data, error } = await supabase.rpc('add_empire_post_view', { p_post_id: postId, p_amount: amount });
  if (error) return { count: 0, error: error.message };
  return { count: Number(data) || 0, error: null };
}
export async function fetchMyViewCount(postId: string): Promise<number> {
  const { data, error } = await supabase.rpc('my_empire_view_count', { p_post_id: postId });
  if (error) return 0;
  return Number(data) || 0;
}
/** Removes only the extra Views the caller added; their own natural one stays. */
export async function clearMyExtraViews(postId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('clear_empire_post_extra_views', { p_post_id: postId });
  return { error: error?.message ?? null };
}

export async function toggleEmpirePostSave(postId: string): Promise<{ saved: boolean; error: string | null }> {
  const { data, error } = await supabase.rpc('toggle_empire_post_save', { p_post_id: postId });
  if (error) return { saved: false, error: error.message };
  return { saved: Boolean(data), error: null };
}

// ---- Comments — revived for the community redesign (SIGNAL is no
// longer an Owner-only broadcast feed). The tables/RPCs were never
// removed server-side when the UI was pulled earlier, so no migration
// was needed to bring this back — see 0040_empire_feed.sql. Listing is a
// plain select (no RPC exists for it, unlike the writes) since RLS
// already allows any signed-in user to read every row; the author's
// name/avatar/role badge come along via the same FK-embed pattern
// fetchCarWithHost uses for a Host. ----

export interface EmpireComment {
  id: string;
  postId: string;
  userId: string;
  authorName: string;
  authorAvatarUrl: string | null;
  authorUsername: string | null;
  authorIsOwner: boolean;
  authorIsAdmin: boolean;
  authorIsHost: boolean;
  authorIsVerifiedClient: boolean;
  /** Which identity this comment displays as — 'owner'/'assistant'/'cx'
   *  for anything written since 0057 (Owner-only, Owner's own choice at
   *  write time), or 'self' for anything written before it (shows
   *  whoever the real author actually was, resolved live exactly like a
   *  Community post's own 'self' voice — see resolveSignalIdentity). */
  publisherType: SignalPublisherType;
  body: string;
  createdAt: string;
}

interface EmpireCommentRow {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
  publisher_type: SignalPublisherType;
  author: {
    full_name: string | null;
    avatar_url: string | null;
    username: string | null;
    is_owner: boolean;
    is_admin: boolean;
    is_host: boolean;
    is_verified_client: boolean;
  } | null;
}

function mapEmpireComment(row: EmpireCommentRow): EmpireComment {
  return {
    id: row.id,
    postId: row.post_id,
    userId: row.user_id,
    authorName: row.author?.full_name ?? 'CX Rent user',
    authorAvatarUrl: row.author?.avatar_url ?? null,
    authorUsername: row.author?.username ?? null,
    authorIsOwner: row.author?.is_owner ?? false,
    authorIsAdmin: row.author?.is_admin ?? false,
    authorIsHost: row.author?.is_host ?? false,
    authorIsVerifiedClient: row.author?.is_verified_client ?? false,
    publisherType: row.publisher_type,
    body: row.body,
    createdAt: row.created_at,
  };
}

export async function fetchEmpirePostComments(postId: string): Promise<EmpireComment[]> {
  const { data, error } = await supabase
    .from('empire_post_comments')
    .select('id, post_id, user_id, body, created_at, publisher_type, author:profiles!empire_post_comments_user_id_fkey(full_name, avatar_url, username, is_owner, is_admin, is_host, is_verified_client)')
    .eq('post_id', postId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  const blocked = await blockedIdSet().catch(() => new Set<string>());
  return (data as unknown as EmpireCommentRow[]).map(mapEmpireComment).filter((c) => !blocked.has(c.userId));
}

/** `publisherType` — Owner's choice of which of the three official
 *  voices this comment displays as (see 0057_signal_owner_only_comments.sql).
 *  Defaults to 'owner'; the RPC re-validates it's one of the three
 *  allowed values and re-checks is_owner() regardless of what's sent. */
export async function addEmpireComment(postId: string, body: string, publisherType: SignalPublisherType = 'owner'): Promise<{ comment: EmpireComment | null; error: string | null }> {
  const { data, error } = await supabase.rpc('add_empire_post_comment', { p_post_id: postId, p_body: body, p_publisher_type: publisherType });
  if (error) return { comment: null, error: error.message };
  const row = data as { id: string; post_id: string; user_id: string; body: string; created_at: string; publisher_type: SignalPublisherType };
  // The RPC returns a bare comment row (no joined author) — the caller
  // already knows their own identity to render an optimistic entry;
  // fetchEmpirePostComments' next real fetch fills in the rest.
  return {
    comment: {
      id: row.id, postId: row.post_id, userId: row.user_id, body: row.body, createdAt: row.created_at,
      authorName: '', authorAvatarUrl: null, authorUsername: null, authorIsOwner: false, authorIsAdmin: false, authorIsHost: false, authorIsVerifiedClient: false,
      publisherType: row.publisher_type,
    },
    error: null,
  };
}

export async function deleteEmpireComment(commentId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('delete_empire_post_comment', { p_comment_id: commentId });
  return { error: error?.message ?? null };
}

export async function reportEmpireContent(target: { postId: string } | { commentId: string }, reason: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('report_empire_content', {
    p_post_id: 'postId' in target ? target.postId : null,
    p_comment_id: 'commentId' in target ? target.commentId : null,
    p_reason: reason,
  });
  return { error: error?.message ?? null };
}

// ---- By-author / Saved — "My Posts" and "Saved" in the Quick Control,
// and a tapped profile's own post strip. Same row shape/mapper as the
// main feed. ----

export async function fetchEmpirePostsByAuthor(authorId: string, limit = FEED_PAGE_SIZE, before?: string): Promise<EmpirePost[]> {
  const { data, error } = await supabase.rpc('fetch_empire_posts_by_author', { p_author_id: authorId, p_limit: limit, p_before: before ?? null });
  if (error) throw error;
  const own = await viewablePosts((data as EmpirePostRow[]).map(mapEmpirePost));
  if (before) return own;
  // CX posts that feature this person show on their profile too
  const ids = (await fetchFeaturedPostIds(authorId)).filter((id) => !own.some((p) => p.id === id));
  if (ids.length === 0) return own;
  const featured = (await Promise.all(ids.map((id) => fetchEmpirePostById(id).catch(() => null)))).filter((p): p is EmpirePost => p !== null);
  return [...own, ...featured].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function fetchEmpireSavedPosts(limit = FEED_PAGE_SIZE, before?: string): Promise<EmpirePost[]> {
  const { data, error } = await supabase.rpc('fetch_empire_saved_posts', { p_limit: limit, p_before: before ?? null });
  if (error) throw error;
  return withCollabs('post', await withoutHidden('post', (data as EmpirePostRow[]).map(mapEmpirePost)));
}

/** Uploads one composer image/video to the public `empire-post-media`
 *  bucket. Any authorized publisher can call this now (Owner/Admin/Host/
 *  Verified Client — see `can_publish_signal_content()`), so the path is
 *  namespaced by uploader folder (`0048_signal_community.sql`), the same
 *  pattern the `verification-documents` bucket already uses — that's
 *  what lets the delete policy scope "delete your own file, or admin"
 *  instead of "any signed-in user", since this bucket is public-read
 *  with otherwise-unguessable-but-visible paths. */
export async function uploadEmpirePostMedia(
  original: File,
  /** 0..1, called while the bytes go up (a big video can take a while) */
  onProgress?: (fraction: number) => void,
): Promise<{ url: string; path: string }> {
  const file = await shrinkImage(original, 4096, 0.93);
  const { data: userData } = await supabase.auth.getUser();
  const uid = userData.user?.id;
  if (!uid) throw new Error('Not signed in');
  const stem = `${uid}/${crypto.randomUUID()}`;
  // photos: the smaller copies go up first, and only when all are there is the original marked as "has copies"
  let path: string;
  let copies: string[] = []; // the smaller copies already uploaded, removed again if the main upload fails
  if (file.type.startsWith('image/')) {
    const plan = await planImageUpload(stem, file);
    const bucket = supabase.storage.from(MEDIA_BUCKET);
    let marked = plan.markedPath !== null;
    const stored: string[] = [];
    for (const v of plan.variants) {
      const r = await bucket.upload(v.path, v.blob, { cacheControl: '31536000', upsert: false, contentType: 'image/jpeg' });
      if (r.error) { marked = false; break; }
      stored.push(v.path);
    }
    if (!marked && stored.length) await bucket.remove(stored);
    path = marked && plan.markedPath ? plan.markedPath : plan.plainPath;
    copies = marked ? stored : [];
  } else {
    const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
    path = `${stem}.${ext}`;
  }
  try {
    if (!onProgress) {
      const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, file, { cacheControl: '31536000', upsert: false });
      if (error) throw error;
      return { url: mediaUrlFor(path), path };
    }
    // With a progress callback the upload goes through XHR (fetch cannot report upload progress): the same
    // REST call the client library makes, with the member's own token.
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token;
    const base = import.meta.env.VITE_SUPABASE_URL as string;
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${base}/storage/v1/object/${MEDIA_BUCKET}/${path}`);
      xhr.setRequestHeader('Authorization', `Bearer ${token ?? import.meta.env.VITE_SUPABASE_ANON_KEY}`);
      xhr.setRequestHeader('apikey', import.meta.env.VITE_SUPABASE_ANON_KEY as string);
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.setRequestHeader('cache-control', 'max-age=31536000');
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? (onProgress(1), resolve()) : reject(new Error(`Upload failed (${xhr.status})`)));
      xhr.onerror = () => reject(new Error('Upload failed — check the connection and try again.'));
      xhr.send(file);
    });
    return { url: mediaUrlFor(path), path };
  } catch (e) {
    if (copies.length) void supabase.storage.from(MEDIA_BUCKET).remove(copies);
    throw e;
  }
}

export async function markEmpireFeedSeen(): Promise<void> {
  await supabase.rpc('mark_empire_feed_seen');
}

let empireUnreadInflight: Promise<number> | null = null;

/** Overlapping callers (the nav is mounted in more than one place) share one request. */
export function fetchEmpireUnreadCount(): Promise<number> {
  if (empireUnreadInflight) return empireUnreadInflight;
  const run = (async () => {
    const { data, error } = await supabase.rpc('fetch_empire_unread_count');
    if (error) throw error;
    return (data as number) ?? 0;
  })().finally(() => {
    if (empireUnreadInflight === run) empireUnreadInflight = null;
  });
  empireUnreadInflight = run;
  return run;
}

export function useEmpireUnreadCount(userId: string | undefined) {
  const [count, setCount] = useState(0);

  const refresh = useCallback(() => {
    if (!userId) {
      setCount(0);
      return;
    }
    fetchEmpireUnreadCount()
      .then(setCount)
      .catch(() => {});
  }, [userId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { count, refresh, clear: () => setCount(0) };
}

// ---- Featured content — Owner/Admin can mark any number of posts as
// Featured (unlike the single unique Pinned announcement); a dedicated
// section above the plain feed, collapses to nothing when none exist. ----

export async function setEmpirePostFeatured(postId: string, featured: boolean): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('set_empire_post_featured', { p_post_id: postId, p_featured: featured });
  if (error) return { error: error.message };
  return { error: null };
}

export async function fetchEmpireFeaturedPosts(limit = 6): Promise<EmpirePost[]> {
  const { data, error } = await supabase.rpc('fetch_empire_featured_posts', { p_limit: limit });
  if (error) throw error;
  return withCredits((data as EmpirePostRow[]).map(mapEmpirePost));
}

export function useEmpireFeaturedPosts() {
  const [posts, setPosts] = useState<EmpirePost[] | null>(null);

  const refresh = useCallback(() => {
    fetchEmpireFeaturedPosts()
      .then(setPosts)
      .catch(() => setPosts([]));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { posts, refresh };
}

// ---- View tracking — dedup'd server-side (empire_post_views has a
// (post_id, user_id) primary key), so calling this on every card render is
// safe: a refresh or re-render never inflates the count. ----

export async function markEmpirePostViewed(postId: string): Promise<void> {
  await supabase.rpc('mark_empire_post_viewed', { p_post_id: postId });
}

// ---- Impressions — real, non-deduped (unlike Views): every render of a
// post's card counts, so this is always >= the unique-viewer view count.
// Not surfaced per-post (it would just clutter the feed card the way a
// real platform keeps this in Insights, not the public post), only as a
// site-wide total in Signal Analytics — see fetch_empire_analytics. ----

export async function incrementEmpirePostImpression(postId: string): Promise<void> {
  await supabase.rpc('increment_empire_post_impression', { p_post_id: postId });
}

// ---- Shares — a real event counter (a user actually completed the
// native share sheet or copied the link), not deduped: sharing the same
// post twice is two genuine share events, not a duplicate. ----

export async function incrementEmpirePostShare(postId: string): Promise<void> {
  await supabase.rpc('increment_empire_post_share', { p_post_id: postId });
}

// ---- Trending — real engagement only, recent window, minimum bar; see
// fetch_empire_trending_posts for the (deliberately simple) scoring. ----

export async function fetchEmpireTrendingPosts(limit = 5, scopeOpts?: EmpireFeedScope): Promise<EmpirePost[]> {
  const { data, error } = await supabase.rpc('fetch_empire_trending_posts', {
    p_limit: limit, p_publisher_scope: scopeOpts?.scope ?? null, p_author_kind: scopeOpts?.authorKind ?? null,
  });
  if (error) throw error;
  return (data as EmpirePostRow[]).map(mapEmpirePost);
}

export function useEmpireTrendingPosts(scopeOpts?: EmpireFeedScope, limit = 5) {
  const [posts, setPosts] = useState<EmpirePost[] | null>(null);
  const scope = scopeOpts?.scope;
  const authorKind = scopeOpts?.authorKind;

  useEffect(() => {
    setPosts(null);
    fetchEmpireTrendingPosts(limit, { scope, authorKind })
      .then(setPosts)
      .catch(() => setPosts([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, authorKind, limit]);

  /** Same shape as `useEmpireFeed`'s own patch/remove — a "Popular" list
   *  rendered as real, interactive `SignalPostCard`s (Community's
   *  Discovery filter) needs local optimistic updates the same way the
   *  main feed does; the small `SignalTrendingSection` strip doesn't use
   *  these, but they cost nothing when unused. */
  const patchPost = (id: string, patch: Partial<EmpirePost>) => {
    setPosts((prev) => (prev ? prev.map((p) => (p.id === id ? { ...p, ...patch } : p)) : prev));
  };
  const removePost = (id: string) => {
    setPosts((prev) => (prev ? prev.filter((p) => p.id !== id) : prev));
  };

  return { posts, patchPost, removePost };
}

// ---- Search — lightweight ilike over title/body, any signed-in user. ----

export async function searchEmpirePosts(query: string, category?: EmpireCategory | null, limit = 20): Promise<EmpirePost[]> {
  const { data, error } = await supabase.rpc('search_empire_posts', { p_query: query, p_category: category ?? null, p_limit: limit });
  if (error) throw error;
  return viewablePosts((data as EmpirePostRow[]).map(mapEmpirePost));
}

// ---- Single-post fetch — powers the /empire/post/:id deep link. `null`
// means the post doesn't exist (deleted, or a bad id), a real, distinct
// state from "still loading". ----

export async function fetchEmpirePostById(postId: string): Promise<EmpirePost | null> {
  const { data, error } = await supabase.rpc('fetch_empire_post_by_id', { p_post_id: postId });
  if (error) throw error;
  const rows = data as EmpirePostRow[];
  if (rows.length === 0) return null;
  return (await withCollabs('post', [mapEmpirePost(rows[0])]))[0];
}

// ---- Owner/Admin analytics — one compact aggregate object, not a
// dashboard's worth of separate queries. ----

export interface EmpirePublisherStats {
  views: number;
  likes: number;
  comments: number;
  saves: number;
}

export interface EmpireAnalytics {
  totalPostViews: number;
  /** Real, non-deduped render count — see incrementEmpirePostImpression. */
  totalImpressions: number;
  totalStoryViews: number;
  postsLast7d: number;
  postsPrev7d: number;
  engagementLast7d: number;
  engagementPrev7d: number;
  mostViewed: { id: string; title: string; count: number } | null;
  mostLiked: { id: string; title: string; count: number } | null;
  mostCommented: { id: string; title: string; count: number } | null;
  mostSaved: { id: string; title: string; count: number } | null;
  /** Which of the three SIGNAL voices is performing best — real counts
   *  grouped by `empire_posts.publisher_type`, computed server-side. */
  byPublisher: Record<SignalPublisherType, EmpirePublisherStats>;
}

export async function fetchEmpireAnalytics(): Promise<EmpireAnalytics> {
  const { data, error } = await supabase.rpc('fetch_empire_analytics');
  if (error) throw error;
  const d = data as {
    total_post_views: number; total_impressions: number; total_story_views: number; posts_last_7d: number; posts_prev_7d: number;
    engagement_last_7d: number; engagement_prev_7d: number;
    most_viewed: { id: string; title: string; count: number } | null;
    most_liked: { id: string; title: string; count: number } | null;
    most_commented: { id: string; title: string; count: number } | null;
    most_saved: { id: string; title: string; count: number } | null;
    by_publisher: Partial<Record<SignalPublisherType, { views: number; likes: number; comments: number; saves: number }>> | null;
  };
  const emptyStats: EmpirePublisherStats = { views: 0, likes: 0, comments: 0, saves: 0 };
  return {
    totalPostViews: d.total_post_views,
    totalImpressions: d.total_impressions,
    totalStoryViews: d.total_story_views,
    postsLast7d: d.posts_last_7d,
    postsPrev7d: d.posts_prev_7d,
    engagementLast7d: d.engagement_last_7d,
    engagementPrev7d: d.engagement_prev_7d,
    mostViewed: d.most_viewed,
    mostLiked: d.most_liked,
    mostCommented: d.most_commented,
    mostSaved: d.most_saved,
    byPublisher: {
      owner: d.by_publisher?.owner ?? emptyStats,
      assistant: d.by_publisher?.assistant ?? emptyStats,
      cx: d.by_publisher?.cx ?? emptyStats,
      self: d.by_publisher?.self ?? emptyStats,
    },
  };
}
