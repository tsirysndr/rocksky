import Knob from "../../../../components/Knob/Knob";
import {
  CHANNELS_INT_TO_NAME,
  useAudioSettings,
} from "../../../../hooks/useAudioSettings";
import {
  Card,
  CardHeader,
  CardHint,
  CardTitle,
  KnobRow,
  Label,
  LabelHint,
  Row,
  Section,
  Select,
} from "../styles";

function fmtDb(v: number) {
  const sign = v > 0 ? "+" : "";
  return `${sign}${v} dB`;
}

function fmtBalance(v: number) {
  if (v === 0) return "Center";
  return v < 0 ? `L ${Math.abs(v)}%` : `R ${v}%`;
}

export function Tone() {
  const { data, actions } = useAudioSettings();
  const bass = data?.bass ?? 0;
  const treble = data?.treble ?? 0;
  const balance = data?.balance ?? 0;
  const channels = data
    ? (CHANNELS_INT_TO_NAME[data.channelConfig] ?? "stereo")
    : "stereo";

  return (
    <Section>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Tone & stereo</CardTitle>
            <CardHint>
              Coarse shelf adjustments and L/R balance. Cut and boost grow out
              of the centre; double-click a knob to reset it. Use the equalizer
              for finer control.
            </CardHint>
          </div>
        </CardHeader>

        <KnobRow>
          <Knob
            label="Bass"
            title="Bass, low-frequency shelf ±24 dB"
            value={bass}
            min={-24}
            max={24}
            step={1}
            origin={0}
            format={fmtDb}
            onChange={(v) => actions.setTone({ bass: v })}
          />
          <Knob
            label="Treble"
            title="Treble, high-frequency shelf ±24 dB"
            value={treble}
            min={-24}
            max={24}
            step={1}
            origin={0}
            format={fmtDb}
            onChange={(v) => actions.setTone({ treble: v })}
          />
          <Knob
            label="Balance"
            title="Balance between left and right channels"
            value={balance}
            min={-100}
            max={100}
            step={5}
            origin={0}
            format={fmtBalance}
            onChange={(v) => actions.setTone({ balance: v })}
          />
        </KnobRow>

        <Row>
          <Label>
            Channels
            <LabelHint>
              Stereo, mono, karaoke, or single-channel routing
            </LabelHint>
          </Label>
          <Select
            value={channels}
            onChange={(e) =>
              actions.setTone({
                channels: e.target.value as
                  | "stereo"
                  | "mono"
                  | "monoLeft"
                  | "monoRight"
                  | "karaoke"
                  | "wide",
              })
            }
          >
            <option value="stereo">Stereo</option>
            <option value="mono">Mono</option>
            <option value="monoLeft">Mono (Left only)</option>
            <option value="monoRight">Mono (Right only)</option>
            <option value="wide">Wide</option>
            <option value="karaoke">Karaoke</option>
          </Select>
        </Row>
      </Card>
    </Section>
  );
}

export default Tone;
