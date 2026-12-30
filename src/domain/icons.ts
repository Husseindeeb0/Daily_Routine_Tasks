/**
 * Task icons. New tasks store a drawn icon as "mci:<name>" (a MaterialCommunityIcons name).
 * Older versions stored an emoji. The emoji those versions offered are shown as the matching
 * drawn icon, without touching the saved data, and any other emoji still shows as itself.
 */
const PREFIX = 'mci:';

export const icon = (name: string): string => `${PREFIX}${name}`;

export const DEFAULT_ICON = icon('check-bold');

/** What the icon picker offers. */
export const TASK_ICONS: string[] = [
  'check-bold', 'bullseye-arrow', 'flag-checkered', 'rocket-launch', 'briefcase-variant', 'laptop', 'code-braces', 'database',
  'school', 'bookshelf', 'book-open-page-variant', 'pencil', 'notebook', 'brain', 'lightbulb-on', 'translate',
  'water', 'run', 'dumbbell', 'meditation', 'walk', 'bike', 'swim', 'heart-pulse',
  'silverware-fork-knife', 'food-apple', 'chef-hat', 'coffee', 'pill', 'tooth', 'sleep', 'bed',
  'broom', 'washing-machine', 'home-variant', 'wrench', 'flower', 'paw', 'cart', 'gift-outline',
  'mosque', 'hands-pray', 'white-balance-sunny', 'weather-night', 'phone', 'email', 'account-group', 'account-voice',
  'cash-multiple', 'car', 'airplane', 'gamepad-variant', 'music', 'guitar-acoustic', 'palette', 'camera',
].map(icon);

const FROM_EMOJI: Record<string, string> = {
  '✅': 'check-bold', '💧': 'water', '🏃': 'run', '🏋': 'dumbbell', '🧘': 'meditation', '🚶': 'walk',
  '🚴': 'bike', '🏊': 'swim', '🥗': 'silverware-fork-knife', '🍎': 'food-apple', '💊': 'pill', '😴': 'sleep',
  '📚': 'bookshelf', '📖': 'book-open-page-variant', '✍': 'pencil', '📝': 'notebook', '💻': 'laptop', '🧠': 'brain',
  '🎯': 'bullseye-arrow', '🗣': 'account-voice', '🎸': 'guitar-acoustic', '🎨': 'palette', '📷': 'camera', '🧹': 'broom',
  '🧺': 'washing-machine', '🍳': 'chef-hat', '🛏': 'bed', '🪴': 'flower', '🐶': 'paw', '🙏': 'hands-pray',
  '🕌': 'mosque', '☀': 'white-balance-sunny', '🌙': 'weather-night', '📞': 'phone', '💰': 'cash-multiple', '🦷': 'tooth',
};

export type ResolvedIcon = { kind: 'glyph'; name: string } | { kind: 'emoji'; text: string };

export function resolveIcon(value: string): ResolvedIcon {
  if (value.startsWith(PREFIX)) return { kind: 'glyph', name: value.slice(PREFIX.length) };
  // Some emoji carry an invisible "show in color" mark (U+FE0F); ignore it when matching.
  const plain = value.replace(/\uFE0F/g, '').trim();
  const name = Object.hasOwn(FROM_EMOJI, plain) ? FROM_EMOJI[plain] : undefined;
  if (name) return { kind: 'glyph', name };
  return plain ? { kind: 'emoji', text: value } : { kind: 'glyph', name: 'check-bold' };
}

/** Do two saved values show the same icon? */
export function sameIcon(a: string, b: string): boolean {
  const x = resolveIcon(a);
  const y = resolveIcon(b);
  return x.kind === 'glyph' ? y.kind === 'glyph' && x.name === y.name : y.kind === 'emoji' && x.text === y.text;
}

/** For plain text such as a notification title: a typed emoji goes in front, a drawn icon can't. */
export function withEmoji(iconValue: string, title: string): string {
  const r = resolveIcon(iconValue);
  return r.kind === 'emoji' ? `${r.text} ${title}` : title;
}
