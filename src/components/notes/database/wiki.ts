// A wiki: pages with an owner and a verification, seen as Home (recent pages), All pages and Pages I own.
import type { DatabaseView, NotesDatabase, Property } from '../../../lib/database';
import { errorText, toast } from './api';
import type { LoadedApi } from './useDatabase';

const view = (name: string, more: Partial<DatabaseView>): DatabaseView => ({ id: crypto.randomUUID(), name, type: 'table', sorts: [], colors: [], ...more });
export const wikiViewNames = ['Home', 'All pages', 'Pages I own'];
/** The three views of a wiki for these properties. */
export function wikiViews(owner: string, verification: string, edited: string, title = 'title'): DatabaseView[] {
  return [view('Home', { type: 'gallery', icon: '🏠', sorts: [{ property: edited, direction: 'desc' }], limit: 25, visible: [title, owner, verification], card: { cover: 'content', size: 'medium' } }),
    view('All pages', { visible: [title, owner, verification, edited], sorts: [{ property: edited, direction: 'desc' }] }),
    view('Pages I own', { visible: [title, verification, edited], filter: { operator: 'and', filters: [{ property: owner, operator: 'contains', value: { me: true } }] }, sorts: [{ property: edited, direction: 'desc' }] })];
}
export const isWiki = (database: Pick<NotesDatabase, 'properties' | 'views'>) => database.properties.some(property => property.type === 'verification') && database.properties.some(property => property.type === 'person' && property.name === 'Owner') && wikiViewNames.every(name => database.views.some(item => item.name === name));
/** Adds Owner, Verification and Last edited when they are missing, and the wiki views in front of the others. */
export async function turnIntoWiki(db: LoadedApi) {
  const id = db.database.id; let home = '';
  try {
    await db.patchStructure(id, base => {
      const properties: Property[] = [...base.properties], find = (test: (property: Property) => boolean, make: () => Property) => { const found = properties.find(test); if (found) return found.id; const next = make(); properties.push(next); return next.id; };
      const free = (name: string) => properties.some(property => property.name === name) ? `${name} ${properties.length}` : name;
      const owner = find(property => property.type === 'person' && /owner/i.test(property.name), () => ({ id: crypto.randomUUID(), name: free('Owner'), type: 'person' }));
      const verification = find(property => property.type === 'verification', () => ({ id: crypto.randomUUID(), name: free('Verification'), type: 'verification' }));
      const edited = find(property => property.type === 'last_edited_time', () => ({ id: crypto.randomUUID(), name: free('Last edited'), type: 'last_edited_time' }));
      const title = properties.find(property => property.type === 'title')!.id;
      const views = wikiViews(owner, verification, edited, title).filter(item => !base.views.some(other => other.name === item.name));
      home = views.find(item => item.name === 'Home')?.id || base.views.find(item => item.name === 'Home')?.id || ''; return { properties, views: [...views, ...base.views] };
    });
    if (home && db.viewStillSelected()) db.selectView(home); toast('This database is a wiki now: Home, All pages and Pages I own');
  } catch (error) { toast(errorText(error), true); }
}
