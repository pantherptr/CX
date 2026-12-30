import { RespectGlyph } from './RespectGlyph';
import type { CSSProperties } from 'react';
import {
  Search, Calendar, MapPin, Star, Heart, ChevronDown, ChevronUp, ChevronRight, ChevronLeft,
  ArrowRight, ArrowUpRight, Menu, X, Check, CheckCircle2, ShieldCheck, Users,
  Armchair, DoorOpen, Gauge, Fuel, Cog, Zap, Sun, Flame, Gem, Mountain, Leaf,
  Car, KeyRound, Wallet, LayoutGrid, Luggage, MessageSquare, Bell, Settings,
  User, LogOut, Plus, Minus, SlidersHorizontal, ArrowUpDown, Clock, Phone, Camera,
  Upload, CreditCard, Lock, Sparkles, Headset, Compass, LocateFixed, TrendingUp, Euro,
  MessageSquareText, Send, Paperclip, BarChart3, CarFront, Route, Globe,
  Snowflake, Music, Apple, Info, BadgeCheck, Briefcase, Trophy, Gift, Pause,
  Play, Volume2, VolumeX, Truck, Package, Tag,
  GitCompare, Target, Handshake, Building2, Plane,
  Bookmark, Share2, MoreHorizontal, Pencil, Trash2, Pin, Image, Eye, ThumbsUp,
  SwitchCamera, EyeOff, House, Archive, Smartphone, createLucideIcon,
  type LucideIcon,
} from 'lucide-react';

/** A low coupé seen from the side, drawn on Lucide's grid so it takes the same stroke as the rest. */
const Coupe = createLucideIcon('coupe', [
  ['path', { d: 'M5 16.5H3c-.6 0-1-.4-1-1v-1.6c0-.9.6-1.6 1.4-1.8L6.5 11.4 9 9c.6-.6 1.4-1 2.3-1h2.4c.9 0 1.7.4 2.3 1l2.3 2.5 2 .5c1 .3 1.7 1.1 1.7 2.1v1.4c0 .6-.4 1-1 1h-2', key: 'body' }],
  ['path', { d: 'M9 16.5h6', key: 'sill' }],
  ['path', { d: 'M6.5 11.5h11.8', key: 'belt' }],
  ['path', { d: 'M12.5 8v3.5', key: 'pillar' }],
  ['circle', { cx: '7', cy: '16.5', r: '2', key: 'rear' }],
  ['circle', { cx: '17', cy: '16.5', r: '2', key: 'front' }],
]);

export type IconName =
  | 'search' | 'calendar' | 'pin' | 'star' | 'heart' | 'chevronDown' | 'chevronUp'
  | 'chevronRight' | 'chevronLeft' | 'arrowRight' | 'arrowUpRight' | 'menu'
  | 'x' | 'check' | 'checkCircle' | 'shield' | 'users' | 'seat' | 'door'
  | 'gauge' | 'gas' | 'gear' | 'bolt' | 'sun' | 'flame' | 'gem' | 'mountain'
  | 'leaf' | 'car' | 'key' | 'wallet' | 'grid' | 'trips' | 'message' | 'bell'
  | 'settings' | 'user' | 'logout' | 'plus' | 'sliders' | 'sort' | 'clock'
  | 'phone' | 'camera' | 'upload' | 'card' | 'lock' | 'sparkles' | 'headset'
  | 'compass' | 'locate' | 'trending' | 'euro' | 'reviews' | 'send' | 'paperclip'
  | 'chart' | 'cars' | 'route' | 'globe' | 'instant' | 'snowflake' | 'music'
  | 'twitter' | 'instagram' | 'linkedin' | 'apple' | 'info' | 'verified' | 'bag'
  | 'trophy' | 'gift' | 'pause' | 'play' | 'volume' | 'volumeOff'
  | 'minus' | 'truck' | 'package' | 'tag' | 'compare'
  | 'target' | 'handshake' | 'building' | 'plane'
  | 'bookmark' | 'share' | 'moreHorizontal' | 'edit' | 'trash' | 'pinned' | 'image' | 'eye' | 'eyeOff' | 'like'
  | 'cameraFlip' | 'house' | 'archive' | 'smartphone' | 'coupe';

/**
 * Every icon in the product renders through the same Lucide set — one
 * stroke weight, one corner radius, one 24x24 grid — so nothing reads as
 * a mismatched, hand-drawn one-off next to the rest. `twitter` /
 * `instagram` / `linkedin` are the one exception: Lucide dropped brand
 * marks, so those three stay as small generic outline glyphs (not the
 * real logos) matching the same stroke language.
 */
const LUCIDE: Record<Exclude<IconName, 'twitter' | 'instagram' | 'linkedin'>, LucideIcon> = {
  search: Search, calendar: Calendar, pin: MapPin, star: Star, heart: Heart,
  chevronDown: ChevronDown, chevronUp: ChevronUp, chevronRight: ChevronRight, chevronLeft: ChevronLeft,
  arrowRight: ArrowRight, arrowUpRight: ArrowUpRight, menu: Menu, x: X, check: Check,
  checkCircle: CheckCircle2, shield: ShieldCheck, users: Users, seat: Armchair,
  door: DoorOpen, gauge: Gauge, gas: Fuel, gear: Cog, bolt: Zap, sun: Sun,
  flame: Flame, gem: Gem, mountain: Mountain, leaf: Leaf, car: Car, key: KeyRound,
  wallet: Wallet, grid: LayoutGrid, trips: Luggage, message: MessageSquare, bell: Bell,
  settings: Settings, user: User, logout: LogOut, plus: Plus, sliders: SlidersHorizontal,
  sort: ArrowUpDown, clock: Clock, phone: Phone, camera: Camera, upload: Upload,
  card: CreditCard, lock: Lock, sparkles: Sparkles, headset: Headset, compass: Compass, locate: LocateFixed,
  trending: TrendingUp, euro: Euro, reviews: MessageSquareText, send: Send,
  paperclip: Paperclip, chart: BarChart3, cars: CarFront, route: Route, globe: Globe,
  instant: Zap, snowflake: Snowflake, music: Music, apple: Apple, info: Info,
  verified: BadgeCheck, bag: Briefcase, trophy: Trophy, gift: Gift, pause: Pause,
  play: Play, volume: Volume2, volumeOff: VolumeX, minus: Minus,
  truck: Truck, package: Package, tag: Tag, smartphone: Smartphone, coupe: Coupe,
  compare: GitCompare,
  target: Target, handshake: Handshake, building: Building2, plane: Plane,
  bookmark: Bookmark, share: Share2, moreHorizontal: MoreHorizontal,
  edit: Pencil, trash: Trash2, pinned: Pin, image: Image, eye: Eye, eyeOff: EyeOff, like: ThumbsUp,
  cameraFlip: SwitchCamera, house: House, archive: Archive,
};

const FILLED: IconName[] = ['star', 'heart', 'bolt', 'instant', 'flame', 'apple', 'play', 'pause', 'bookmark', 'pinned'];

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
  strokeWidth?: number;
  fill?: boolean;
}

export function Icon({ name, size = 20, className, style, strokeWidth = 1.8, fill }: IconProps) {
  const isFilled = fill ?? FILLED.includes(name);

  if (name === 'like') {
    return <RespectGlyph height={Math.round(size * 1.15)} on={Boolean(isFilled)} className={className} style={style} />;
  }

  if (name === 'instagram' || name === 'linkedin' || name === 'twitter') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        style={style}
        aria-hidden="true"
      >
        {name === 'twitter' && <path d="M4 4l7 8.5M20 20l-7-8.5m0 0L4 20m9-8.5L20 4" />}
        {name === 'instagram' && (
          <>
            <rect x="4" y="4" width="16" height="16" rx="5" />
            <circle cx="12" cy="12" r="3.5" />
            <circle cx="17" cy="7" r="0.6" fill="currentColor" stroke="none" />
          </>
        )}
        {name === 'linkedin' && (
          <>
            <rect x="4" y="4" width="16" height="16" rx="3" />
            <path d="M8 10v7M8 7v.01M12 17v-4a2 2 0 0 1 4 0v4M12 17v-7" />
          </>
        )}
      </svg>
    );
  }

  const LucideComponent = LUCIDE[name];
  return (
    <LucideComponent
      size={size}
      strokeWidth={isFilled ? 0 : strokeWidth}
      fill={isFilled ? 'currentColor' : 'none'}
      className={className}
      style={style}
      aria-hidden="true"
    />
  );
}
