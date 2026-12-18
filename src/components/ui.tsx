import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  type TextProps,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { WEEKDAY_LETTER } from '../domain/date';
import { hasDay, toggleDay } from '../domain/schedule';
import { Radius, Space, type Theme, useTheme } from '../constants/theme';

type Tone = 'primary' | 'secondary' | 'muted' | 'accent' | 'danger' | 'success';

export function T({
  tone = 'primary',
  size = 15,
  weight = '400',
  style,
  ...rest
}: TextProps & { tone?: Tone; size?: number; weight?: '400' | '500' | '600' | '700' | '800' }) {
  const t = useTheme();
  const color = {
    primary: t.text,
    secondary: t.textSecondary,
    muted: t.textMuted,
    accent: t.accent,
    danger: t.danger,
    success: t.success,
  }[tone];
  return <Text {...rest} style={[{ color, fontSize: size, fontWeight: weight }, style]} />;
}

/** Lets a drag in a list stop the screen from scrolling while a row is held. */
const ScrollLockContext = createContext<(locked: boolean) => void>(() => {});
export const useScrollLock = () => useContext(ScrollLockContext);

/**
 * A screen's frame. It keeps content clear of the status bar at the top and of the phone's
 * navigation bar (back / home buttons or gesture bar) at the bottom.
 */
export function Screen({ children, scroll = true, padded = true }: { children: ReactNode; scroll?: boolean; padded?: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [locked, setLocked] = useState(false);
  const bottom = insets.bottom + (padded ? Space.xxl * 2 : 0);
  const pad = padded ? { padding: Space.lg, paddingBottom: bottom } : { paddingBottom: bottom };
  const lock = useMemo(() => (on: boolean) => setLocked(on), []);
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: t.background }}>
      <ScrollLockContext.Provider value={lock}>
        {scroll ? (
          <ScrollView contentContainerStyle={pad} keyboardShouldPersistTaps="handled" scrollEnabled={!locked}>
            {children}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, pad]}>{children}</View>
        )}
      </ScrollLockContext.Provider>
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle | ViewStyle[] }) {
  const t = useTheme();
  return (
    <View style={[{ backgroundColor: t.card, borderRadius: Radius.lg, padding: Space.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border }, style]}>
      {children}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <T tone="secondary" size={13} weight="600" style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
        {children}
      </T>
      {right}
    </View>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  small,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  small?: boolean;
  style?: ViewStyle;
}) {
  const t = useTheme();
  const bg = { primary: t.accent, secondary: t.cardAlt, danger: t.dangerSoft, ghost: 'transparent' }[kind];
  const fg = { primary: '#FFFFFF', secondary: t.text, danger: t.danger, ghost: t.accent }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: Radius.md,
          paddingVertical: small ? 8 : 13,
          paddingHorizontal: small ? 12 : 18,
          alignItems: 'center',
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}>
      <Text style={{ color: fg, fontWeight: '600', fontSize: small ? 14 : 16 }}>{title}</Text>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, color }: { label: string; selected?: boolean; onPress?: () => void; color?: string }) {
  const t = useTheme();
  const c = color ?? t.accent;
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: Radius.pill,
        backgroundColor: selected ? c : t.cardAlt,
        marginRight: Space.sm,
        marginBottom: Space.sm,
      }}>
      <Text style={{ color: selected ? '#FFFFFF' : t.text, fontWeight: '500', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label?: string }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: Space.lg }}>
      {label ? (
        <T tone="secondary" size={13} weight="600" style={{ marginBottom: 6 }}>
          {label}
        </T>
      ) : null}
      <TextInput
        placeholderTextColor={t.textMuted}
        {...props}
        style={[
          {
            backgroundColor: t.cardAlt,
            color: t.text,
            borderRadius: Radius.md,
            paddingHorizontal: 14,
            paddingVertical: 12,
            fontSize: 16,
          },
          props.style,
        ]}
      />
    </View>
  );
}

export function ToggleRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, paddingRight: Space.md }}>
        <T>{label}</T>
        {hint ? (
          <T tone="muted" size={13} style={{ marginTop: 2 }}>
            {hint}
          </T>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.accent, false: t.border }} thumbColor="#FFFFFF" />
    </View>
  );
}

export function NavRow({ label, value, onPress, danger }: { label: string; value?: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}>
      <T tone={danger ? 'danger' : 'primary'} style={{ flex: 1 }}>
        {label}
      </T>
      {value ? <T tone="muted">{value}</T> : null}
      <T tone="muted" style={{ marginLeft: 6 }}>
        ›
      </T>
    </Pressable>
  );
}

export function Divider() {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border, marginVertical: 2 }} />;
}

export function Segmented<V extends string>({ options, value, onChange }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.cardAlt, borderRadius: Radius.md, padding: 3, marginBottom: Space.lg }}>
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={{ flex: 1, paddingVertical: 9, borderRadius: Radius.sm, backgroundColor: sel ? t.card : 'transparent', alignItems: 'center' }}>
            <Text style={{ color: sel ? t.text : t.textSecondary, fontWeight: sel ? '700' : '500', fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function DayPicker({ mask, onChange }: { mask: number; onChange: (m: number) => void }) {
  const t = useTheme();
  // Show Monday first.
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Space.lg }}>
      {order.map((d) => {
        const on = hasDay(mask, d);
        return (
          <Pressable
            key={d}
            accessibilityLabel={`Toggle ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]}`}
            onPress={() => onChange(toggleDay(mask, d))}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? t.accent : t.cardAlt,
            }}>
            <Text style={{ color: on ? '#FFFFFF' : t.textSecondary, fontWeight: '700' }}>{WEEKDAY_LETTER[d]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ProgressBar({ value, color, height = 10 }: { value: number; color?: string; height?: number }) {
  const t = useTheme();
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: t.cardAlt, overflow: 'hidden' }}>
      <View style={{ width: `${pct * 100}%`, height, borderRadius: height, backgroundColor: color ?? t.accent }} />
    </View>
  );
}

export function EmptyState({ emoji, title, body, action }: { emoji: string; title: string; body?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: Space.xxl, paddingHorizontal: Space.lg }}>
      <Text style={{ fontSize: 44, marginBottom: Space.md }}>{emoji}</Text>
      <T size={18} weight="700" style={{ textAlign: 'center' }}>
        {title}
      </T>
      {body ? (
        <T tone="secondary" style={{ textAlign: 'center', marginTop: 6, lineHeight: 21 }}>
          {body}
        </T>
      ) : null}
      {action ? <View style={{ marginTop: Space.lg, alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
}

export interface SheetAction {
  label: string;
  onPress: () => void;
  danger?: boolean;
}

/** A bottom sheet of actions (Android's Alert only allows three buttons). */
export function ActionSheet({ visible, title, actions, onClose }: { visible: boolean; title?: string; actions: SheetAction[]; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: t.card, paddingBottom: Space.xxl + insets.bottom }]} onPress={() => {}}>
          {title ? (
            <T tone="secondary" weight="600" style={{ textAlign: 'center', marginBottom: Space.sm }} numberOfLines={2}>
              {title}
            </T>
          ) : null}
          {actions.map((a) => (
            <Pressable
              key={a.label}
              onPress={() => {
                onClose();
                a.onPress();
              }}
              style={({ pressed }) => [styles.sheetItem, { backgroundColor: pressed ? t.cardAlt : 'transparent' }]}>
              <T tone={a.danger ? 'danger' : 'primary'} size={16} weight="500" style={{ textAlign: 'center' }}>
                {a.label}
              </T>
            </Pressable>
          ))}
          <Pressable onPress={onClose} style={[styles.sheetItem, { marginTop: Space.sm, backgroundColor: t.cardAlt }]}>
            <T size={16} weight="600" style={{ textAlign: 'center' }}>
              Cancel
            </T>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function Stat({ label, value, sub, theme }: { label: string; value: string; sub?: string; theme?: Theme }) {
  return (
    <View style={{ flex: 1 }}>
      <T size={24} weight="800" style={theme ? { color: theme.text } : undefined}>
        {value}
      </T>
      <T tone="secondary" size={12} weight="600" style={{ marginTop: 2 }}>
        {label}
      </T>
      {sub ? (
        <T tone="muted" size={12}>
          {sub}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Space.xl,
    marginBottom: Space.sm,
    paddingHorizontal: 2,
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Space.lg, paddingBottom: Space.xxl },
  sheetItem: { paddingVertical: 15, borderRadius: Radius.md },
});
