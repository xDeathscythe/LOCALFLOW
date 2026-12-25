// A web page sent by the browser extension to a LocalFlow page: the article without menus and ads, a selection, or the
// link alone. On recipe sites the recipe itself comes first.
import { parseHTML } from 'linkedom';
import readability from '@mozilla/readability';
import { documentOf, escapeHtml, markdownOf, normalizeHtml } from '../import/html.mjs';

const list = value => Array.isArray(value) ? value : value ? [value] : [], text = value => typeof value === 'string' ? documentOf(value).body.textContent.replace(/\s+/g, ' ').trim() : '';
function recipeOf(document) {
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    let data; try { data = JSON.parse(script.textContent); } catch { continue; } const all = list(data).flatMap(entry => [entry, ...list(entry?.['@graph'])]), recipe = all.find(entry => list(entry?.['@type']).includes('Recipe')); if (!recipe) continue;
    const steps = list(recipe.recipeInstructions).flatMap(step => typeof step === 'string' ? step.split(/\n+/) : step.itemListElement ? [step.name && `**${step.name}`, ...list(step.itemListElement).map(entry => entry.text || entry.name)] : [step.text || step.name]).map(step => step?.startsWith?.('**') ? step : text(step)).filter(Boolean), time = value => String(value || '').replace(/^P(?:0D)?T?/, '').replace(/(\d+)H/, '$1 h ').replace(/(\d+)M/, '$1 min').trim();
    const facts = [['Yield', list(recipe.recipeYield)[0]], ['Preparation', time(recipe.prepTime)], ['Cooking', time(recipe.cookTime)], ['Total', time(recipe.totalTime)]].filter(([, value]) => value), image = list(recipe.image)[0];
    return { title: text(recipe.name), html: `${image ? `<img src="${escapeHtml(image.url || image)}">` : ''}${recipe.description ? `<p>${escapeHtml(text(recipe.description))}</p>` : ''}${facts.length ? `<p>${facts.map(([name, value]) => `<strong>${name}:</strong> ${escapeHtml(String(value))}`).join(' · ')}</p>` : ''}<h2>Ingredients</h2><ul data-type="taskList">${list(recipe.recipeIngredient || recipe.ingredients).map(item => `<li data-type="taskItem" data-checked="false">${escapeHtml(text(item))}</li>`).join('')}</ul><h2>Steps</h2><ol>${steps.map(step => step.startsWith('**') ? `<li><strong>${escapeHtml(text(step.slice(2)))}</strong></li>` : `<li>${escapeHtml(step)}</li>`).join('')}</ol>` };
  }
  return null;
}
/** clip: { url, title, html, selection, mode: 'article' | 'selection' | 'page' | 'link' }. saveImage(url) stores a picture. */
export async function readClip(clip, saveImage) {
  const base = new URL(clip.url); if (!/^https?:$/.test(base.protocol)) throw new Error('Only web pages can be clipped.');
  let title = String(clip.title || base.hostname).replace(/\s+/g, ' ').trim().slice(0, 300), html = '', byline = '';
  if (clip.mode === 'selection') html = String(clip.selection || ''); else if (clip.mode !== 'link') {
    const { document } = parseHTML(String(clip.html || '')), recipe = recipeOf(document); if (recipe) { title = clip.ownTitle ? title : recipe.title || title; html = recipe.html; }
    if (clip.mode === 'page') html += (html ? '<hr>' : '') + (document.body?.innerHTML || ''); else if (!recipe) { const article = new readability.Readability(document.cloneNode(true), { charThreshold: 200 }).parse(); if (article?.content) { html = article.content; byline = article.byline || ''; if (!clip.ownTitle && article.title) title = article.title.slice(0, 300); } else html = document.body?.innerHTML || ''; }
  }
  const document = documentOf(html), absolute = value => { if (/^data:image\//i.test(value)) return value; try { const url = new URL(value, base); return /^(https?|mailto|tel):$/.test(url.protocol) ? url.href : ''; } catch { return ''; } };
  for (const image of document.querySelectorAll('img')) { const lazy = ['data-src', 'data-lazy-src', 'data-original'].map(name => image.getAttribute(name)).find(Boolean) || image.getAttribute('srcset')?.split(',').at(-1)?.trim().split(' ')[0]; if (lazy && (!image.getAttribute('src') || /^data:/.test(image.getAttribute('src')))) image.setAttribute('src', lazy); }
  for (const element of document.querySelectorAll('nav,[hidden],[aria-hidden=true],[role=navigation],[role=banner],dialog')) element.remove();
  normalizeHtml(document.body, absolute); const saved = new Map(), images = [...document.querySelectorAll('img[src]')]; let failed = 0;
  for (const image of images.slice(0, 80)) { const source = image.getAttribute('src'); if (!saved.has(source)) saved.set(source, await saveImage(source).catch(() => null)); if (saved.get(source)) image.setAttribute('src', saved.get(source)); else { failed++; if (/^data:/.test(source)) image.remove(); } }
  const source = document.createElement('p'), anchor = document.createElement('a'); anchor.setAttribute('href', base.href); anchor.textContent = base.hostname.replace(/^www\./, ''); source.append(anchor); if (byline) source.append(` · ${byline.replace(/\s+/g, ' ').trim().slice(0, 200)}`); document.body.prepend(source);
  return { title: title || base.hostname, url: base.href, html: document.body.innerHTML.trim(), content: markdownOf(document.body), images: saved.size - failed, failed };
}
