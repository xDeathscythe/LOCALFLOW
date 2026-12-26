import Svg, { Circle, Path } from 'react-native-svg';
import { useColors } from '@/ui/theme';

/** A circle that fills as a status moves along its options; the last one gets a check. */
export function StatusDot({ progress, size = 20 }: { progress: number; size?: number }) {
  const colors = useColors(), angle = progress * Math.PI * 2, r = 5.4;
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      {progress >= 1
        ? <><Circle cx={10} cy={10} r={9} fill={colors.moss} /><Path d="M6 10.3l2.7 2.7L14 7.6" stroke={colors.ground} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></>
        : <><Circle cx={10} cy={10} r={8.1} stroke={progress > 0 ? colors.moss : colors.faint} strokeWidth={1.8} />
            {progress > 0 && <Path fill={colors.moss} d={`M10 10V${10 - r}A${r} ${r} 0 ${progress > .5 ? 1 : 0} 1 ${10 + r * Math.sin(angle)} ${10 - r * Math.cos(angle)}Z`} />}</>}
    </Svg>
  );
}
