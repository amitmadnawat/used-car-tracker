// Small inline icon set (stroke icons, 24px grid) so the site needs no icon font.

import { useId, type SVGProps } from 'react'

type P = SVGProps<SVGSVGElement>

const base = (props: P) => ({
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...props,
})

export const IconSpark = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
    <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />
  </svg>
)
export const IconBell = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 8a6 6 0 1112 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.9 1.9 0 003.4 0" />
  </svg>
)
export const IconGrid = (p: P) => (
  <svg {...base(p)}>
    <rect x="3" y="3" width="7" height="7" rx="2" />
    <rect x="14" y="3" width="7" height="7" rx="2" />
    <rect x="3" y="14" width="7" height="7" rx="2" />
    <rect x="14" y="14" width="7" height="7" rx="2" />
  </svg>
)
export const IconUser = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0116 0" />
  </svg>
)
export const IconPlus = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
)
export const IconArrow = (p: P) => (
  <svg {...base(p)}>
    <path d="M7 17L17 7M8 7h9v9" />
  </svg>
)
export const IconBack = (p: P) => (
  <svg {...base(p)}>
    <path d="M15 18l-6-6 6-6" />
  </svg>
)
export const IconCar = (p: P) => (
  <svg {...base(p)}>
    <path d="M5 17h14M3 13l2-5.5A2 2 0 016.9 6h10.2a2 2 0 011.9 1.5L21 13v4a1 1 0 01-1 1h-1.5M3 13v4a1 1 0 001 1h1.5M3 13h18" />
    <circle cx="7.5" cy="17" r="1.8" />
    <circle cx="16.5" cy="17" r="1.8" />
  </svg>
)
export const IconPin = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 21s-7-6.2-7-11a7 7 0 1114 0c0 4.8-7 11-7 11z" />
    <circle cx="12" cy="10" r="2.5" />
  </svg>
)
export const IconDown = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 5v14M6 13l6 6 6-6" />
  </svg>
)
export const IconMail = (p: P) => (
  <svg {...base(p)}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="M4 7l8 6 8-6" />
  </svg>
)
export const IconTelegram = (p: P) => (
  <svg {...base(p)}>
    <path d="M21 4L3 11.2l6.2 2.3L19 7l-7.6 8.1 6.1 4.4z" />
  </svg>
)

/** The app's logo: a car inside radar rings, with a price-drop badge. */
export const IconRefresh = (p: P) => (
  <svg {...base(p)}>
    <path d="M20 11a8 8 0 00-14.6-4.5L4 8" />
    <path d="M4 3v5h5" />
    <path d="M4 13a8 8 0 0014.6 4.5L20 16" />
    <path d="M20 21v-5h-5" />
  </svg>
)
export const IconClose = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
)
export const IconChevron = ({ dir = 'right', ...p }: P & { dir?: 'left' | 'right' }) => (
  <svg {...base(p)}>
    <path d={dir === 'right' ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'} />
  </svg>
)
export const IconExternal = (p: P) => (
  <svg {...base(p)}>
    <path d="M14 4h6v6M20 4l-9 9" />
    <path d="M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" />
  </svg>
)
export const IconSun = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
)
export const IconMoon = (p: P) => (
  <svg {...base(p)}>
    <path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />
  </svg>
)

export function Logo({ size = 32 }: { size?: number }) {
  // Each logo needs its own gradient id: a hidden copy (e.g. the sidebar on a
  // phone) would otherwise take the gradient with it.
  const id = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FF5A5F" />
          <stop offset="0.55" stopColor="#FF385C" />
          <stop offset="1" stopColor="#C2185B" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#${id})`} />
      <circle cx="32" cy="34" r="22" fill="none" stroke="#fff" strokeOpacity="0.18" strokeWidth="2" />
      <circle cx="32" cy="34" r="15" fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="2" />
      <path
        d="M17 38.5v-4.2c0-1 .4-2 1.1-2.7l2.3-2.3 2.7-6.4A4 4 0 0 1 26.8 20.5h10.4a4 4 0 0 1 3.7 2.4l2.7 6.4 2.3 2.3c.7.7 1.1 1.7 1.1 2.7v4.2a2 2 0 0 1-2 2h-1.5v2.3a1.7 1.7 0 0 1-1.7 1.7h-2.1a1.7 1.7 0 0 1-1.7-1.7v-2.3H26v2.3a1.7 1.7 0 0 1-1.7 1.7h-2.1a1.7 1.7 0 0 1-1.7-1.7v-2.3H19a2 2 0 0 1-2-2z"
        fill="#fff"
      />
      <path d="M23.2 29.5l2.1-5a1.8 1.8 0 0 1 1.7-1.1h10a1.8 1.8 0 0 1 1.7 1.1l2.1 5z" fill="#FF385C" opacity="0.9" />
      <circle cx="22.6" cy="34.8" r="2.1" fill="#FF385C" />
      <circle cx="41.4" cy="34.8" r="2.1" fill="#FF385C" />
      <circle cx="47" cy="17" r="9" fill="#fff" />
      <path d="M47 12.2v8.6M43.4 17.4l3.6 3.6 3.6-3.6" fill="none" stroke="#0A8754" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
export const IconLayers = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3l9 5-9 5-9-5 9-5z" />
    <path d="M3 13l9 5 9-5" />
  </svg>
)
export const IconShare = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3v12" />
    <path d="M7 8l5-5 5 5" />
    <path d="M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" />
  </svg>
)
