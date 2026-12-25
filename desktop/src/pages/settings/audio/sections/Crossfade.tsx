import styled from "@emotion/styled";
import Knob from "../../../../components/Knob/Knob";
import {
  CROSSFADE_INT_TO_MODE,
  useAudioSettings,
} from "../../../../hooks/useAudioSettings";
import {
  Card,
  CardHeader,
  CardHint,
  CardTitle,
  Label,
  LabelHint,
  Row,
  Section,
  Select,
  Split,
} from "../styles";

// Fade-in on top, fade-out below; delay left, duration right.
const FadeGrid = styled.div`
  display: grid;
  grid-template-columns: auto auto;
  gap: 4px 20px;
  justify-content: center;
`;

function fmtSec(ms: number) {
  return `${(ms / 1000).toFixed(1)} s`;
}

export function Crossfade() {
  const { data, actions } = useAudioSettings();
  const mode = data
    ? (CROSSFADE_INT_TO_MODE[data.crossfade] ?? "disabled")
    : "disabled";
  // Rockbox stores durations in seconds; lexicon and our UI use ms.
  const inDelay = (data?.crossfadeFadeInDelay ?? 0) * 1000;
  const inDur = (data?.crossfadeFadeInDuration ?? 0) * 1000;
  const outDelay = (data?.crossfadeFadeOutDelay ?? 0) * 1000;
  const outDur = (data?.crossfadeFadeOutDuration ?? 0) * 1000;
  const mix = data?.crossfadeFadeOutMixmode === 1 ? "mix" : "crossfade";
  const disabled = mode === "disabled";

  return (
    <Section>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Crossfade</CardTitle>
            <CardHint>
              Smooth transitions between tracks. Set when crossfading triggers,
              then tune in/out fade timing with the knobs.
            </CardHint>
          </div>
        </CardHeader>

        <Split>
          <div>
            <Row>
              <Label>
                When
                <LabelHint>
                  Apply on every track, only when shuffling, etc.
                </LabelHint>
              </Label>
              <Select
                value={mode}
                onChange={(e) =>
                  actions.setCrossfade({
                    mode: e.target.value as
                      | "disabled"
                      | "enabled"
                      | "shuffle"
                      | "albumChange"
                      | "trackChange",
                  })
                }
              >
                <option value="disabled">Off</option>
                <option value="enabled">Always</option>
                <option value="shuffle">When shuffling</option>
                <option value="albumChange">Between albums</option>
                <option value="trackChange">Between tracks</option>
              </Select>
            </Row>

            <Row>
              <Label>
                Mix mode
                <LabelHint>How fade-in and fade-out overlap</LabelHint>
              </Label>
              <Select
                value={mix}
                disabled={disabled}
                onChange={(e) =>
                  actions.setCrossfade({
                    fadeOutMixMode: e.target.value as "crossfade" | "mix",
                  })
                }
              >
                <option value="crossfade">Crossfade</option>
                <option value="mix">Mix</option>
              </Select>
            </Row>
          </div>

          <FadeGrid>
            <Knob
              label="In delay"
              title="Wait before fading in the next track"
              value={inDelay}
              min={0}
              max={7000}
              step={1000}
              size={48}
              format={fmtSec}
              disabled={disabled}
              onChange={(v) => actions.setCrossfade({ fadeInDelay: v })}
            />
            <Knob
              label="In duration"
              title="How long the incoming track fades up"
              value={inDur}
              min={0}
              max={15000}
              step={1000}
              size={48}
              format={fmtSec}
              disabled={disabled}
              onChange={(v) => actions.setCrossfade({ fadeInDuration: v })}
            />
            <Knob
              label="Out delay"
              title="Wait before fading out the current track"
              value={outDelay}
              min={0}
              max={7000}
              step={1000}
              size={48}
              format={fmtSec}
              disabled={disabled}
              onChange={(v) => actions.setCrossfade({ fadeOutDelay: v })}
            />
            <Knob
              label="Out duration"
              title="How long the outgoing track fades out"
              value={outDur}
              min={0}
              max={15000}
              step={1000}
              size={48}
              format={fmtSec}
              disabled={disabled}
              onChange={(v) => actions.setCrossfade({ fadeOutDuration: v })}
            />
          </FadeGrid>
        </Split>
      </Card>
    </Section>
  );
}

export default Crossfade;
