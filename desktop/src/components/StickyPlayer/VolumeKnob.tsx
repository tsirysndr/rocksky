import Knob from "../Knob/Knob";

type Props = {
  /** 0..1 */
  value: number;
  muted?: boolean;
  onChange: (value: number) => void;
  size?: number;
  defaultValue?: number;
  readout?: "above" | "bubble";
  title?: string;
};

export default function VolumeKnob({
  value,
  muted = false,
  onChange,
  size = 36,
  defaultValue = 1,
  readout = "bubble",
  title = "Volume",
}: Props) {
  return (
    <Knob
      value={muted ? 0 : value}
      min={0}
      max={1}
      step={0.01}
      defaultValue={defaultValue}
      format={(v) => `${Math.round(v * 100)}%`}
      valueText={muted ? "muted" : undefined}
      inactive={muted}
      size={size}
      readout={readout}
      title={title}
      onChange={onChange}
    />
  );
}
