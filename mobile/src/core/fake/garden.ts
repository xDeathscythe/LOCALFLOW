import type { Garden, Thought } from '~/src/garden/types';

const at = Date.now() - 5 * 3_600_000;
const thought = (id: string, x: number, y: number, text: string, more: Partial<Thought> = {}): Thought => ({ id, x, y, text, kind: 'thought', by: 'me', createdAt: at, ...more });

// Three groups: distances inside one are small enough for the rings to join (src/garden/geometry.mjs).
export const sampleGarden = (): Garden => ({
  id: 'garden-sample-1', title: 'A quieter phone', createdAt: at - 86_400_000, updatedAt: at, revision: 14, noteIds: ['ideas-0007'],
  thoughts: [
    thought('t-01', -470, -190, 'The phone should be for catching thoughts, not for sorting them', { strong: true }),
    thought('t-02', -180, -220, 'Talking is faster than typing with thumbs'),
    thought('t-03', -450, -20, 'What if it never showed a list first?'),
    thought('t-04', -160, -60, 'Snimi, pusti, zaboravi. Neka se samo vrati kad zatreba.'),
    thought('t-05', -330, 130, 'Open on the thing you were holding last', { kind: 'moss', by: 'niwa', verb: 'further', parents: ['t-03'] }),
    thought('t-06', 440, -260, 'People do not trust what happens after they stop talking'),
    thought('t-07', 700, -250, 'Show every phrase as soon as it is understood'),
    thought('t-08', 470, -90, 'Offline has to feel the same as online', { strong: true }),
    thought('t-09', 720, -80, 'Is it recording? You should know without looking.', { kind: 'moss', by: 'niwa', verb: 'question', parents: ['t-06'] }),
    thought('t-10', 600, 70, 'The note has to come back by itself.', { kind: 'leaf', source: { noteId: 'ideas-0003', label: 'Why people stop writing notes' } }),
    thought('t-11', 60, 480, 'One colour, one accent, plenty of sand'),
    thought('t-12', 300, 470, '静けさも機能のひとつ'),
    thought('t-13', 90, 620, 'A small vibration when a phrase lands', { verb: 'combine', by: 'niwa', parents: ['t-07', 't-09'] }),
    thought('t-14', 340, 610, 'No badges'),
  ],
  reading: {
    at, revision: 14, whole: 'A phone that takes a thought from you and does not ask for anything back.',
    tension: 'You want it to stay silent, and you want proof that it heard you.', missing: 'What happens when the computer stays off for a week.',
    groups: [
      { name: 'Catching', line: 'Speaking first, order later.', ids: ['t-01', 't-02', 't-03', 't-04', 't-05'] },
      { name: 'Trust', line: 'Knowing that it was heard.', ids: ['t-06', 't-07', 't-08', 't-09', 't-10'] },
      { name: 'Quiet', line: 'Fewer things on the screen.', ids: ['t-11', 't-12', 't-13', 't-14'] },
    ],
  },
});
