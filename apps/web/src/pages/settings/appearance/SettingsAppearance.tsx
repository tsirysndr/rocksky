import styled from "@emotion/styled";
import { IconArrowLeft } from "@tabler/icons-react";
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { selectThemeAtom, themeAtom } from "../../../atoms/theme";
import Main from "../../../layouts/Main";
import { presetsByBase, type ThemeBase } from "../../../themes";
import { BackBtn, Header, PageWrap, Subtitle, Title } from "../audio/styles";
import { ThemeCard } from "./ThemeCard";

const Section = styled.section`
  margin-bottom: 32px;
`;

const SectionTitle = styled.h2`
  font-family: RockfordSansMedium;
  font-size: 0.8rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-text-muted);
  margin: 0 0 12px;
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 14px;
`;

const BASES: { base: ThemeBase; label: string }[] = [
  { base: "dark", label: "Dark themes" },
  { base: "light", label: "Light themes" },
];

export function SettingsAppearance() {
  const { themeId } = useAtomValue(themeAtom);
  const select = useSetAtom(selectThemeAtom);
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();

  return (
    <Main>
      <PageWrap>
        <BackBtn
          onClick={() =>
            canGoBack ? router.history.back() : navigate({ to: "/" })
          }
        >
          <IconArrowLeft size={16} /> Back
        </BackBtn>

        <Header>
          <Title>Appearance</Title>
          <Subtitle>
            Pick a theme. The dark mode switch in the menu flips between the
            last dark and light themes you chose.
          </Subtitle>
        </Header>

        {BASES.map(({ base, label }) => (
          <Section key={base}>
            <SectionTitle>{label}</SectionTitle>
            <Grid role="radiogroup" aria-label={label}>
              {presetsByBase(base).map((theme) => (
                <ThemeCard
                  key={theme.id}
                  theme={theme}
                  selected={theme.id === themeId}
                  onSelect={select}
                />
              ))}
            </Grid>
          </Section>
        ))}
      </PageWrap>
    </Main>
  );
}

export default SettingsAppearance;
