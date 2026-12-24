import { useAtomValue } from "jotai";
import { useEffect } from "react";
import { themeAtom } from "../atoms/theme";
import { useThemeSync } from "../hooks/useThemeSync";
import { applyTheme, resolveTheme } from "../themes";

/// Paints the selected theme onto <html> and keeps it in step with the
/// account. Renders nothing; lives inside the router so hooks can use it.
export function ThemeBoot() {
	useThemeSync();
	const { themeId } = useAtomValue(themeAtom);
	useEffect(() => {
		applyTheme(resolveTheme(themeId));
	}, [themeId]);
	return null;
}
