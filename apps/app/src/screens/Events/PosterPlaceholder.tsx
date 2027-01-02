import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from "react-native-svg";
import { colors } from "../../theme";

export default function PosterPlaceholder() {
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid meet"
      accessible={false}
    >
      <Defs>
        <LinearGradient id="note" x1="0%" y1="0%" x2="65%" y2="100%">
          <Stop offset="0" stopColor="#e3c8ff" />
          <Stop offset="1" stopColor="#bc8bef" />
        </LinearGradient>
      </Defs>
      <Circle cx="50" cy="50" r="46" fill={colors.surface3} />
      <Circle
        cx="50"
        cy="50"
        r="40"
        stroke="#ffffff"
        strokeOpacity={0.06}
        fill="none"
      />
      <Path
        transform="translate(7.5 7.5) scale(0.85)"
        fill="url(#note)"
        d="M37 63V35Q37 31 41 30L71 23Q76 22 76 27V60C76 71 56 74 56 64C56 59 62 56 70 55V39L43 45V68C43 79 23 82 23 72C23 67 29 64 37 63Z"
      />
    </Svg>
  );
}
