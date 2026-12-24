import styled from "@emotion/styled";
import { EditorView } from "@codemirror/view";
import { css } from "@codemirror/lang-css";
import {
  IconArrowLeft,
  IconDownload,
  IconTrash,
  IconUpload,
} from "@tabler/icons-react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import CodeMirror from "@uiw/react-codemirror";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  deleteCustomThemeAtom,
  saveCustomThemeAtom,
  themeAtom,
} from "../../../../atoms/theme";
import Main from "../../../../layouts/Main";
import {
  applyTheme,
  findTheme,
  isCustomId,
  newCustomId,
  parseThemeCss,
  readHeader,
  inferBase,
  resolveTheme,
  themeToCss,
  TOKENS,
  type Theme,
  type ThemeBase,
} from "../../../../themes";
import { BackBtn, Header, PageWrap, Subtitle, Title } from "../../audio/styles";
import { tokenCompletions } from "./completion";
import { profileAtom } from "../../../../atoms/profile";
import { useScrobblesQuery } from "../../../../hooks/useFeed";
import { Preview, type PreviewTrack } from "./Preview";

const Layout = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
  @media (max-width: 1100px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const Pane = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
`;

const Sticky = styled(Pane)`
  @media (min-width: 1101px) {
    position: sticky;
    top: 100px;
  }
`;

const Fields = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
`;

const Field = styled.label`
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: RockfordSansMedium;
  font-size: 0.72rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-text-muted);
  input {
    height: 40px;
    padding: 0 12px;
    border: none;
    border-radius: 10px;
    background: var(--color-input-background);
    color: var(--color-text);
    font-family: RockfordSansRegular;
    font-size: 0.95rem;
    letter-spacing: 0;
    text-transform: none;
    outline: none;
    &:focus {
      box-shadow: 0 0 0 2px var(--color-primary);
    }
  }
`;

const EditorShell = styled.div`
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  .cm-editor {
    font-size: 13px;
  }
  .cm-editor.cm-focused {
    outline: none;
  }
`;

const Problems = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: var(--font-mono);
  font-size: 0.75rem;
`;

const ProblemLine = styled.li<{ $severity: "error" | "warning" }>`
  color: ${({ $severity }) =>
    $severity === "error" ? "var(--color-danger)" : "var(--color-warning)"};
`;

const Status = styled.p`
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--color-text-muted);
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
`;

const Action = styled.button<{ $kind?: "primary" | "danger" }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 14px;
  border: none;
  border-radius: 10px;
  cursor: pointer;
  font-family: RockfordSansMedium;
  font-size: 0.85rem;
  background: ${({ $kind }) =>
    $kind === "primary"
      ? "var(--color-primary)"
      : $kind === "danger"
        ? "color-mix(in srgb, var(--color-danger) 14%, transparent)"
        : "var(--color-default-button)"};
  color: ${({ $kind }) =>
    $kind === "primary"
      ? "var(--color-on-primary)"
      : $kind === "danger"
        ? "var(--color-danger)"
        : "var(--color-text)"};
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`;

const Live = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  font-family: RockfordSansRegular;
  font-size: 0.85rem;
  color: var(--color-text-muted);
  cursor: pointer;
`;

// The editor chrome follows the app theme; the syntax colours come from
// CodeMirror's own light/dark defaults.
const editorTheme = EditorView.theme({
  "&": {
    backgroundColor: "var(--color-input-background)",
    color: "var(--color-text)",
  },
  ".cm-content": {
    fontFamily: "var(--font-mono)",
    caretColor: "var(--color-primary)",
  },
  ".cm-gutters": {
    backgroundColor: "var(--color-input-background)",
    color: "var(--color-text-muted)",
    border: "none",
  },
  ".cm-activeLine, .cm-activeLineGutter": {
    backgroundColor: "color-mix(in srgb, var(--color-text) 5%, transparent)",
  },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor:
      "color-mix(in srgb, var(--color-primary) 25%, transparent)",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--color-background)",
    color: "var(--color-text)",
    border: "1px solid var(--color-border)",
  },
  ".cm-tooltip-autocomplete ul li[aria-selected]": {
    backgroundColor: "var(--color-menu-hover)",
    color: "var(--color-text)",
  },
});

function download(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/css" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ThemeEditor() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { from?: string };
  const { themeId, darkMode } = useAtomValue(themeAtom);
  const save = useSetAtom(saveCustomThemeAtom);
  const remove = useSetAtom(deleteCustomThemeAtom);

  // The listener's own recent plays give the preview real album art.
  const profile = useAtomValue(profileAtom);
  const recent = useScrobblesQuery(profile?.did ?? "", false, 0, 12);
  const tracks = useMemo<PreviewTrack[] | undefined>(() => {
    if (!profile || !recent.data) return undefined;
    const seen = new Set<string>();
    return recent.data
      .filter((s) => {
        const key = `${s.title}|${s.artist}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 3)
      .map((s) => ({
        title: s.title,
        artist: s.artist,
        cover: s.cover || undefined,
        duration: s.duration,
        genre: s.genre,
        liked: s.liked,
      }));
  }, [profile, recent.data]);
  const initials = (profile?.displayName || profile?.handle || "ts")
    .slice(0, 2)
    .toLowerCase();

  // Editing an existing custom theme keeps its id; anything else is the
  // starting point for a new one.
  const source = useMemo(
    () => findTheme(search.from ?? themeId) ?? resolveTheme(themeId),
    [search.from, themeId],
  );
  const editing = isCustomId(source.id);
  const [id] = useState(() => (editing ? source.id : newCustomId()));
  const [name, setName] = useState(
    editing ? source.name : `${source.name} (custom)`,
  );
  const [text, setText] = useState(() => themeToCss(source));
  const [live, setLive] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // Started from the current theme (no `from`), the editor follows it as it
  // changes elsewhere (shortcuts, the menu switch), but never over unsaved
  // edits.
  useEffect(() => {
    if (editing || search.from || dirty) return;
    setName(`${source.name} (custom)`);
    setText(themeToCss(source));
  }, [editing, search.from, dirty, source]);

  const parsed = useMemo(() => parseThemeCss(text), [text]);
  // Dark or light follows from the background colour, so there is nothing to
  // pick: a theme is dark when its background is.
  const base: ThemeBase = useMemo(
    () =>
      inferBase(
        parsed.colors["--color-background"] ??
          source.colors["--color-background"],
        source.base,
      ),
    [parsed, source],
  );
  const draft: Theme = useMemo(
    () => ({
      id,
      name: name.trim() || "Untitled theme",
      base,
      colors: { ...source.colors, ...parsed.colors },
    }),
    [id, name, base, source, parsed],
  );
  const errors = parsed.problems.filter((p) => p.severity === "error");
  const setCount = TOKENS.filter((t) => parsed.colors[t] !== undefined).length;

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const extensions = useMemo(
    () => [
      css(),
      editorTheme,
      tokenCompletions(() => draftRef.current.colors),
      EditorView.lineWrapping,
    ],
    [],
  );

  // "Preview in app" paints the draft over the whole app while it is on, and
  // puts the real selection back the moment it is off or the page is left.
  useEffect(() => {
    if (!live) return;
    applyTheme(draft);
  }, [live, draft]);
  useEffect(() => {
    if (live) return;
    applyTheme(resolveTheme(themeId));
  }, [live, themeId]);
  useEffect(
    () => () => {
      if (!saved) applyTheme(resolveTheme(themeId));
    },
    [saved, themeId],
  );

  const onSave = () => {
    if (errors.length) return;
    setSaved(true);
    save(draft);
    navigate({ to: "/settings/appearance" });
  };

  const onDelete = () => {
    if (!editing) return;
    if (!window.confirm(`Delete “${source.name}”?`)) return;
    setSaved(true);
    remove(source.id);
    navigate({ to: "/settings/appearance" });
  };

  const onImport = async (file: File) => {
    const imported = await file.text();
    const header = readHeader(imported);
    if (header) setName(header.name);
    setText(imported);
    setDirty(true);
  };

  return (
    <Main>
      <PageWrap>
        <BackBtn onClick={() => navigate({ to: "/settings/appearance" })}>
          <IconArrowLeft size={16} /> Appearance
        </BackBtn>
        <Header>
          <Title>{editing ? "Edit theme" : "New theme"}</Title>
          <Subtitle>
            Every <code>--variable</code> of the theme, as CSS. Type{" "}
            <code>--</code> for the variable names, and anything after a colon
            for colours and <code>var()</code> references. The preview follows
            as you type.
          </Subtitle>
        </Header>

        <Layout>
          <Pane>
            <Fields>
              <Field>
                Name
                <input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="My theme"
                  maxLength={48}
                />
              </Field>
            </Fields>
            <EditorShell>
              <CodeMirror
                value={text}
                height="520px"
                theme={darkMode ? "dark" : "light"}
                extensions={extensions}
                onChange={(value) => {
                  setText(value);
                  setDirty(true);
                }}
                basicSetup={{
                  lineNumbers: true,
                  foldGutter: false,
                  highlightActiveLine: true,
                  autocompletion: true,
                }}
              />
            </EditorShell>
            <Status>
              {setCount}/{TOKENS.length} variables set
              {setCount < TOKENS.length
                ? `, the rest come from ${source.name}`
                : ""}
            </Status>
            {parsed.problems.length > 0 && (
              <Problems>
                {parsed.problems.slice(0, 12).map((p) => (
                  <ProblemLine
                    key={`${p.line}:${p.message}`}
                    $severity={p.severity}
                  >
                    line {p.line}: {p.message}
                  </ProblemLine>
                ))}
              </Problems>
            )}
          </Pane>

          <Sticky>
            <Preview
              theme={draft}
              tracks={tracks}
              avatar={profile?.avatar || undefined}
              initials={initials}
            />
            <Actions>
              <Action
                $kind="primary"
                onClick={onSave}
                disabled={errors.length > 0}
              >
                {editing ? "Save changes" : "Save theme"}
              </Action>
              <Action
                onClick={() => {
                  setText(themeToCss(source));
                  setDirty(false);
                }}
              >
                Reset
              </Action>
              <Action
                onClick={() =>
                  download(
                    `${draft.name.replace(/\s+/g, "-").toLowerCase()}.css`,
                    themeToCss(draft),
                  )
                }
              >
                <IconDownload size={16} /> Export
              </Action>
              <Action onClick={() => fileInput.current?.click()}>
                <IconUpload size={16} /> Import
              </Action>
              <input
                ref={fileInput}
                type="file"
                accept=".css,text/css"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void onImport(file);
                  e.target.value = "";
                }}
              />
              {editing && (
                <Action $kind="danger" onClick={onDelete}>
                  <IconTrash size={16} /> Delete
                </Action>
              )}
              <Live>
                <input
                  type="checkbox"
                  checked={live}
                  onChange={(e) => setLive(e.target.checked)}
                />
                Preview in app
              </Live>
            </Actions>
          </Sticky>
        </Layout>
      </PageWrap>
    </Main>
  );
}

export default ThemeEditor;
