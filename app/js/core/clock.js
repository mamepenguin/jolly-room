// Wall-clock parts in the instance's time zone.

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export const WEEKDAY_JA = ['日', '月', '火', '水', '木', '金', '土'];

/** @returns {(date?: Date) => {year, month, day, weekday, hour, minute, second}} */
export function makeClock(timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    weekday: 'short', hour: 'numeric', minute: 'numeric', second: 'numeric',
  });
  return (date = new Date()) => {
    const p = Object.fromEntries(fmt.formatToParts(date).map(({ type, value }) => [type, value]));
    return {
      year: Number(p.year), month: Number(p.month), day: Number(p.day), weekday: WEEKDAYS[p.weekday],
      hour: Number(p.hour), minute: Number(p.minute), second: Number(p.second),
    };
  };
}

/**
 * Replace {time} with "H時M分" and {date} with "M月D日（W曜日）" in a speech line.
 * Returns the original text if it contains no placeholders.
 */
export function resolveTemplate(text, clockNow) {
  if (!text.includes('{')) return text;
  const { hour, minute, month, day, weekday } = clockNow();
  const time = minute === 0 ? `${hour}時ちょうど` : `${hour}時${minute}分`;
  const date = `${month}月${day}日（${WEEKDAY_JA[weekday]}曜日）`;
  return text.replaceAll('{time}', time).replaceAll('{date}', date);
}
