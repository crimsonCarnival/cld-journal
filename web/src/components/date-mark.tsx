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
  const Heading = large ? 'h1' : 'h2';
  return (
    <Heading
      aria-label={formatDayHeading(date, language)}
      className={large ? 'flex items-end justify-between gap-3' : 'flex items-center gap-3'}
    >
      {large ? null : (
        <span
          aria-hidden
          className="min-w-[44px] text-center font-title text-[32px] leading-[40px] text-accent"
        >
          {day}
        </span>
      )}
      <span aria-hidden className="flex min-w-0 flex-col">
        {large ? <span className="font-body text-base capitalize text-muted">{month}</span> : null}
        <span className={`font-title capitalize text-text ${large ? 'text-[40px]' : 'text-base'}`}>
          {weekday}
        </span>
        {large ? null : <span className="font-body text-sm capitalize text-muted">{month}</span>}
      </span>
      {large ? (
        <span aria-hidden className="font-title text-[88px] leading-[92px] text-accent">
          {day}
        </span>
      ) : null}
    </Heading>
  );
}
