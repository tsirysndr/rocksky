import styled from "@emotion/styled";
import { IconArrowLeft } from "@tabler/icons-react";
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { IconSearch } from "@tabler/icons-react";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo, useState } from "react";
import { selectThemeAtom, themeAtom } from "../../../atoms/theme";
import Main from "../../../layouts/Main";
import { PRESETS, type Theme, type ThemeBase } from "../../../themes";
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

const SearchBox = styled.label`
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 28px;
  padding: 0 14px;
  height: 44px;
  border-radius: 12px;
  background: var(--color-input-background);
  color: var(--color-text-muted);
  &:focus-within {
    box-shadow: 0 0 0 2px var(--color-primary);
  }
  input {
    flex: 1;
    border: none;
    outline: none;
    background: transparent;
    color: var(--color-text);
    font-family: RockfordSansRegular;
    font-size: 0.95rem;
    &::placeholder {
      color: var(--color-placeholder);
    }
  }
`;

const Empty = styled.p`
  font-family: RockfordSansRegular;
  font-size: 0.9rem;
  color: var(--color-text-muted);
  margin: 0;
`;

const Count = styled.span`
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--color-text-muted);
`;

function matches(theme: Theme, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    theme.name.toLowerCase().includes(q) ||
    theme.id.includes(q) ||
    theme.base.startsWith(q)
  );
}

const BASES: { base: ThemeBase; label: string }[] = [
  { base: "dark", label: "Dark themes" },
  { base: "light", label: "Light themes" },
];

export function SettingsAppearance() {
  const { themeId } = useAtomValue(themeAtom);
  const select = useSetAtom(selectThemeAtom);
  const [query, setQuery] = useState("");
  const visible = useMemo(
    () => PRESETS.filter((theme) => matches(theme, query)),
    [query],
  );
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

        <SearchBox>
          <IconSearch size={18} />
          <input
            type="search"
            placeholder={`Search ${PRESETS.length} themes…`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <Count>
            {visible.length}/{PRESETS.length}
          </Count>
        </SearchBox>

        {visible.length === 0 && (
          <Empty>No theme matches “{query.trim()}”.</Empty>
        )}

        {BASES.map(({ base, label }) => {
          const themes = visible.filter((theme) => theme.base === base);
          if (themes.length === 0) return null;
          return (
            <Section key={base}>
              <SectionTitle>
                {label} · {themes.length}
              </SectionTitle>
              <Grid role="radiogroup" aria-label={label}>
                {themes.map((theme) => (
                  <ThemeCard
                    key={theme.id}
                    theme={theme}
                    selected={theme.id === themeId}
                    onSelect={select}
                  />
                ))}
              </Grid>
            </Section>
          );
        })}
      </PageWrap>
    </Main>
  );
}

export default SettingsAppearance;
