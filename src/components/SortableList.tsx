/**
 * A list you reorder by dragging. Hold a row's handle (≡), move it up or down, and let go.
 *
 * Built on React Native's own PanResponder and Animated, so it needs no extra native code.
 * While a row is held the screen stops scrolling (see useScrollLock in ui.tsx).
 * The new order shows at once; onReorder then saves it.
 */
import * as Haptics from 'expo-haptics';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, type GestureResponderHandlers, PanResponder, type PanResponderInstance, Text, View } from 'react-native';

import { useTheme } from '../constants/theme';
import { dropIndex, moveItem } from '../domain/order';
import { useScrollLock } from './ui';

type Key = string | number;

export type DragHandleProps = GestureResponderHandlers;

interface DragState {
  key: Key;
  from: number;
  target: number;
  centers: number[];
  heights: number[];
}

export function SortableList<T>({
  items,
  keyOf,
  renderItem,
  onReorder,
}: {
  items: readonly T[];
  keyOf: (item: T) => Key;
  renderItem: (item: T, handle: DragHandleProps, dragging: boolean) => ReactNode;
  onReorder: (items: T[]) => void;
}) {
  const lockScroll = useScrollLock();
  const [order, setOrder] = useState<T[]>(() => items.slice());
  const [draggingKey, setDraggingKey] = useState<Key | null>(null);
  const [resetTick, setResetTick] = useState(0);

  const orderRef = useRef(order);
  orderRef.current = order;
  const layouts = useRef(new Map<Key, { y: number; height: number }>());
  const shifts = useRef(new Map<Key, Animated.Value>());
  const lift = useRef(new Animated.Value(0)).current;
  const drag = useRef<DragState | null>(null);
  const responders = useRef(new Map<Key, PanResponderInstance>());
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const keyOfRef = useRef(keyOf);
  keyOfRef.current = keyOf;

  // Take new items from the screen unless a row is being held right now.
  useEffect(() => {
    if (!drag.current) setOrder(items.slice());
  }, [items]);

  // After a drop the rows render in their new places; clear the offsets before that frame is drawn.
  useLayoutEffect(() => {
    for (const v of shifts.current.values()) v.setValue(0);
    lift.setValue(0);
  }, [resetTick, lift]);

  function shiftFor(key: Key): Animated.Value {
    let v = shifts.current.get(key);
    if (!v) {
      v = new Animated.Value(0);
      shifts.current.set(key, v);
    }
    return v;
  }

  function start(key: Key) {
    const keys = orderRef.current.map((it) => keyOfRef.current(it));
    const from = keys.indexOf(key);
    if (from < 0) return false;
    const heights = keys.map((k) => layouts.current.get(k)?.height ?? 0);
    const centers = keys.map((k) => {
      const l = layouts.current.get(k);
      return l ? l.y + l.height / 2 : 0;
    });
    drag.current = { key, from, target: from, centers, heights };
    setDraggingKey(key);
    lockScroll(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    return true;
  }

  function move(dy: number) {
    const d = drag.current;
    if (!d) return;
    const keys = orderRef.current.map((it) => keyOfRef.current(it));
    // Keep the row inside the list.
    const top = d.centers[0] - d.centers[d.from];
    const bottom = d.centers[d.centers.length - 1] - d.centers[d.from];
    const clamped = Math.max(top, Math.min(bottom, dy));
    shiftFor(d.key).setValue(clamped);
    const target = dropIndex(d.centers, d.from, d.centers[d.from] + clamped);
    if (target === d.target) return;
    d.target = target;
    Haptics.selectionAsync().catch(() => {});
    const h = d.heights[d.from];
    keys.forEach((k, i) => {
      if (i === d.from) return;
      let to = 0;
      if (d.from < target && i > d.from && i <= target) to = -h;
      if (d.from > target && i >= target && i < d.from) to = h;
      Animated.timing(shiftFor(k), { toValue: to, duration: 140, useNativeDriver: false }).start();
    });
  }

  function end() {
    const d = drag.current;
    drag.current = null;
    lockScroll(false);
    setDraggingKey(null);
    if (!d) return;
    const changed = d.target !== d.from;
    const next = changed ? moveItem(orderRef.current, d.from, d.target) : orderRef.current;
    setOrder(next);
    setResetTick((n) => n + 1);
    if (changed) onReorderRef.current(next.slice());
  }

  function responderFor(key: Key): PanResponderInstance {
    let r = responders.current.get(key);
    if (!r) {
      r = PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: () => {
          start(key);
          Animated.timing(lift, { toValue: 1, duration: 120, useNativeDriver: false }).start();
        },
        onPanResponderMove: (_e, g) => move(g.dy),
        onPanResponderRelease: end,
        onPanResponderTerminate: end,
      });
      responders.current.set(key, r);
    }
    return r;
  }

  return (
    <View>
      {order.map((item) => {
        const key = keyOf(item);
        const dragging = draggingKey === key;
        const scale = dragging ? lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) : 1;
        return (
          <Animated.View
            key={key}
            onLayout={(e) => layouts.current.set(key, { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height })}
            style={{
              transform: [{ translateY: shiftFor(key) }, { scale }],
              zIndex: dragging ? 10 : 0,
              elevation: dragging ? 8 : 0,
              opacity: dragging ? 0.96 : 1,
            }}>
            {renderItem(item, responderFor(key).panHandlers, dragging)}
          </Animated.View>
        );
      })}
    </View>
  );
}

/** The ≡ grip a row shows; hold it to drag the row. */
export function DragHandle({ handle, label }: { handle: DragHandleProps; label?: string }) {
  const t = useTheme();
  return (
    <View
      {...handle}
      accessibilityLabel={label ?? 'Hold and drag to reorder'}
      hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      style={{ paddingHorizontal: 6, paddingVertical: 8, justifyContent: 'center', alignItems: 'center' }}>
      <Text style={{ color: t.textMuted, fontSize: 20, lineHeight: 22, fontWeight: '700' }}>≡</Text>
    </View>
  );
}
