import styled from "@emotion/styled";
import { IconArrowLeft } from "@tabler/icons-react";
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import {
  IconPencil,
  IconPlus,
  IconSearch,
  IconTrash,
} from "@tabler/icons-react";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo, useState } from "react";
import {
  customThemesAtom,
  deleteCustomThemeAtom,
  selectThemeAtom,
  themeAtom,
} from "../../../atoms/theme";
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

const HeaderRow = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
`;

const NewButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 40px;
  padding: 0 16px;
  border: none;
  border-radius: 10px;
  cursor: pointer;
  white-space: nowrap;
  font-family: RockfordSansMedium;
  font-size: 0.85rem;
  background: var(--color-primary);
  color: var(--color-on-primary);
`;

const CustomCard = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const CardActions = styled.div`
  display: flex;
  gap: 6px;
  button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 30px;
    padding: 0 10px;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    font-family: RockfordSansMedium;
    font-size: 0.75rem;
    background: var(--color-default-button);
    color: var(--color-text);
  }
  button.danger {
    color: var(--color-danger);
  }
`;

const BASES: { base: ThemeBase; label: string }[] = [
  { base: "dark", label: "Dark themes" },
  { base: "light", label: "Light themes" },
];

export function SettingsAppearance() {
  const { themeId } = useAtomValue(themeAtom);
  const select = useSetAtom(selectThemeAtom);
  const customThemes = useAtomValue(customThemesAtom);
  const removeCustom = useSetAtom(deleteCustomThemeAtom);
  const [query, setQuery] = useState("");
  const visible = useMemo(
    () => PRESETS.filter((theme) => matches(theme, query)),
    [query],
  );
  const visibleCustom = useMemo(
    () => customThemes.filter((theme) => matches(theme, query)),
    [customThemes, query],
  );
  const total = PRESETS.length + customThemes.length;
  const shown = visible.length + visibleCustom.length;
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

        <HeaderRow>
          <Header>
            <Title>Appearance</Title>
            <Subtitle>
              Pick a theme, or write your own as CSS. The dark mode switch in
              the menu flips between the last dark and light themes you chose.
            </Subtitle>
          </Header>
          <NewButton
            type="button"
            onClick={() =>
              navigate({
                to: "/settings/appearance/editor",
                search: { from: themeId },
              })
            }
          >
            <IconPlus size={16} /> New theme
          </NewButton>
        </HeaderRow>

        <SearchBox>
          <IconSearch size={18} />
          <input
            type="search"
            placeholder={`Search ${total} themes…`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <Count>
            {shown}/{total}
          </Count>
        </SearchBox>

        {shown === 0 && <Empty>No theme matches “{query.trim()}”.</Empty>}

        {visibleCustom.length > 0 && (
          <Section>
            <SectionTitle>Your themes · {visibleCustom.length}</SectionTitle>
            <Grid role="radiogroup" aria-label="Your themes">
              {visibleCustom.map((theme) => (
                <CustomCard key={theme.id}>
                  <ThemeCard
                    theme={theme}
                    selected={theme.id === themeId}
                    onSelect={select}
                  />
                  <CardActions>
                    <button
                      type="button"
                      onClick={() =>
                        navigate({
                          to: "/settings/appearance/editor",
                          search: { from: theme.id },
                        })
                      }
                    >
                      <IconPencil size={14} /> Edit
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => {
                        if (window.confirm(`Delete “${theme.name}”?`)) {
                          removeCustom(theme.id);
                        }
                      }}
                    >
                      <IconTrash size={14} /> Delete
                    </button>
                  </CardActions>
                </CustomCard>
              ))}
            </Grid>
          </Section>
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
