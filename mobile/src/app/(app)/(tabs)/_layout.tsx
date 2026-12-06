import { Tabs } from 'expo-router/js-tabs';

import { useAuth } from '@/auth/context';
import { useUnreadCount } from '@/features/activity/queries';
import { TabBar } from '@/features/navigation/tab-bar';

// Five tabs: Home, Explore, Review (the central action), Activity, Profile.
// A JS tab bar rather than the platform's, so the Review action can be the
// one green control and every tab keeps the same labels on both platforms.
// Tab screens have no header: each lays out its own title.
export default function TabsLayout() {
  const { status } = useAuth();
  const signedIn = status === 'signedIn';
  const unreadCount = useUnreadCount(signedIn);
  const unread = signedIn ? (unreadCount.data?.unread_count ?? 0) : 0;

  return (
    <Tabs screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true }} tabBar={(props) => <TabBar {...props} unreadCount={unread} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="explore" />
      <Tabs.Screen name="write" />
      <Tabs.Screen name="activity" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
