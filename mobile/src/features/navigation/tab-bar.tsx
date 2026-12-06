import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { selectionFeedback } from '@/lib/haptics';

type TabSpec = { icon: IconName; label: string; action?: boolean };

/**
 * Kudosay's tab bar: four destinations around one action. Writing a review
 * is the thing the app exists for, so it sits in the middle as the only
 * green control, rather than hiding behind a place's page.
 */
export function TabBar({
  state,
  navigation,
  descriptors,
  insets,
  unreadCount,
}: BottomTabBarProps & { unreadCount: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const keyboardVisible = useKeyboardVisible();

  const tabs: Record<string, TabSpec> = {
    index: { icon: 'home', label: t('tabs.home') },
    explore: { icon: 'compass', label: t('tabs.explore') },
    write: { icon: 'plus', label: t('tabs.review'), action: true },
    activity: { icon: 'bell', label: t('tabs.activity') },
    account: { icon: 'profile', label: t('tabs.profile') },
  };

  // A custom tab bar has to honour this option itself. Without it, Android
  // lifts the bar above the keyboard, over Explore's and Review's results.
  const hideOnKeyboard = descriptors[state.routes[state.index].key]?.options.tabBarHideOnKeyboard;
  if (hideOnKeyboard && keyboardVisible) return null;

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        { backgroundColor: theme.surface, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, Spacing.two) },
      ]}>
      {state.routes.map((route, index) => {
        const spec = tabs[route.name];
        if (!spec) return null;
        const focused = state.index === index;
        const badge = route.name === 'activity' && unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : null;

        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            selectionFeedback();
            navigation.navigate(route.name, route.params);
          }
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={badge ? `${spec.label}, ${badge}` : spec.label}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
            {spec.action ? (
              <View style={[styles.action, { backgroundColor: theme.primary }]}>
                <Icon name="plus" size={22} color="onPrimary" strokeWidth={2.6} />
              </View>
            ) : (
              <View style={styles.iconWrap}>
                <Icon
                  name={spec.icon}
                  size={24}
                  color={focused ? 'text' : 'textSecondary'}
                  strokeWidth={focused ? 2.4 : 1.9}
                />
                {badge ? (
                  <View style={[styles.badge, { backgroundColor: theme.primary, borderColor: theme.surface }]}>
                    <ThemedText style={[styles.badgeText, { color: theme.onPrimary }]}>{badge}</ThemedText>
                  </View>
                ) : null}
              </View>
            )}
            <ThemedText
              numberOfLines={1}
              style={[
                styles.label,
                { color: focused || spec.action ? theme.text : theme.textSecondary, fontWeight: focused ? 800 : 600 },
              ]}>
              {spec.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

function useKeyboardVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
    paddingHorizontal: Spacing.one,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    minHeight: 48,
  },
  pressed: {
    opacity: 0.6,
  },
  iconWrap: {
    height: 28,
    justifyContent: 'center',
  },
  action: {
    width: 48,
    height: 32,
    marginBottom: -2,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -10,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: 800,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
  },
});
