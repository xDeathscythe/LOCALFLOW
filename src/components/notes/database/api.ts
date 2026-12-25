// One place for the calls this interface makes, and for what happens after a button or an automation ran.
import type { DatabaseFeatures } from '../../../lib/features-database';
import type { ActionEffect } from '../../../lib/database';

/** Feature methods, also those of areas whose types are not part of this build. */
export const call = <T = unknown>(method: string, value: unknown = {}) => (window.localflow.notesCall as unknown as (method: string, value: unknown) => Promise<T>)(method, value);
export const store = <K extends keyof DatabaseFeatures>(method: K, value: Parameters<DatabaseFeatures[K]>[0]) => call<ReturnType<DatabaseFeatures[K]>>(method, value);
export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^(Error: )+/, '');
export const conflict = (error: unknown) => /changed elsewhere|Reload before/i.test(String(error));

/** Opens a web, mail or phone address outside the app. */
export function openLink(url: string) {
  const address = /^[a-z][a-z\d+.-]*:/i.test(url) ? url : `https://${url}`;
  if (!/^(https?|mailto|tel):/i.test(address)) return;
  void window.localflow.openUrl(address).catch(error => toast(errorText(error), true));
}
export type OpenMode = 'side' | 'center' | 'full' | 'tab';
/** Opens a page anywhere in Notes; `fallback` is the opener of the surrounding view. */
export function openPage(id: string, mode: OpenMode, fallback?: (id: string) => void) {
  const event = new CustomEvent('localflow-open-page', { cancelable: true, detail: { id, ...(mode === 'tab' ? { newTab: true } : mode === 'full' ? {} : { peek: mode }) } });
  if (mode === 'full' && fallback) fallback(id); else if (window.dispatchEvent(event)) fallback?.(id);
}

/** The view a link asked for; the database reads it when it opens. */
const requested = new Map<string, string>();
export function requestView(databaseId: string, viewId: string) { requested.set(databaseId, viewId); window.dispatchEvent(new CustomEvent('localflow-open-view', { detail: { databaseId, viewId } })); }
export const requestedView = (databaseId: string) => { const viewId = requested.get(databaseId); requested.delete(databaseId); return viewId; };
export const viewLink = (databaseId: string, viewId: string) => `localflow-note://${databaseId}?view=${viewId}`;
export const pageLink = (id: string) => `localflow-note://${id}`;

export function toast(message: string, error = false, action?: { label: string; run: () => void }) {
  let host = document.querySelector<HTMLElement>('.dbToasts'); if (!host) { host = document.createElement('div'); host.className = 'dbToasts dbTheme'; host.setAttribute('role', 'status'); document.body.append(host); }
  const item = document.createElement('div'); item.className = 'dbToast'; if (error) item.dataset.error = ''; const text = document.createElement('span'); text.textContent = message; item.append(text);
  if (action) { const button = document.createElement('button'); button.type = 'button'; button.textContent = action.label; button.onclick = () => { item.remove(); action.run(); }; item.append(button); }
  host.append(item); while (host.children.length > 4) host.firstElementChild!.remove(); setTimeout(() => item.remove(), error ? 9000 : 5000);
}
export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d'); if (!context) return; canvas.className = 'dbConfetti'; canvas.width = innerWidth; canvas.height = innerHeight; document.body.append(canvas);
  const palette = ['#e8b04b', '#6aa67a', '#6c95d8', '#c376b4', '#dd7066', '#9b83cf'], start = performance.now();
  const parts = Array.from({ length: 150 }, (_, i) => ({ x: innerWidth / 2, y: innerHeight * .55, vx: (Math.random() - .5) * 17, vy: -7 - Math.random() * 13, size: 5 + Math.random() * 6, turn: Math.random() * 6, spin: (Math.random() - .5) * .4, color: palette[i % palette.length] }));
  const draw = (now: number) => {
    context.clearRect(0, 0, canvas.width, canvas.height); context.globalAlpha = Math.max(0, 1 - Math.max(0, now - start - 1500) / 900);
    for (const part of parts) { part.vy += .38; part.vx *= .985; part.x += part.vx; part.y += part.vy; part.turn += part.spin; context.save(); context.translate(part.x, part.y); context.rotate(part.turn); context.fillStyle = part.color; context.fillRect(-part.size / 2, -part.size / 3, part.size, part.size / 1.6); context.restore(); }
    if (now - start < 2400) requestAnimationFrame(draw); else canvas.remove();
  }; requestAnimationFrame(draw);
}
export function runEffects(effects: ActionEffect[] = [], open?: (id: string) => void) {
  for (const effect of effects) switch (effect.type) {
    case 'open': if (effect.url) openLink(effect.url); else if (effect.pageId) openPage(effect.pageId, 'full', open); break;
    case 'notify': toast(effect.message); break;
    case 'confetti': confetti(); break;
    case 'mail': openLink(effect.url); break;
    case 'insert_blocks': break; // The page that holds the button inserts them.
  }
}
