import { memo } from "react";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from "react-native-svg";

// Keep the artwork inside the existing cover frame, from queue tiles to the player.
export default memo(function AlbumArtPlaceholder() {
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid meet"
      pointerEvents="none"
      accessible={false}
    >
      <Defs>
        <LinearGradient id="vinyl" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0" stopColor="#574072" />
          <Stop offset="0.3" stopColor="#271939" />
          <Stop offset="0.55" stopColor="#161026" />
          <Stop offset="0.78" stopColor="#392552" />
          <Stop offset="1" stopColor="#1b112f" />
        </LinearGradient>
        <LinearGradient id="label" x1="0%" y1="0%" x2="70%" y2="100%">
          <Stop offset="0" stopColor="#ff8acc" />
          <Stop offset="1" stopColor="#a276f5" />
        </LinearGradient>
      </Defs>
      <Circle
        cx="50"
        cy="50"
        r="42"
        fill="url(#vinyl)"
        stroke="#8465a4"
        strokeWidth="1.5"
      />
      <Path
        d="M11 35A42 42 0 0 1 31 13L50 50ZM89 65A42 42 0 0 1 69 87L50 50Z"
        fill="#dcc4ff"
        fillOpacity={0.14}
      />
      {[23, 28, 33, 38].map((r) => (
        <Circle
          key={r}
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="#c9affe"
          strokeOpacity={0.2}
        />
      ))}
      <Circle cx="50" cy="50" r="17" fill="url(#label)" />
      <Circle cx="50" cy="50" r="4" fill="#221538" />
    </Svg>
  );
});
