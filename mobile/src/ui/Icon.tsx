import Svg, { Path } from 'react-native-svg';
import { paths } from './icon-paths';
import { type Colors, useColors } from './theme';

export type IconName = keyof typeof paths;
export function Icon({ name, size = 19, tone = 'ink', color, width = 1.6, filled }: { name: IconName; size?: number; tone?: keyof Colors; color?: string; width?: number; filled?: boolean }) {
  const colors = useColors(), stroke = color ?? colors[tone];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? stroke : 'none'} stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={paths[name]} />
    </Svg>
  );
}
