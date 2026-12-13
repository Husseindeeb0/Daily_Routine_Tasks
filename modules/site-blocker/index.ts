import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

interface SiteBlockerNative {
  prepare(): Promise<boolean>;
  hasPermission(): boolean;
  start(): Promise<void>;
  stop(): Promise<void>;
  isRunning(): boolean;
  setConfig(json: string): void;
  takeStats(): string;
  openVpnSettings(): void;
}

/** null outside an Android build (web, Expo Go), where blocking isn't available. */
const native = Platform.OS === 'android' ? requireOptionalNativeModule<SiteBlockerNative>('SiteBlocker') : null;

export const SiteBlocker = {
  isSupported: (): boolean => native != null,
  prepare: (): Promise<boolean> => native?.prepare() ?? Promise.resolve(false),
  hasPermission: (): boolean => native?.hasPermission() ?? false,
  start: (): Promise<void> => native?.start() ?? Promise.resolve(),
  stop: (): Promise<void> => native?.stop() ?? Promise.resolve(),
  isRunning: (): boolean => native?.isRunning() ?? false,
  setConfig: (json: string): void => native?.setConfig(json),
  takeStats: (): Record<string, number> => {
    if (!native) return {};
    try {
      const parsed = JSON.parse(native.takeStats()) as Record<string, number>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  },
  openVpnSettings: (): void => native?.openVpnSettings(),
};
