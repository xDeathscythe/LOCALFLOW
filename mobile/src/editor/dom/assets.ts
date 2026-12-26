/** Pictures arrive when they are about to be seen, two at a time, and stay for as long as the page is open. */
export type LoadAsset = (url: string, inline: boolean) => Promise<string>;
const isAsset = (url: string) => url.startsWith('localflow-asset:');

export function createAssets(load: LoadAsset) {
  const found = new Map<string, Promise<string>>(), waiting: (() => void)[] = [], wanted = new WeakMap<Element, () => void>();
  let busy = 0;
  const turn = async (url: string, inline: boolean) => {
    if (busy >= 2) await new Promise<void>(done => waiting.push(done));
    busy++;
    try { return await load(url, inline); } finally { busy--; waiting.shift()?.(); }
  };
  const get = (url: string, inline = false) => {
    const key = `${inline}${url}`, known = found.get(key);
    if (known) return known;
    const next = turn(url, inline); found.set(key, next); next.catch(() => found.delete(key));
    return next;
  };
  const near = new IntersectionObserver(entries => { for (const { target, isIntersecting } of entries) if (isIntersecting) { near.unobserve(target); wanted.get(target)?.(); } }, { rootMargin: '900px 0px' });

  /** Shows `url` in `image`. A WebView served over http may not read files, and iOS may not read ours at all: then the picture comes as data. */
  const show = async (image: HTMLImageElement, url: string) => {
    const paint = (src: string) => new Promise<void>((done, failed) => { image.onload = () => done(); image.onerror = () => failed(new Error('This picture could not be drawn.')); image.src = src; });
    if (!isAsset(url)) return paint(url);
    const uri = await get(url);
    try { await paint(uri); } catch (error) { if (!uri.startsWith('file:')) throw error; await paint(await get(url, true)); }
  };
  return {
    show,
    whenNear(element: Element, run: () => void) { wanted.set(element, run); near.observe(element); return () => near.unobserve(element); },
    close: () => near.disconnect(),
  };
}
export type Assets = ReturnType<typeof createAssets>;
