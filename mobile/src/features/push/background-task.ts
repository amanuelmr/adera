import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { getCurrentUserId } from '@/auth/storage';
import { describeEventType } from '@/features/activity/event-copy';
import { isForSignedInUser, parsePushPayload } from './payload';

// The backend sends data-only FCM messages on purpose
// (internal/notifications/fcm.go: "clients translate event_type and
// interpolate data themselves") — Android will not display anything for a
// data-only message on its own, so without this task, push notifications
// are silently received and never shown. Runs in foreground, background,
// and terminated states (that's the point of a TaskManager task, not a
// plain addNotificationReceivedListener, which only fires in foreground).
export const BACKGROUND_NOTIFICATION_TASK = 'kudosay-background-notification';

TaskManager.defineTask<Notifications.NotificationTaskPayload>(BACKGROUND_NOTIFICATION_TASK, async ({ data, error }) => {
  if (error || !data || 'actionIdentifier' in data) return; // a tap response, not a received message
  const payload = parsePushPayload((data as { data?: unknown }).data);
  if (!isForSignedInUser(payload, await getCurrentUserId().catch(() => null))) return;
  const body = describeEventType(payload.eventType, payload.data);
  await Notifications.scheduleNotificationAsync({ content: { title: 'Kudosay', body }, trigger: null });
});

// Fire-and-forget, unconditional (not gated to signed-in state like
// PushRegistration's token registration) — this only builds a visible
// notification from whatever arrives; it makes no network calls itself.
// On iOS this needs remote-notification in UIBackgroundModes (the
// enableBackgroundRemoteNotifications plugin option); a build without it
// rejects, which must not surface as an unhandled error at startup.
Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK).catch(() => undefined);
