/**
 * A tiny change signal: after any write, call notifyDataChanged() and every screen
 * using useData() reloads. Keeps screens simple without a state library.
 */
import { useFocusEffect } from 'expo-router';
import { type DependencyList, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

let version = 0;
const listeners = new Set<() => void>();

export function notifyDataChanged(): void {
  version++;
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useDataVersion(): number {
  return useSyncExternalStore(subscribe, () => version, () => version);
}

/** Load data, reloading when it changes anywhere in the app or the screen comes into focus. */
export function useData<T>(load: () => Promise<T>, deps: DependencyList): {
  data: T | undefined;
  error: Error | null;
  reload: () => void;
} {
  const v = useDataVersion();
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useFocusEffect(
    useCallback(() => {
      setFocusTick((t) => t + 1);
    }, []),
  );

  useEffect(() => {
    let alive = true;
    loadRef
      .current()
      .then((d) => {
        if (alive) {
          setData(d);
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e : new Error(String(e)));
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, focusTick, ...deps]);

  const reload = useCallback(() => notifyDataChanged(), []);
  return { data, error, reload };
}
