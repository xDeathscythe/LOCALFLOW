import type { ReactNode } from 'react';

const icon = (paths: ReactNode) => function GardenIcon({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>;
};
export const Mic = icon(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>);
export const Stop = icon(<rect x="7" y="7" width="10" height="10" rx="2.5" fill="currentColor" />);
export const Shelf = icon(<><rect x="3.5" y="4" width="7" height="7" rx="2" /><rect x="13.5" y="4" width="7" height="7" rx="2" /><rect x="3.5" y="14" width="7" height="6" rx="2" /><rect x="13.5" y="14" width="7" height="6" rx="2" /></>);
export const Back = icon(<path d="M14.5 5l-7 7 7 7" />);
export const StepBack = icon(<><circle cx="12" cy="12" r="2.6" /><path d="M12 5.5a6.5 6.5 0 1 0 6.5 6.5M12 2a10 10 0 1 0 10 10" /></>);
export const Gather = icon(<><path d="M4 4l5 5M9 5v4H5M20 4l-5 5M15 5v4h4M4 20l5-5M5 15h4v4M20 20l-5-5M19 15h-4v4" /></>);
export const Page = icon(<><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h4" /></>);
export const Undo = icon(<path d="M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3" />);
export const Redo = icon(<path d="M16 5l4 4-4 4M20 9H10a5.5 5.5 0 0 0 0 11h3" />);
export const Replay = icon(<><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4h4" /><path d="M12 8.5V12l2.5 2" /></>);
export const Further = icon(<path d="M5 19C5 11 10 6 19 5M19 5h-6M19 5v6" />);
export const Challenge = icon(<><path d="M12 3l9 16H3z" /><path d="M12 9.5v4.5M12 16.6v.1" /></>);
export const Turn = icon(<path d="M7 7h9a4 4 0 0 1 4 4v1M10 4L7 7l3 3M17 17H8a4 4 0 0 1-4-4v-1M14 20l3-3-3-3" />);
export const Question = icon(<><path d="M9 9a3 3 0 1 1 4.6 2.5c-1 .7-1.6 1.2-1.6 2.5M12 17.4v.1" /><circle cx="12" cy="12" r="9" /></>);
export const Combine = icon(<><circle cx="9" cy="12" r="5.5" /><circle cx="15" cy="12" r="5.5" /></>);
export const Strong = icon(<path d="M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8L7 19l1.1-5.5L4 9.7 9.6 9z" />);
export const Remove = icon(<path d="M5 7h14M10 11v6M14 11v6M7 7l1 13h8l1-13M9.5 7V4h5v3" />);
export const Close = icon(<path d="M6 6l12 12M18 6L6 18" />);
export const Plus = icon(<path d="M12 5v14M5 12h14" />);
export const Keep = icon(<path d="M5 13l4.5 4.5L19 7" />);
export const Send = icon(<path d="M12 20V5M6 11l6-6 6 6" />);
export const Stormy = icon(<path d="M12 4v16M5.1 8l13.8 8M18.9 8L5.1 16" />);
export const Fit = icon(<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />);
