import { useEffect, useRef } from 'react';

const BARS = 5;
// The same five bars as on the notch. They are moved outside React, about 15 times a second while recording.
export function MeetingMeter({ source, active }: { source: 'microphone' | 'remote'; active: boolean }) {
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const past = [0, 0, 0];
    const draw = () => [...root.current?.children || []].forEach((bar, index) => {
      const away = Math.abs(index - 2);
      (bar as HTMLElement).style.transform = `scaleY(${.16 + .84 * past[away] * (1 - .16 * away)})`;
    });
    draw();
    if (!active) return;
    return window.localflow.onMeetingLevel(level => { past.unshift(Math.max(0, Math.min(1, level[source] || 0))); past.pop(); draw(); });
  }, [source, active]);
  return <span className="meetingMeter" data-source={source} ref={root} aria-hidden="true">{Array.from({ length: BARS }, (_, index) => <i key={index} />)}</span>;
}
