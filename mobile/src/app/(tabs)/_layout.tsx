import { Tabs } from 'expo-router/js-tabs';
import { BookOpen, CalendarDays, House, Search, Settings } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/theme-provider';

export default function TabsLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.glass,
          borderWidth: 1,
          borderTopWidth: 1,
          borderColor: colors.border,
          borderTopColor: colors.border,
          borderRadius: 28,
          marginHorizontal: 12,
          marginBottom: bottom + 8,
          elevation: 0,
          shadowOpacity: 0,
          height: 70,
          paddingHorizontal: 4,
          paddingTop: 8,
          paddingBottom: 8,
        },
        tabBarItemStyle: { marginHorizontal: 1, borderRadius: 20, minHeight: 48 },

        tabBarLabelStyle: { fontSize: 12, fontFamily: 'Hapna' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, size, focused }) => (
            <House
              color={color}
              size={size}
              fill={focused ? colors.glowViolet : 'transparent'}
              strokeWidth={focused ? 2.5 : 1.5}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="journal"
        options={{
          title: t('tabs.journal'),
          tabBarIcon: ({ color, size, focused }) => (
            <BookOpen
              color={color}
              size={size}
              fill={focused ? colors.glowViolet : 'transparent'}
              strokeWidth={focused ? 2.5 : 1.5}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="calendar"
        options={{
          title: t('tabs.calendar'),
          tabBarIcon: ({ color, size, focused }) => (
            <CalendarDays
              color={color}
              size={size}
              fill={focused ? colors.glowViolet : 'transparent'}
              strokeWidth={focused ? 2.5 : 1.5}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: t('tabs.search'),
          tabBarIcon: ({ color, size, focused }) => (
            <Search
              color={color}
              size={size}
              fill={focused ? colors.glowViolet : 'transparent'}
              strokeWidth={focused ? 2.5 : 1.5}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t('tabs.settings'),
          tabBarIcon: ({ color, size, focused }) => (
            <Settings
              color={color}
              size={size}
              fill={focused ? colors.glowViolet : 'transparent'}
              strokeWidth={focused ? 2.5 : 1.5}
            />
          ),
        }}
      />
    </Tabs>
  );
}
