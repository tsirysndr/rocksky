import styled from "@emotion/styled";
import { IconArrowLeft } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useDjConsole } from "./useDjConsole";

const Button = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 50%;
  background: var(--color-default-button);
  color: var(--color-text);
  cursor: pointer;
  flex: none;
  &:hover { background: var(--color-menu-hover); }
`;

// The navbar, and with it the way home, is hidden while the console is up.
export function LibraryBackButton() {
  const { open } = useDjConsole();
  const navigate = useNavigate();
  if (!open) return null;
  return (
    <Button
      type="button"
      aria-label="Back to the home feed"
      title="Back to the home feed"
      onClick={() => navigate({ to: "/" })}
    >
      <IconArrowLeft size={20} />
    </Button>
  );
}
