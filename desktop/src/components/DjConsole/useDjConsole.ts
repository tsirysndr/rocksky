import { useAtom, useAtomValue } from "jotai";
import { djConsoleEnabled } from "../../../../apps/shared/browser/featureFlags";
import { djConsoleOpenAtom } from "../../atoms/djConsole";
import { profileAtom } from "../../atoms/profile";

export function useDjConsole() {
  const profile = useAtomValue(profileAtom);
  const [open, setOpen] = useAtom(djConsoleOpenAtom);
  const enabled = djConsoleEnabled(profile?.handle);
  return { enabled, open: enabled && open, setOpen };
}
