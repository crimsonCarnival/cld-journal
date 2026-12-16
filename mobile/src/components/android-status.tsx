import type { ColorTokens } from '@journal/design-tokens';
import { requireOptionalNativeModule } from 'expo';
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
  return (
    <View
      className="flex-row items-center justify-between px-5 py-1"
      style={{
        minHeight: Math.max(32, insets.top),
      }}
    >
      <Text className="font-body text-sm text-text">
        {time.toLocaleTimeString(i18n.language, {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })}
      </Text>
      <View className="flex-row items-center gap-3">
        {mode && SoundIcon ? (
          <SoundIcon
            size={16}
            color={colors.text}
            accessible
            accessibilityLabel={t(`deviceStatus.${mode}`)}
          />
        ) : null}
        {battery !== null ? (
          <View
            accessible
            accessibilityLabel={t('deviceStatus.battery', { count: battery })}
            className="flex-row items-center gap-1"
          >
            <Text className="font-body text-sm text-text">
              {t('deviceStatus.percent', { count: battery })}
            </Text>
            <View className="h-3 w-6 rounded-sm border border-text p-[1px]">
              <View className="h-full rounded-sm bg-text" style={{ width: `${battery}%` }} />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}
