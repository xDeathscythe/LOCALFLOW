// Visual order only. Keep the saved groups and keyboard cycle intact.
export function slideActiveTab(list: HTMLElement) {
  const selected = list.querySelector<HTMLElement>('[data-active=true]');
  if (!selected) return;
  const children = Array.from(list.children) as HTMLElement[];
  const animate = list.dataset.ready && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const before = animate && children.map(child => child.getBoundingClientRect().left);
  list.dataset.ready = 'true';
  for (const child of children) {
    for (const motion of child.getAnimations()) if (motion.id === 'tab-slide') motion.cancel();
    child.style.order = child === selected ? '-1' : '';
  }
  list.scrollLeft = 0;
  if (!before) return;
  const offsets = children.map((child, i) => before[i] - child.getBoundingClientRect().left);
  children.forEach((child, i) => {
    if (!offsets[i]) return;
    if (child === selected) {
      child.animate([{ transform: `translateX(${offsets[i]}px)` }, { transform: 'none' }],
        { id: 'tab-slide', duration: 260, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    } else {
      child.animate([{ opacity: 0 }, { opacity: 1 }], { id: 'tab-slide', duration: 180, easing: 'ease-in' });
    }
  });
}
