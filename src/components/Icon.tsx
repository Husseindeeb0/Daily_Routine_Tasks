import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { Text, View } from 'react-native';

import { useTheme } from '../constants/theme';
import { resolveIcon } from '../domain/icons';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const t = useTheme();
  return <MaterialCommunityIcons name={name} size={size} color={color ?? t.textSecondary} />;
}

/** A task's icon: white on its color. `muted` softens it for finished and ended tasks. */
export function TaskIcon({ icon, color, size = 44, muted }: { icon: string; color: string; size?: number; muted?: boolean }) {
  const r = resolveIcon(icon);
  const known = r.kind === 'glyph' && r.name in MaterialCommunityIcons.glyphMap;
  const soft = muted || r.kind === 'emoji';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: soft ? `${color}26` : color,
      }}>
      {r.kind === 'emoji' ? (
        <Text style={{ fontSize: size * 0.48 }}>{r.text}</Text>
      ) : (
        <MaterialCommunityIcons
          name={(known ? r.name : 'check-bold') as IconName}
          size={Math.round(size * 0.56)}
          color={soft ? color : '#FFFFFF'}
        />
      )}
    </View>
  );
}
