// Completions for the theme CSS: the variable names (with their current
// value as the detail), `var(--…)` references and the palette's colours in
// value position. Registered on the CSS language, so the stock CSS
// completions (properties, colour keywords) keep working alongside.

import type {
  Completion,
  CompletionContext,
  CompletionResult,
} from "@codemirror/autocomplete";
import { cssLanguage } from "@codemirror/lang-css";
import { TOKEN_GROUPS, TOKENS, type TokenValues } from "../../../../themes";

const GROUP_OF = new Map<string, string>(
  TOKEN_GROUPS.flatMap((group) =>
    group.tokens.map((token) => [token, group.label] as const),
  ),
);

export function tokenCompletions(current: () => Partial<TokenValues>) {
  const source = (context: CompletionContext): CompletionResult | null => {
    const line = context.state.doc.lineAt(context.pos);
    const before = line.text.slice(0, context.pos - line.from);

    // Inside a value: after the colon of a declaration.
    const colon = before.indexOf(":");
    if (colon >= 0 && /^\s*--[\w-]+\s*$/.test(before.slice(0, colon))) {
      const word = context.matchBefore(/[\w#(),.%\s-]*$/);
      const typed = word?.text.trim() ?? "";
      if (!context.explicit && typed.length === 0) return null;
      const values = current();
      const seen = new Set<string>();
      const options: Completion[] = [];
      for (const token of TOKENS) {
        options.push({
          label: `var(${token})`,
          type: "variable",
          detail: values[token],
          boost: -1,
        });
        const value = values[token];
        if (value && !value.includes("var(") && !seen.has(value)) {
          seen.add(value);
          options.push({
            label: value,
            type: "constant",
            detail: token.replace("--color-", ""),
          });
        }
      }
      options.push({
        label: "color-mix(in srgb, …)",
        type: "function",
        apply: "color-mix(in srgb, var(--color-primary) 20%, transparent)",
        detail: "blend two colours",
      });
      return {
        from: word
          ? word.from + (word.text.length - word.text.trimStart().length)
          : context.pos,
        options,
        validFor: /^[\w#(),.%\s-]*$/,
      };
    }

    // A variable name, anywhere a `--` is being typed.
    const name = context.matchBefore(/--[\w-]*/);
    if (!name && !context.explicit) return null;
    if (name && name.from === name.to && !context.explicit) return null;
    const values = current();
    return {
      from: name ? name.from : context.pos,
      options: TOKENS.map((token) => ({
        label: token,
        type: "property",
        detail: GROUP_OF.get(token),
        info: values[token],
        apply: `${token}: `,
      })),
      validFor: /^--[\w-]*$/,
    };
  };
  return cssLanguage.data.of({ autocomplete: source });
}
