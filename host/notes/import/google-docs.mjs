// A Google Docs page downloaded as "Web page (.html, zipped)": bold, italic and colors sit in CSS classes, nested lists
// are flat lists with the depth in their class name, and links go through a redirect of Google.
export const isGoogleDocs = document => /lst-kix_|google\.com\/url\?q=/.test(document.documentElement?.innerHTML?.slice(0, 400_000) || '') || Boolean(document.querySelector('style') && document.querySelector('body.doc-content, p.c0, p.c1, span.c0, span.c1'));

export function prepareGoogleDocs(document) {
  // Styles of simple class rules are written onto the elements, so that the usual cleaning keeps what they mean.
  const rules = new Map();
  for (const style of document.querySelectorAll('style')) for (const match of style.textContent.matchAll(/(?<=^|})\s*((?:\.[\w-]+\s*,?\s*)+)\{([^}]*)\}/g)) for (const name of match[1].split(',').map(part => part.trim().slice(1)).filter(Boolean)) rules.set(name, `${rules.get(name) || ''}${match[2]};`);
  if (rules.size) for (const element of document.querySelectorAll('[class]')) { const extra = [...element.classList].map(name => rules.get(name)).filter(Boolean).join(''); if (extra) element.setAttribute('style', `${extra}${element.getAttribute('style') || ''}`); }
  for (const anchor of document.querySelectorAll('a[href*="google.com/url?"]')) { try { const target = new URL(anchor.getAttribute('href')).searchParams.get('q'); if (target) anchor.setAttribute('href', target); } catch {} }
  // Lists: <ul class="lst-kix_x-1"> after <ul class="lst-kix_x-0"> is a list inside the last item of the one before.
  const depth = list => Number([...list.classList].map(name => name.match(/^lst-kix_[\w]+-(\d+)$/)?.[1]).find(Boolean) ?? -1);
  for (const list of [...document.querySelectorAll('ul, ol')]) {
    const level = depth(list); if (level < 1 || !list.isConnected) continue;
    // The nearest list above with a smaller depth owns it; it may itself already sit in an item.
    let owner = list.previousElementSibling; while (owner && /^(ul|ol)$/.test(owner.localName) && depth(owner) >= level) owner = owner.previousElementSibling;
    if (!owner || !/^(ul|ol)$/.test(owner.localName)) continue;
    let target = owner; for (let at = depth(owner); at < level - 1; at++) { const inner = target.lastElementChild?.querySelector(':scope > ul:last-child, :scope > ol:last-child'); if (!inner) break; target = inner; }
    const item = target.lastElementChild; if (item?.localName !== 'li') continue;
    const same = [...item.children].reverse().find(child => /^(ul|ol)$/.test(child.localName) && child.localName === list.localName && depth(child) === level);
    if (same) { same.append(...list.childNodes); list.remove(); } else item.append(list);
  }
}
