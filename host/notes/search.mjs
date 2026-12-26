import { DatabaseSync } from 'node:sqlite';

const QUOTE = 160;
// Scripts written without spaces are indexed by character and searched as phrases, so any part of a run matches.
const token = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}\p{sc=Tibetan}]\p{M}*|[[\p{L}\p{M}\p{N}]--[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}\p{sc=Tibetan}]]+/gv;
// Letters Unicode does not decompose into a base letter and a mark.
const letters = { đ:'d', ł:'l', ø:'o', ħ:'h', ŧ:'t', ı:'i', ß:'ss', æ:'ae', œ:'oe', ς:'σ' };
// Kana voicing marks distinguish letters and stay.
const fold = text => /^[\0-\x7f]*$/.test(text) ? text.toLowerCase() : text.toLowerCase().normalize('NFKD').replace(/[[\p{Diacritic}&&\p{M}]--[\u3099\u309a]]/gv, '').replace(/[đłøħŧıßæœς]/g, value => letters[value]).normalize('NFC');
const words = text => fold(text).match(token) || [];
const plain = markdown => markdown.replace(/!?\[([^\]\n]{0,500})\]\([^)\n]{0,4000}\)/g, '$1').replace(/<[^<>]{1,2000}>|&nbsp;|\|/g, ' ').replace(/^[ \t]*(?:(?:#{1,6}|>|[-*+]|\d{1,9}[.)])[ \t]+)+(?:\[[ xX]\][ \t]+)?/gm, '').replace(/[*~`]+|\\(?=[!-/:-@[-`{-~])|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, '');

function parse(query, any) {
  const runs = [...new Set(fold(query).match(/[\p{L}\p{M}\p{N}]+/gu) || [])].map(run => run.match(token) || []);
  if (!any) return runs.slice(0, 24).map((run, at, all) => ({ text: run.join(' '), prefix: at === all.length - 1 && /[\p{L}\p{M}\p{N}]$/u.test(query) }));
  // A long run without spaces never repeats whole; its neighbouring pairs do.
  return [...new Set(runs.flatMap(run => run.length > 2 ? run.slice(1).map((value, at) => `${run[at]} ${value}`) : [run.join(' ')]))].slice(0, 200).map(text => ({ text }));
}

function* pieces(text) {
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    for (let at = 0; at < line.length; at += QUOTE / 2) {
      const space = line.indexOf(' ', at), from = at && space >= 0 && space < at + 30 ? space + 1 : at;
      const gap = line.lastIndexOf(' ', from + QUOTE), to = from + QUOTE >= line.length ? line.length : gap > from + QUOTE / 2 ? gap : from + QUOTE;
      yield { text: line.slice(from, to).replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g, ''), before: from > 0, after: to < line.length };
      if (to === line.length) break;
    }
  }
}
function quote(text, terms) {
  const weigh = found => terms.reduce((sum, term) => found(term) ? sum + term.weight : sum, 0), all = weigh(() => true);
  let best, score = 0, first;
  for (const piece of pieces(text)) {
    first ||= piece;
    const folded = ` ${words(piece.text).join(' ')} `;
    const found = weigh(term => folded.includes(` ${term.text}${term.prefix ? '' : ' '}`));
    if (found > score) { best = piece; score = found; if (found === all) break; }
  }
  best ||= first;
  return best ? `${best.before ? '…' : ''}${best.text.trim()}${best.after ? '…' : ''}` : '';
}

// The index lives in memory: nothing is added to the owner's database, and the change log keeps it current.
export function createNotesSearch(storage, find, parentOf) {
  const rowOf = new Map(), ids = [];
  let index, cursor = 0, add, drop, match, pagesWith;
  const content = id => plain(storage.db.prepare('SELECT content FROM documents WHERE id=?').get(id)?.content || '');
  const refresh = () => {
    const latest = Number(storage.db.prepare('SELECT coalesce(max(seq),0) AS value FROM remote_sync_changes').get().value);
    if (index && latest === cursor) return;
    const changed = index ? storage.db.prepare("SELECT DISTINCT id FROM remote_sync_changes WHERE seq>? AND kind='page'").all(cursor) : storage.db.prepare('SELECT id FROM pages').all();
    if (!index) {
      index = new DatabaseSync(':memory:');
      index.exec("CREATE VIRTUAL TABLE search USING fts5(label,body,content='',contentless_delete=1,tokenize='ascii'); CREATE VIRTUAL TABLE vocabulary USING fts5vocab(search,'row')");
      add = index.prepare('INSERT INTO search(rowid,label,body) VALUES(?,?,?)'); drop = index.prepare('DELETE FROM search WHERE rowid=?');
      match = index.prepare('SELECT rowid FROM search WHERE search MATCH ? ORDER BY bm25(search,8,1) LIMIT ?');
      pagesWith = index.prepare('SELECT doc FROM vocabulary WHERE term=?');
    }
    index.exec('BEGIN');
    for (const { id } of changed) {
      if (rowOf.has(id)) drop.run(rowOf.get(id)); else { ids.push(id); rowOf.set(id, ids.length); }
      const item = find(id);
      if (item) add.run(rowOf.get(id), words(item.label).join(' '), item.kind === 'note' ? words(content(id)).join(' ') : '');
    }
    index.exec('COMMIT'); cursor = latest;
  };
  const path = id => { const labels = []; for (let parent = parentOf(id); parent; parent = parentOf(parent.id)) labels.unshift(parent.label); return labels.join(' / '); };
  // ponytail: page titles and text only; values inside a database are searched by databasePage({ search }).
  return function search({ query, limit = 20, any = false } = {}) {
    if (typeof query !== 'string' || query.length > 20_000 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('Enter up to 20,000 characters and a limit of 1–100.');
    const terms = parse(query, any === true);
    if (!terms.length) return { results: [] };
    refresh();
    // The quote shows the passage with the rarest words of the query, as the ranking does.
    for (const term of terms) term.weight = Math.log(1 + ids.length / (pagesWith.get(term.text.split(' ')[0])?.doc || 1));
    const found = match.all(terms.map(term => `"${term.text}"${term.prefix ? '*' : ''}`).join(any === true ? ' OR ' : ' '), limit);
    return { results: found.map(({ rowid }) => { const item = find(ids[rowid - 1]); return { id: item.id, label: item.label, quote: item.kind === 'note' ? quote(content(item.id), terms) : '', updatedAt: item.updatedAt, path: path(item.id) }; }) };
  };
}
