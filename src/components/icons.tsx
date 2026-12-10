// Original line icons drawn for Psst!. 24x24 grid, 2px round strokes, they inherit the text color.
import type { ReactNode } from "react";

type P = { className?: string };

function Svg({ className = "h-6 w-6", children, fill = "none" }: P & { children: ReactNode; fill?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill={fill} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

export const HomeIcon = (p: P) => (
  <Svg {...p}><path d="M3.5 11.2 12 4l8.5 7.2" /><path d="M6 9.6V19a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9.6" /><path d="M10 20v-5h4v5" /></Svg>
);
export const UserIcon = (p: P) => (
  <Svg {...p}><circle cx="12" cy="8" r="3.7" /><path d="M4.6 20c.8-3.9 3.7-6 7.4-6s6.6 2.1 7.4 6" /></Svg>
);
/** "Send a secret": a wrapped gift. */
export const GiftIcon = (p: P) => (
  <Svg {...p}>
    <rect x="4" y="10.5" width="16" height="9.5" rx="2" /><rect x="3" y="7.5" width="18" height="3.2" rx="1.2" />
    <path d="M12 7.5V20" /><path d="M12 7.5C10.6 3.6 6.4 4 6.7 6c.2 1.3 2.6 1.5 5.3 1.5z" /><path d="M12 7.5c1.4-3.9 5.6-3.5 5.3-1.5-.2 1.3-2.6 1.5-5.3 1.5z" />
  </Svg>
);
export const InboxIcon = (p: P) => (
  <Svg {...p}><path d="M3.8 13.2 6.4 6.4a1.5 1.5 0 0 1 1.4-1h8.4a1.5 1.5 0 0 1 1.4 1l2.6 6.8" /><path d="M3.8 13.2V18a1.5 1.5 0 0 0 1.5 1.5h13.4a1.5 1.5 0 0 0 1.5-1.5v-4.8h-4.6l-1.1 2.1H9.5l-1.1-2.1z" /></Svg>
);
export const ChatIcon = (p: P) => (
  <Svg {...p}><path d="M5.5 4.8h13a2.5 2.5 0 0 1 2.5 2.5v7.4a2.5 2.5 0 0 1-2.5 2.5H13l-4.4 3.3v-3.3H5.5A2.5 2.5 0 0 1 3 14.7V7.3a2.5 2.5 0 0 1 2.5-2.5z" /><path d="M8 10.9h.01M12 10.9h.01M16 10.9h.01" strokeWidth="2.6" /></Svg>
);
/** Settings: a soft eight-point cog. */
export const GearIcon = (p: P) => (
  <Svg {...p}>
    <path d="M12 2.9l1.5 2.4 2.8-.6.9 2.7 2.7.9-.6 2.8L21.1 12l-2.4 1.5.6 2.8-2.7.9-.9 2.7-2.8-.6L12 21.1l-1.5-2.4-2.8.6-.9-2.7-2.7-.9.6-2.8L2.9 12l2.4-1.5-.6-2.8 2.7-.9.9-2.7 2.8.6z" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
);
export const FunnelIcon = (p: P) => (
  <Svg {...p}><path d="M4 5.5h16l-6.2 7.3v5.4l-3.6 1.8v-7.2z" /></Svg>
);
export const SearchIcon = (p: P) => (
  <Svg {...p} className={p.className ?? "h-5 w-5"}><circle cx="11" cy="11" r="6.8" strokeWidth="2.5" /><path d="M20 20l-4.2-4.2" strokeWidth="2.5" /></Svg>
);
export const BackIcon = (p: P) => (
  <Svg {...p}><path d="M15 5l-7 7 7 7" /></Svg>
);
export const SendArrowIcon = (p: P) => (
  <Svg {...p}><path d="M4.5 12h14" /><path d="M13 6l6 6-6 6" /></Svg>
);
export const PencilIcon = (p: P) => (
  <Svg {...p}><path d="M4 20l.9-4L16.6 4.3a2 2 0 0 1 2.8 2.8L7.7 18.9z" /><path d="M14.6 6.3l3 3" /></Svg>
);
export const DotsIcon = (p: P) => (
  <Svg {...p}><path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.2" /></Svg>
);
export const LockIcon = (p: P) => (
  <Svg {...p}><rect x="5" y="10.5" width="14" height="9.5" rx="2.4" /><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" /><path d="M12 14.4v2" /></Svg>
);
export const CloseIcon = (p: P) => (
  <Svg {...p}><path d="M6 6l12 12M18 6L6 18" /></Svg>
);
export const LinesIcon = (p: P) => (
  <Svg {...p}><path d="M5 7h14M5 12h14M5 17h9" /></Svg>
);
export const SmileIcon = (p: P) => (
  <Svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="M8.6 14.2c.9 1.2 2 1.8 3.4 1.8s2.5-.6 3.4-1.8" /><path d="M9.2 9.6h.01M14.8 9.6h.01" strokeWidth="2.6" /></Svg>
);
export const LinkIcon = (p: P) => (
  <Svg {...p}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></Svg>
);
/** Default avatar: head and shoulders. */
export const PersonFill = ({ className = "h-full w-full" }: P) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <circle cx="24" cy="18" r="8" fill="currentColor" /><path d="M8 44c1.4-8.6 8-13 16-13s14.6 4.4 16 13z" fill="currentColor" />
  </svg>
);

/** Heart outline (the filled one is HeartIcon in ui.tsx). */
export const HeartOutlineIcon = (p: P) => (
  <Svg {...p}><path d="M12 20.4s-7.6-4.9-7.6-10.5A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.6 2.7c0 5.6-7.6 10.5-7.6 10.5z" /></Svg>
);
export const CommentIcon = (p: P) => (
  <Svg {...p}><path d="M5.5 5h13A2.5 2.5 0 0 1 21 7.5v7a2.5 2.5 0 0 1-2.5 2.5H12l-4.5 3.5V17H5.5A2.5 2.5 0 0 1 3 14.5v-7A2.5 2.5 0 0 1 5.5 5z" /></Svg>
);
/** Public: a globe. */
export const GlobeIcon = (p: P) => (
  <Svg {...p}><circle cx="12" cy="12" r="8.6" /><path d="M3.6 12h16.8" /><path d="M12 3.4c2.6 2.4 3.9 5.3 3.9 8.6s-1.3 6.2-3.9 8.6c-2.6-2.4-3.9-5.3-3.9-8.6s1.3-6.2 3.9-8.6z" /></Svg>
);
/** Private: one person with a tag. */
export const UserTagIcon = (p: P) => (
  <Svg {...p}><circle cx="10" cy="8" r="3.5" /><path d="M3.8 19.5c.7-3.6 3.2-5.5 6.2-5.5 1.4 0 2.6.4 3.6 1.1" /><path d="M15.5 16.5l2.2-2.2 3.3.1.1 3.3-2.2 2.2z" /><path d="M19 16.6h.01" strokeWidth="2.6" /></Svg>
);
export const PlusIcon = (p: P) => (
  <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>
);
export const FlagIcon = (p: P) => (
  <Svg {...p}><path d="M6 21V4" /><path d="M6 4.5h11l-2 4 2 4H6" /></Svg>
);
export const TrashIcon = (p: P) => (
  <Svg {...p}><path d="M4.5 7h15" /><path d="M9.5 7V4.8h5V7" /><path d="M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7" /><path d="M10 11v5.5M14 11v5.5" /></Svg>
);
export const NoteIcon = (p: P) => (
  <Svg {...p}><path d="M5 4.5h14v10.2L14.7 19H5z" /><path d="M14.5 19v-4.5H19" /><path d="M8.5 9h7M8.5 12.5h4" /></Svg>
);
export const TextIcon = (p: P) => (
  <Svg {...p}><path d="M5 6.5h14M12 6.5V19M9 19h6" /></Svg>
);
export const CheckIcon = (p: P) => (
  <Svg {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>
);
export const MusicIcon = (p: P) => (
  <Svg {...p}><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></Svg>
);
export const PlayIcon = (p: P) => (
  <Svg {...p} fill="currentColor"><path d="M8 5.5v13l11-6.5z" /></Svg>
);
export const PauseIcon = (p: P) => (
  <Svg {...p} fill="currentColor"><path d="M7 5.5h3.5v13H7zM13.5 5.5H17v13h-3.5z" /></Svg>
);
export const ShareIcon = (p: P) => (
  <Svg {...p}><path d="M12 15V4" /><path d="M7.5 8.2 12 3.7l4.5 4.5" /><path d="M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5" /></Svg>
);
export const BookIcon = (p: P) => (
  <Svg {...p}><path d="M12 6.5C10.5 5.3 8.2 4.8 5 5v13c3.2-.2 5.5.3 7 1.5 1.5-1.2 3.8-1.7 7-1.5V5c-3.2-.2-5.5.3-7 1.5z" /><path d="M12 6.5v13" /></Svg>
);
export const ChevronUpIcon = (p: P) => (
  <Svg {...p}><path d="M6 14.5 12 8.5l6 6" /></Svg>
);
export const ArrowUpIcon = (p: P) => (
  <Svg {...p}><path d="M12 19V5" /><path d="M6.5 10.5 12 5l5.5 5.5" /></Svg>
);
export const ArrowDownIcon = (p: P) => (
  <Svg {...p}><path d="M12 5v14" /><path d="M6.5 13.5 12 19l5.5-5.5" /></Svg>
);

export const ImageIcon = (p: P) => (
  <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="M21 16l-5-5-8 9" /></Svg>
);
export const VideoIcon = (p: P) => (
  <Svg {...p}><rect x="3" y="6" width="13" height="12" rx="3" /><path d="M16 10.5l5-3v9l-5-3z" /></Svg>
);
export const MicIcon = (p: P) => (
  <Svg {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></Svg>
);
export const StopIcon = (p: P) => (
  <Svg {...p}><rect x="6" y="6" width="12" height="12" rx="2" /></Svg>
);
export const QrIcon = (p: P) => (
  <Svg {...p}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1" /></Svg>
);
export const UsersIcon = (p: P) => (
  <Svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.5-3.6 3-5.5 6.5-5.5s6 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c1.8.6 3.1 2.2 3.5 5.2" /></Svg>
);
