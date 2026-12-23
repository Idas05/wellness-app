import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { colors } from './Screen';
import { themed } from '../lib/theme';

type Point = { date: string; value: number };

const H = 180;
const PAD = { top: 16, right: 16, bottom: 26, left: 40 };

function shortDate(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

const dayNum = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return Date.UTC(y, m - 1, day) / 86_400_000;
};

const GOAL = '#34D399';
const TREND = '#FBBF24';

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

/** The goal is drawn only when it's close: a far-off goal would squash your weigh-ins into a flat line. */
export function goalFits(points: Point[], goal: number | null | undefined): boolean {
  if (!goal || !points.length) return false;
  const values = points.map((p) => p.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || Math.max(1, hi * 0.05);
  return goal > lo - span * 1.5 && goal < hi + span * 1.5;
}

/** One measurement over time. Tap a dot (or anywhere near it) to read its value. */
export function BodyChart({
  points,
  unit,
  label,
  trend,
  goal,
}: {
  points: Point[];
  unit: string;
  label: string;
  /** A fitted line to draw dashed over the points. */
  trend?: { from: Point; to: Point };
  /** A target value, drawn as a green line when it's near enough to fit on the chart. */
  goal?: number | null;
}) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const sel = picked !== null && picked < points.length ? picked : points.length - 1;

  if (points.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>No {label.toLowerCase()} logged yet. Add it above and your trend shows up here.</Text>
      </View>
    );
  }

  const values = points.map((p) => p.value);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const span = hi - lo || Math.max(1, hi * 0.05);
  const showGoal = goalFits(points, goal);
  if (showGoal) {
    lo = Math.min(lo, goal!);
    hi = Math.max(hi, goal!);
  }
  lo -= span * 0.15;
  hi += span * 0.15;
  const x0 = dayNum(points[0].date);
  const x1 = dayNum(points[points.length - 1].date);
  const plotW = Math.max(1, width - PAD.left - PAD.right);
  const plotH = H - PAD.top - PAD.bottom;
  const x = (d: string) => PAD.left + (x1 === x0 ? plotW / 2 : ((dayNum(d) - x0) / (x1 - x0)) * plotW);
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * plotH;
  const ticks = [lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15];
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const s = points[sel];

  // Tap anywhere on the plot: pick the nearest point by x.
  const onTap = (tapX: number) => {
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - tapX) < Math.abs(x(points[best].date) - tapX)) best = i;
    });
    setPicked(best);
  };

  return (
    <View>
      <View style={styles.readout}>
        <Text style={styles.readValue}>
          {fmt(s.value)} <Text style={styles.readUnit}>{unit}</Text>
        </Text>
        <Text style={styles.readDate}>{shortDate(s.date)}</Text>
      </View>
      <Pressable
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onPress={(e) => onTap(e.nativeEvent.locationX)}
        accessibilityLabel={`${label} chart. ${points.map((p) => `${shortDate(p.date)}: ${fmt(p.value)} ${unit}`).join('. ')}`}
        style={{ height: H }}
      >
        {width > 0 ? (
          <Svg width={width} height={H} pointerEvents="none">
            {ticks.map((t) => (
              <Line key={t} x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={colors.line} strokeWidth={1} />
            ))}
            {ticks.map((t) => (
              <SvgText key={`l${t}`} x={PAD.left - 8} y={y(t) + 4} fontSize={11} fontFamily="system-ui, -apple-system, sans-serif" fill={colors.muted} textAnchor="end">
                {fmt(t)}
              </SvgText>
            ))}
            <SvgText x={PAD.left} y={H - 6} fontSize={11} fontFamily="system-ui, -apple-system, sans-serif" fill={colors.muted} textAnchor="start">
              {shortDate(points[0].date)}
            </SvgText>
            {points.length > 1 ? (
              <SvgText x={width - PAD.right} y={H - 6} fontSize={11} fontFamily="system-ui, -apple-system, sans-serif" fill={colors.muted} textAnchor="end">
                {shortDate(points[points.length - 1].date)}
              </SvgText>
            ) : null}
            <Line x1={x(s.date)} x2={x(s.date)} y1={PAD.top} y2={H - PAD.bottom} stroke={colors.muted} strokeWidth={1} strokeDasharray="3 3" />
            {showGoal ? (
              <>
                <Line x1={PAD.left} x2={width - PAD.right} y1={y(goal!)} y2={y(goal!)} stroke={GOAL} strokeWidth={1.5} strokeDasharray="6 4" />
                <SvgText x={width - PAD.right} y={y(goal!) + (goal! >= (lo + hi) / 2 ? 14 : -6)} fontSize={11} fontWeight="700" fontFamily="system-ui, -apple-system, sans-serif" fill={GOAL} textAnchor="end">
                  Goal {fmt(goal!)}
                </SvgText>
              </>
            ) : null}
            {trend ? (
              <Line x1={x(trend.from.date)} x2={x(trend.to.date)} y1={y(trend.from.value)} y2={y(trend.to.value)} stroke={TREND} strokeWidth={2} strokeDasharray="5 4" strokeLinecap="round" />
            ) : null}
            <Path d={path} stroke={colors.accent} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {points.map((p, i) => (
              <Circle
                key={p.date}
                cx={x(p.date)}
                cy={y(p.value)}
                r={i === sel ? 6 : 4}
                fill={i === sel ? '#fff' : colors.accent}
                stroke={colors.card}
                strokeWidth={2}
              />
            ))}
          </Svg>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  empty: { paddingVertical: 28, alignItems: 'center' },
  emptyText: { fontSize: 14, color: colors.muted, textAlign: 'center', lineHeight: 20 },
  readout: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4 },
  readValue: { fontSize: 24, fontWeight: '800', color: colors.ink },
  readUnit: { fontSize: 14, fontWeight: '700', color: colors.muted },
  readDate: { fontSize: 13, color: colors.muted, fontWeight: '600' },
}));
