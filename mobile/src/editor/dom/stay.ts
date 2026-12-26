/** Nothing a page contains may replace the page itself: whatever took its place could talk to the app. */
export function stay(open?: (url: string) => void): () => void {
  const guard = (event: Event) => {
    const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
    if (!link) return;
    event.preventDefault();
    if (event.type === 'click') open?.(link.href);
  };
  for (const type of ['click', 'auxclick']) window.addEventListener(type, guard, true);
  return () => { for (const type of ['click', 'auxclick']) window.removeEventListener(type, guard, true); };
}
