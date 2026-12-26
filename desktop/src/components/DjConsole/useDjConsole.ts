import { useAtom, useAtomValue } from "jotai";
import { djConsoleOpenAtom } from "../../atoms/djConsole";
import { profileAtom } from "../../atoms/profile";

export function useDjConsole() {
  const profile = useAtomValue(profileAtom);
  const [open, setOpen] = useAtom(djConsoleOpenAtom);
  const enabled = !!profile?.handle;
  return { enabled, open: enabled && open, setOpen };
}
