"use client";

/**
 * Ikony SVG aplikacji (styl liniowy, currentColor) — żadnych emoji jako ikon.
 * Każda ikona: viewBox 24×24, stroke 1.8, zaokrąglone końce.
 */

interface IconProps {
  size?: number;
  className?: string;
}

function base(size: number, className: string | undefined, children: React.ReactNode) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const IconRadar = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" opacity="0.55" />
      <path d="M12 12 18.5 5.5" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="16.2" cy="14.8" r="1.3" fill="currentColor" stroke="none" />
    </>
  ));

export const IconPlane = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <path d="M10.5 13.5 3 11l1.5-1.5L11 11l3.7-5.6c.5-.8 1.7-1 2.5-.4.8.6.9 1.7.4 2.5L14 12.6l1.2 6.4L13.7 20l-2.2-4.8-2.8 2-1.7.3 1-2.3-1.2-2.7 2.2.6 1.5 1.4Z" />
  ));

export const IconTower = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M9 21 10.2 10M15 21 13.8 10" />
      <path d="M7.5 10h9l-1-4h-7l-1 4Z" />
      <path d="M12 6V3.5" />
      <circle cx="12" cy="2.8" r="0.6" fill="currentColor" stroke="none" />
      <path d="M5 21h14" />
    </>
  ));

export const IconEye = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3.2" />
    </>
  ));

export const IconMenu = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </>
  ));

export const IconSearch = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.3-4.3" />
    </>
  ));

export const IconLayers = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z" />
      <path d="m3.5 12.5 8.5 4.2 8.5-4.2" />
      <path d="m3.5 17 8.5 4.2 8.5-4.2" opacity="0.55" />
    </>
  ));

export const IconCompass = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
    </>
  ));

export const IconTarget = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    </>
  ));

export const IconPlus = ({ size = 22, className }: IconProps) =>
  base(size, className, <path d="M12 5v14M5 12h14" />);

export const IconMinus = ({ size = 22, className }: IconProps) =>
  base(size, className, <path d="M5 12h14" />);

export const IconClose = ({ size = 22, className }: IconProps) =>
  base(size, className, <path d="m6 6 12 12M18 6 6 18" />);

export const IconStar = ({ size = 22, className, filled }: IconProps & { filled?: boolean }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
    focusable="false"
  >
    <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5Z" />
  </svg>
);

export const IconShare = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M12 15V4" />
      <path d="m7.5 8 4.5-4.5L16.5 8" />
      <path d="M5 13v6a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6" />
    </>
  ));

export const IconBell = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 3h-15L6 16Z" />
      <path d="M10 21a2.2 2.2 0 0 0 4 0" />
    </>
  ));

export const IconReplay = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M4.5 9.5A8 8 0 1 1 4 15" />
      <path d="M4 4v5.5h5.5" />
      <path d="M12 8v4.5l3 2" />
    </>
  ));

export const IconPlay = ({ size = 22, className }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true" focusable="false">
    <path d="M7 4.8v14.4c0 .8.9 1.3 1.6.9l11-7.2c.6-.4.6-1.4 0-1.8l-11-7.2c-.7-.4-1.6.1-1.6.9Z" />
  </svg>
);

export const IconPause = ({ size = 22, className }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true" focusable="false">
    <rect x="6" y="4.5" width="4" height="15" rx="1.2" />
    <rect x="14" y="4.5" width="4" height="15" rx="1.2" />
  </svg>
);

export const IconCamera = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13.5" r="3.4" />
    </>
  ));

export const IconMap = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z" />
      <path d="M9 4v14M15 6v14" />
    </>
  ));

export const IconCockpit = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 12 8.5 8M12 12l4.5-1.5" />
      <path d="M5 19.5a9 9 0 0 0 14 0" opacity="0.55" />
    </>
  ));

export const IconChase = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M3 17c4-1 6.5-3.5 8-7" strokeDasharray="2.5 3" />
      <path d="M13.5 4.5 21 3l-1.8 7.2-3.4-2.6-2.3 3.1-1.6-.8 1.7-3.4-2.7-1 2.6-.9Z" />
    </>
  ));

export const IconTour = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m10.5 9.5 5 2.5-5 2.5v-5Z" fill="currentColor" stroke="none" />
    </>
  ));

export const IconInfo = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <circle cx="12" cy="7.8" r="1.1" fill="currentColor" stroke="none" />
    </>
  ));

export const IconDownload = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M12 4v11" />
      <path d="m6.5 10.5 5.5 5.5 5.5-5.5" />
      <path d="M4.5 20h15" />
    </>
  ));

export const IconChevron = ({ size = 22, className }: IconProps) =>
  base(size, className, <path d="m9 5 7 7-7 7" />);

export const IconAlert = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M12 4 2.8 20h18.4L12 4Z" />
      <path d="M12 10v4.5" />
      <circle cx="12" cy="17.2" r="0.9" fill="currentColor" stroke="none" />
    </>
  ));

export const IconShield = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <path d="M12 3.5 5 6v5.5c0 4.5 3 7.6 7 9 4-1.4 7-4.5 7-9V6l-7-2.5Z" />
  ));

export const IconWind = ({ size = 22, className }: IconProps) =>
  base(size, className, (
    <>
      <path d="M3 8h9.5a2.5 2.5 0 1 0-2.4-3.2" />
      <path d="M2.5 12.5H17a2.5 2.5 0 1 1-2.4 3.2" />
      <path d="M3 17h6" opacity="0.6" />
    </>
  ));

export const IconCheck = ({ size = 22, className }: IconProps) =>
  base(size, className, <path d="m4.5 12.5 5 5 10-11" />);
