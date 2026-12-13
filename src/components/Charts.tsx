import { View } from 'react-native';

import { Space, useTheme } from '../constants/theme';
import { type DayKey, parseDayKey, WEEKDAY_LETTER, WEEKDAY_SHORT } from '../domain/date';
import { T } from './ui';

/** Simple vertical bars, one per day. */
export function DayBars({
  data,
  height = 120,
  max,
  color,
  formatValue,
}: {
  data: { day: DayKey; value: number }[];
  height?: number;
  max?: number;
  color?: string;
  formatValue?: (v: number) => string;
}) {
  const t = useTheme();
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: height + 40 }}>
      {data.map((d) => {
        const h = Math.max(3, (d.value / top) * height);
        return (
          <View key={d.day} style={{ flex: 1, alignItems: 'center' }}>
            <T tone="muted" size={11} style={{ marginBottom: 4 }}>
              {formatValue ? formatValue(d.value) : String(d.value)}
            </T>
            <View
              style={{
                width: '58%',
                height: h,
                borderRadius: 6,
                backgroundColor: d.value > 0 ? color ?? t.accent : t.cardAlt,
              }}
            />
            <T tone="secondary" size={12} weight="600" style={{ marginTop: 6 }}>
              {WEEKDAY_SHORT[parseDayKey(d.day).getDay()].slice(0, 2)}
            </T>
          </View>
        );
      })}
    </View>
  );
}

/** GitHub-style grid: columns are weeks (Monday first), cells are days, colour = share done. */
export function Heatmap({ data }: { data: { day: DayKey; ratio: number | null }[] }) {
  const t = useTheme();
  if (data.length === 0) return null;
  const mondayIndex = (d: DayKey) => (parseDayKey(d).getDay() + 6) % 7;
  const lead = mondayIndex(data[0].day);
  const cells: ({ day: DayKey; ratio: number | null } | null)[] = [...Array(lead).fill(null), ...data];
  const weeks: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const shade = (r: number | null) => {
    if (r === null) return t.cardAlt;
    if (r <= 0) return t.heat[0];
    if (r < 0.34) return t.heat[1];
    if (r < 0.67) return t.heat[2];
    if (r < 1) return t.heat[3];
    return t.heat[4];
  };
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ marginRight: 6 }}>
        {order.map((d) => (
          <T key={d} tone="muted" size={10} style={{ height: 16, lineHeight: 14 }}>
            {WEEKDAY_LETTER[d]}
          </T>
        ))}
      </View>
      <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between' }}>
        {weeks.map((w, i) => (
          <View key={i}>
            {Array.from({ length: 7 }, (_, k) => {
              const c = w[k];
              return (
                <View
                  key={k}
                  style={{
                    width: 13,
                    height: 13,
                    borderRadius: 3,
                    marginBottom: 3,
                    backgroundColor: c ? shade(c.ratio) : 'transparent',
                  }}
                />
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

export function Legend() {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: Space.sm }}>
      <T tone="muted" size={11} style={{ marginRight: 4 }}>
        Less
      </T>
      {t.heat.map((c) => (
        <View key={c} style={{ width: 11, height: 11, borderRadius: 2, backgroundColor: c, marginHorizontal: 1.5 }} />
      ))}
      <T tone="muted" size={11} style={{ marginLeft: 4 }}>
        More
      </T>
    </View>
  );
}
