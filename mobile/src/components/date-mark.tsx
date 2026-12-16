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
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={formatDayHeading(date, language)}
      className="flex-row items-center gap-3"
    >
      <Text
        className={`font-serif text-text ${
          large ? 'text-[64px] leading-[72px]' : 'text-[32px] leading-[40px]'
        }`}
      >
        {Number(date.slice(8))}
      </Text>
      <View>
        <Text className={`font-serif capitalize text-text ${large ? 'text-xl' : 'text-base'}`}>
          {formatWeekday(date, language)}
        </Text>
        <Text className="text-sm capitalize text-muted">
          {formatMonth(date.slice(0, 7), language)}
        </Text>
      </View>
    </View>
  );
}
