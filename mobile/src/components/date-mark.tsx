import { Text, View } from 'react-native';

import { formatDayHeading, formatMonth, formatWeekday } from '@/lib/format';

type Props = {
  /** Local journal date, YYYY-MM-DD. */
  date: string;
  language: string;
  /** `large` opens a screen; `small` separates days in a list. */
  size?: 'large' | 'small';
};

/** A day set like the head of a diary page: big numeral, weekday and month beside it. */
export function DateMark({ date, language, size = 'small' }: Props) {
  const large = size === 'large';
  const weekday = formatWeekday(date, language);
  const month = formatMonth(date.slice(0, 7), language);
  const day = Number(date.slice(8));
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={formatDayHeading(date, language)}
      className={large ? 'flex-row items-end justify-between gap-3' : 'flex-row items-center gap-3'}
    >
      {large ? null : (
        <Text className="min-w-[44px] text-center font-title text-[32px] leading-[40px] text-accent">
          {day}
        </Text>
      )}
      <View className="shrink">
        {large ? <Text className="font-body text-base capitalize text-muted">{month}</Text> : null}
        <Text className={`font-title capitalize text-text ${large ? 'text-[40px]' : 'text-base'}`}>
          {weekday}
        </Text>
        {large ? null : <Text className="font-body text-sm capitalize text-muted">{month}</Text>}
      </View>
      {large ? (
        <Text className="font-title text-[88px] leading-[92px] text-accent">{day}</Text>
      ) : null}
    </View>
  );
}
