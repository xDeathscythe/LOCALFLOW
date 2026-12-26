import { AndroidImportance } from 'expo-notifications';
import * as Notifications from 'expo-notifications';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { activity, useLink, useTree } from '@/core';
import { openPage } from '@/pages/actions';
import { showError } from '@/ui/toast';
import { answerAlarm, plan, prefix, reconcile, type Alarm, type Scheduler } from './schedule';

const category = 'LocalFlowReminder', channelId = 'reminders';
Notifications.setNotificationHandler({ handleNotification: async () => ({
  shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
}) });
const scheduler: Scheduler = {
  async pending() {
    return (await Notifications.getAllScheduledNotificationsAsync()).map(({ identifier, content }) => ({ identifier, title: content.title, body: content.body }));
  },
  cancel: Notifications.cancelScheduledNotificationAsync,
  async allow() {
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(channelId, { name: 'Reminders', importance: AndroidImportance.HIGH });
    await Notifications.setNotificationCategoryAsync(category, ['Done', 'Later'].map(buttonTitle => ({
      identifier: buttonTitle, buttonTitle, options: { opensAppToForeground: true },
    })));
    let permission = await Notifications.getPermissionsAsync();
    if (permission.status === 'undetermined' && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
    return permission.granted;
  },
  async schedule({ identifier, title, body, at, pageId, host }) {
    await Notifications.scheduleNotificationAsync({ identifier,
      content: { title, body, data: { pageId, host }, sound: 'default', categoryIdentifier: category },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId },
    });
  },
};

let queue = Promise.resolve(), handled = '';
function respond({ notification, actionIdentifier }: Notifications.NotificationResponse) {
  const { identifier, content } = notification.request, { pageId, host } = content.data ?? {};
  if (!identifier.startsWith(prefix) || identifier === handled || typeof pageId !== 'string' || typeof host !== 'string') return;
  handled = identifier;
  Notifications.clearLastNotificationResponse();
  if (host !== activity.state.get().host) return;
  const alarm: Alarm = { identifier, title: content.title || 'Reminder', body: content.body || '', at: notification.date, host, pageId };
  const action = actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER ? 'Open' : actionIdentifier;
  void answerAlarm(alarm, action, Date.now(), {
    open: openPage, schedule: scheduler.schedule, dismiss: Notifications.dismissNotificationAsync,
  }).catch(showError);
}

export function useReminders() {
  const { ready: treeReady, byId } = useTree(), { phase } = useLink(), state = useSyncExternalStore(activity.state.subscribe, activity.state.get);
  // The cached tree may load before Keychain has restored the pairing on a cold launch.
  const ready = treeReady && (!!state.host || phase === 'unpaired');
  useEffect(() => {
    if (!ready) return;
    const listener = Notifications.addNotificationResponseReceivedListener(respond);
    const last = Notifications.getLastNotificationResponse();
    if (last) respond(last);
    return () => listener.remove();
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout>;
    function sync() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        queue = queue.then(() => reconcile(state.host, plan(state, id => byId.has(id), Date.now()), scheduler)).catch(showError);
      }, 300);
    }
    sync();
    const listener = AppState.addEventListener('change', value => { if (value === 'active') sync(); });
    return () => { clearTimeout(timer); listener.remove(); };
  }, [ready, byId, state]);
}
