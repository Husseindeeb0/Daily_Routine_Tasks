/**
 * Wires the layers together for the app: SQLite -> repositories -> services, and provides
 * the services, settings and "today" to every screen.
 */
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { SiteBlocker } from '../../modules/site-blocker';
import type { Db } from '../db/types';
import { dayKeyFor, type DayKey, msUntilNextDay } from '../domain/date';
import { notifyDataChanged } from '../hooks/dataBus';
import { type AppSettings, DEFAULT_SETTINGS } from '../repositories/settingsRepository';
import { BackupService } from './backupService';
import { BlockerService } from './blockerService';
import { createRepositories } from './container';
import { configureNotificationHandler, ReminderService } from './reminderService';
import { StatsService } from './statsService';
import { TaskService } from './taskService';

function createServices(db: Db) {
  const repos = createRepositories(db);
  const reminders = new ReminderService(repos.tasks, repos.completions, repos.settings);
  return {
    repos,
    reminders,
    tasks: new TaskService(repos.tasks, repos.completions, repos.categories, reminders),
    stats: new StatsService(repos.tasks, repos.completions),
    blocker: new BlockerService(repos.sites, repos.settings, SiteBlocker),
    backup: new BackupService(repos.backup),
  };
}

export type Services = ReturnType<typeof createServices>;

interface AppContextValue {
  services: Services;
  settings: AppSettings;
  updateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
  reloadSettings: () => Promise<void>;
  /** Today's day key. Changes by itself when the day ends, which unchecks every task. */
  today: DayKey;
  ready: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppServicesProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const services = useMemo(() => createServices(db as unknown as Db), [db]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const reloadSettings = useCallback(async () => {
    setSettings(await services.repos.settings.getAll());
  }, [services]);

  const updateSetting = useCallback(
    async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      await services.repos.settings.set(key, value);
      setSettings((s) => ({ ...s, [key]: value }));
      notifyDataChanged();
    },
    [services],
  );

  // First load: defaults, reminders, blocker.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      configureNotificationHandler();
      await services.tasks.ensureDefaults();
      const s = await services.repos.settings.getAll();
      if (cancelled) return;
      setSettings(s);
      setReady(true);
      services.reminders.syncAll().catch(() => {});
      services.blocker
        .resume()
        .then(() => services.repos.settings.getAll())
        .then((fresh) => {
          if (!cancelled) setSettings(fresh);
        })
        .catch(() => {});
    })();
    return () => {
      cancelled = true;
    };
  }, [services]);

  const today = dayKeyFor(now, settings.dayStartHour);

  // Day rollover: wake up exactly when the day ends, and re-check whenever the app comes back.
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), msUntilNextDay(now, settings.dayStartHour) + 500);
    return () => clearTimeout(timer);
  }, [now, settings.dayStartHour]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setNow(Date.now());
      services.blocker.importStats().catch(() => {});
      services.blocker.sync().catch(() => {});
    });
    return () => sub.remove();
  }, [services]);

  // When the day changes, refresh every screen and the coming reminders.
  useEffect(() => {
    if (!ready) return;
    notifyDataChanged();
    services.reminders.syncAll().catch(() => {});
  }, [today, ready, services]);

  const value = useMemo(
    () => ({ services, settings, updateSetting, reloadSettings, today, ready }),
    [services, settings, updateSetting, reloadSettings, today, ready],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppServicesProvider');
  return ctx;
}
