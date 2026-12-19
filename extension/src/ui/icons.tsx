import type { SVGAttributes, VNode } from 'preact';

type P = SVGAttributes<SVGSVGElement> & { size?: number };

const base = (size = 18): SVGAttributes<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  'aria-hidden': 'true',
});

const make = (children: VNode | VNode[]) => ({ size, ...rest }: P) => (
  <svg {...base(size)} {...rest}>
    {children}
  </svg>
);

/** Hand-drawn loop: the "circle it" tool */
export const IconCircle = make(<path d="M14.5 4.5c-5-1.2-10.4 1.4-10.5 6.4-.1 4.7 4.3 8.2 9 7.7 4.6-.5 7.9-4 7-8.2-.6-2.9-3.5-5-7.4-5.3" />);
export const IconPen = make(<path d="M4 20c3-1 4.5-3 6-6s3.5-6 6-8c1.5-1.2 3.5-.5 3.8 1.2.3 1.8-1.5 3-3 4.5-2.5 2.3-5 4.5-8 6.5" />);
export const IconRect = make(<rect x="4" y="5" width="16" height="14" rx="2.5" />);
export const IconArrow = make([<path d="M5 19 19 5" />, <path d="M10 5h9v9" />]);
export const IconText = make([<path d="M5 6V4h14v2" />, <path d="M12 4v16" />, <path d="M9 20h6" />]);
export const IconPointer = make([<path d="m4 4 7 16 2.2-6.8L20 11 4 4Z" />]);
export const IconRecord = ({ size = 18, ...rest }: P) => (
  <svg {...base(size)} {...rest}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
  </svg>
);
export const IconStop = ({ size = 18, ...rest }: P) => (
  <svg {...base(size)} {...rest}>
    <rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" stroke="none" />
  </svg>
);
export const IconList = make([<path d="M9 6h11" />, <path d="M9 12h11" />, <path d="M9 18h11" />, <circle cx="4.5" cy="6" r="1" />, <circle cx="4.5" cy="12" r="1" />, <circle cx="4.5" cy="18" r="1" />]);
export const IconCheck = make(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const IconX = make([<path d="M6 6l12 12" />, <path d="M18 6 6 18" />]);
export const IconMic = make([<rect x="9" y="3" width="6" height="11" rx="3" />, <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />, <path d="M12 17.5V21" />]);
export const IconTrash = make([<path d="M4 7h16" />, <path d="M9 7V4.5h6V7" />, <path d="M6.5 7l1 13h9l1-13" />]);
export const IconUndo = make([<path d="M9 14 4 9l5-5" />, <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />]);
export const IconRedo = make([<path d="m15 14 5-5-5-5" />, <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />]);
export const IconFlag = make([<path d="M5 21V4" />, <path d="M5 4h11l-2 4 2 4H5" />]);
export const IconChevron = make(<path d="m9 6 6 6-6 6" />);
export const IconGrip = make([<circle cx="9" cy="6" r=".8" />, <circle cx="15" cy="6" r=".8" />, <circle cx="9" cy="12" r=".8" />, <circle cx="15" cy="12" r=".8" />, <circle cx="9" cy="18" r=".8" />, <circle cx="15" cy="18" r=".8" />]);
export const IconExternal = make([<path d="M14 4h6v6" />, <path d="M20 4 11 13" />, <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />]);
export const IconDownload = make([<path d="M12 4v11" />, <path d="m7 10 5 5 5-5" />, <path d="M5 20h14" />]);
export const IconShare = make([<path d="M12 15V4" />, <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />, <path d="M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6" />]);
export const IconFolder = make(<path d="M4 6.5A1.5 1.5 0 0 1 5.5 5H10l2 2.5h6.5A1.5 1.5 0 0 1 20 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-11Z" />);
export const IconEdit = make([<path d="M4 20h4L19 9l-4-4L4 16v4Z" />, <path d="m13.5 6.5 4 4" />]);
export const IconPlay = ({ size = 18, ...rest }: P) => (
  <svg {...base(size)} {...rest}>
    <path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor" stroke="none" />
  </svg>
);
export const IconSettings = make([<circle cx="12" cy="12" r="3" />, <path d="M12 2.5v3M12 18.5v3M4.2 6l2.6 1.5M17.2 16.5 19.8 18M4.2 18l2.6-1.5M17.2 7.5 19.8 6" />]);
export const IconPlus = make([<path d="M12 5v14" />, <path d="M5 12h14" />]);
