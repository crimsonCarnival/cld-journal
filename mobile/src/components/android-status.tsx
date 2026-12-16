import type { ColorTokens } from '@journal/design-tokens';
import { requireOptionalNativeModule } from 'expo';
import { getCalendars } from 'expo-localization';
import { Bell, BellOff, Vibrate } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const icons = { mute: BellOff, vibrate: Vibrate, normal: Bell };
type Snapshot = { battery: number | null; mode: keyof typeof icons | null };
type StatusModule = {
  addListener(event: 'onStatusChange', listener: (status: Snapshot) => void): { remove(): void };
  getStatus(): Snapshot | null;
};

const status =
  Platform.OS === 'android' ? requireOptionalNativeModule<StatusModule>('JournalStatus') : null;
// Expo Go cannot load local Kotlin modules. Use its bundled battery API when present.
const batteryApi =
  Platform.OS === 'android' && !status
    ? requireOptionalNativeModule<{ getBatteryLevelAsync(): Promise<number> }>('ExpoBattery')
    : null;

/** At or below this the battery turns the danger color, like the system's own warning. */
const LOW_BATTERY = 20;

export function AndroidStatus({ colors }: { colors: ColorTokens }) {
  const { t, i18n } = useTranslation();

  const insets = useSafeAreaInsets();
  const [time, setTime] = useState(() => new Date());
  const [{ battery, mode }, setStatus] = useState<Snapshot>({ battery: null, mode: null });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let active = true;
    function refresh() {
      clearTimeout(timer);
      const now = new Date();
      setTime(now);
      const current = status?.getStatus();
      if (current) setStatus(current);
      else if (batteryApi?.getBatteryLevelAsync) {
        void batteryApi
          .getBatteryLevelAsync()
          .then((level) => {
            if (active && level >= 0 && level <= 1) {
              setStatus({ battery: Math.round(level * 100), mode: null });
            }
          })
          .catch(() => {
            /* Battery data can be unavailable on emulators. */
          });
      }
      timer = setTimeout(refresh, 60000 - (now.getTime() % 60000));
    }
    refresh();
    const listener = status?.addListener('onStatusChange', setStatus);
    const lifecycle = AppState.addEventListener('change', (state) => {
      active = state === 'active';
      if (active) refresh();
      else clearTimeout(timer);
    });
    return () => {
      active = false;
      clearTimeout(timer);
      listener?.remove();
      lifecycle.remove();
    };
  }, []);

  const SoundIcon = mode && icons[mode];
  const low = battery !== null && battery <= LOW_BATTERY;
  // Read on each render (once a minute) so a changed setting shows up.
  const uses24h = getCalendars()[0]?.uses24hourClock ?? null;
  return (
    <View
      className="flex-row items-center justify-between px-6"
      style={{ minHeight: Math.max(32, insets.top) }}
    >
      <Text className="font-label text-[15px] text-text" style={{ fontVariant: ['tabular-nums'] }}>
        {time.toLocaleTimeString(i18n.language, {
          hour: 'numeric',
          minute: '2-digit',
          // Follow the phone's 12/24-hour setting; the language's default otherwise.
          hour12: uses24h === null ? undefined : !uses24h,
        })}
      </Text>
      <View className="flex-row items-center gap-2.5">
        {mode && SoundIcon ? (
          <SoundIcon
            size={15}
            color={colors.muted}
            accessible
            accessibilityLabel={t(`deviceStatus.${mode}`)}
          />
        ) : null}
        {battery !== null ? (
          <View
            accessible
            accessibilityLabel={t('deviceStatus.battery', { count: battery })}
            className="flex-row items-center gap-1.5"
          >
            <Text
              className={`font-label text-[13px] ${low ? 'text-danger' : 'text-muted'}`}
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {t('deviceStatus.percent', { count: battery })}
            </Text>
            <View className="flex-row items-center">
              <View
                className={`h-[11px] w-[22px] rounded-[3px] border p-[1.5px] ${
                  low ? 'border-danger' : 'border-muted'
                }`}
              >
                <View
                  className={`h-full rounded-[1.5px] ${low ? 'bg-danger' : 'bg-text'}`}
                  // A sliver stays visible at 1–5% so "nearly empty" still reads as a level.
                  style={{ width: `${Math.max(battery, battery > 0 ? 8 : 0)}%` }}
                />
              </View>
              <View
                className={`ml-[1px] h-[5px] w-[2px] rounded-r-sm ${low ? 'bg-danger' : 'bg-muted'}`}
              />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}
