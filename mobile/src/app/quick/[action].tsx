import { router, useLocalSearchParams, useSitemap } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useTree } from '@/core';
import { runAction } from '@/system/PhoneSystem';
import { showError } from '@/ui/toast';

// Widget links may also come from a browser. Never accept writing parameters.
export default function Quick() {
  const { action } = useLocalSearchParams<{ action: string }>(), { items, ready } = useTree(), taken = useRef(false);
  const chat = useSitemap()?.children.some(route => route.href === '/chat');
  useEffect(() => {
    if (!ready || taken.current) return;
    taken.current = true;
    if (action === 'ask' && chat) return router.replace('/chat');
    router.replace('/');
    if (['new', 'search', 'dictate', 'meeting', 'ask', 'append'].includes(action)) void runAction({ action }, items).catch(showError);
  }, [action, chat, items, ready]);
  return null;
}
