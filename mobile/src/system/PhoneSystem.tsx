import { router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Platform } from 'react-native';
import { appendToPage, createPage, garden, type NoteNode, useLink, useNode, useRecent, useSettings, useTree } from '@/core';
import { openPage } from '@/pages/actions';
import { PagePicker } from '@/pages/PagePicker';
import { ActionList } from '@/ui/ActionList';
import { NameSheet } from '@/ui/NameSheet';
import { usePrefs } from '@/ui/prefs';
import { openSheet } from '@/ui/sheets';
import { showError, showToast } from '@/ui/toast';
import { offerMeeting } from '@/voice/RoomMeetings';
import { beginVoice } from '@/voice/session';
import { system, type Command } from '../../modules/localflow-system';
import { display, uniquePage } from './display';

async function ask(text: string) {
  const { id } = await garden<{ id: string }>('create', { title: text.slice(0, 80) });
  router.push({ pathname: '/garden/[id]', params: { id } });
  showToast('Asking Niwa…');
  await garden('grow', { id, ids: [], verb: 'ask', text });
}

export async function runAction({ action, name, text, id }: Command, items: NoteNode[]) {
  switch (action) {
    case 'new': return openPage(await createPage({ label: name, content: text }), { new: '1' });
    case 'meeting': return offerMeeting();
    case 'search': return router.push({ pathname: '/search', params: { q: text ?? '' } });
    case 'dictate': return openSheet(<ActionList title="Dictation" actions={[
      { icon: 'mic', label: 'Start dictating', run: () => void beginVoice() },
    ]} />);
    case 'ask': return openSheet(<NameSheet title="Ask Niwa" placeholder="What would you like to know?" action="Ask in a new garden" onDone={question => void ask(question).catch(showError)} />);
    case 'open':
    case 'append': {
      if (id) return openPage(id);
      const append = action === 'append';
      if (append && !text) return openSheet(<NameSheet title="Add text" action="Choose a page" onDone={value =>
        void runAction({ action: 'append', text: value }, items).catch(showError)} />);
      const select = async (node: NoteNode) => {
        if (append && text) await appendToPage(node.id, text);
        openPage(node.id);
      };
      const match = name && uniquePage(items, name, append);
      if (match) return select(match);
      // A repeated title must never silently send words to the wrong page.
      openSheet(<PagePicker title={append ? 'Add text to which page?' : 'Open which page?'} notesOnly={append}
        onPick={node => { if (node) void select(node).catch(showError); }} />, { tall: true });
    }
  }
}

// Serialize writes, including the empty snapshot on disconnect, so an old index
// can never finish replacing a newer one.
let publishing = Promise.resolve(), generation = 0, indexed = '';
export function PhoneSystem() {
  const { ready, items } = useTree(), { favorites } = useSettings(), recent = useRecent(3);
  const { systemSearch, widgetPage, showLocked } = usePrefs(), pinned = useNode(widgetPage ?? '');
  const paired = useLink().phase !== 'unpaired';
  const state = useMemo(() => system && ready ? display(items, favorites, recent, { systemSearch, widgetPage: pinned?.id ?? widgetPage, showLocked }, paired) : null,
    [ready, items, favorites, recent, systemSearch, widgetPage, pinned, showLocked, paired]);
  useEffect(() => {
    const native = system;
    if (!state || !native) return;
    const current = ++generation;
    const send = () => {
      // Spotlight can take seconds to finish. Never queue a widget purge behind it.
      void native.publishWidgets(state.snapshot).catch(showError);
      publishing = publishing.then(async () => {
        if (current !== generation) return;
        const next = JSON.stringify(state.pages);
        if (indexed === next) return;
        await native.publishSearch(state.pages);
        indexed = next;
      }).catch(error => {
        // The pages themselves are safe, and the next change tries again. Only names that could not be taken back matter to the user.
        console.warn('Phone search was not updated.', error);
        if (!state.pages.length && indexed) showError(new Error('Page names could not be removed from the search of this phone. Restart the phone, or delete the app to remove them.'));
      });
    };
    if (!paired || !state.pages.length) return send();
    const timer = setTimeout(send, 250);
    return () => clearTimeout(timer);
  }, [state, paired]);

  useEffect(() => {
    const native = system;
    if (!ready || !native || Platform.OS !== 'ios') return;
    const take = () => void native.takeActions().then(async commands => {
      for (const command of commands) await runAction(command, items).catch(showError);
    }).catch(showError);
    const subscription = native.addListener('onAction', take);
    take();
    return () => subscription.remove();
  }, [ready, items]);
  return null;
}
