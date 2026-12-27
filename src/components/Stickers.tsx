/** CX stickers, drawn like the owner's PTR ones: thick dark outline, in the site's green, a solid side.
 *  Always decorative. The thin light rim keeps the outline visible on SIGNAL's black. */
const INK = '#0c1210';
const GREEN = '#2fe673';
const LIGHT = '#8df5b4';
const BAT = '374,383 535,483 568,376 626,465 685,376 718,483 880,383 1100,688 972,626 894,703 794,628 625,850 457,628 355,703 278,626 148,688';

/** Two overlapping badges: your camera and the CX bat. */
export function ShotBadges({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 156 94" className={className}>
      <path d="M45 3a42 42 0 1 0 0 84h66a42 42 0 1 0 0-84z" transform="translate(3 4)" fill={INK} stroke="#fff" strokeOpacity=".22" strokeWidth="6" />
      <circle cx="45" cy="45" r="40" fill={LIGHT} stroke={INK} strokeWidth="5" />
      <g stroke={INK} strokeWidth="5" strokeLinejoin="round">
        <path d="M32 28l5-8h16l5 8h8c4 0 7 3 7 7v23c0 4-3 7-7 7H24c-4 0-7-3-7-7V35c0-4 3-7 7-7z" fill={GREEN} />
        <circle cx="45" cy="46" r="11.5" fill="#fff" />
        <circle cx="45" cy="46" r="4" fill={INK} strokeWidth="0" />
      </g>
      <circle cx="108" cy="45" r="40" fill={GREEN} stroke={INK} strokeWidth="5" />
      <g transform="translate(72 11.5) scale(.058) translate(-4 -18)">
        <g transform="translate(-140 -15)">
          <polygon points={BAT} fill={INK} stroke={INK} strokeWidth="40" strokeLinejoin="round" />
        </g>
      </g>
    </svg>
  );
}
