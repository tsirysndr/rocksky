import { IconShare3 } from "@tabler/icons-react";
import { GhostLink } from "../PillButton";
import { redirectToSignIn } from "../../../../shared/browser-session";

interface Props {
  text: string;
}

export default function ShareOnBluesky({ text }: Props) {

  const onClick = (e: React.MouseEvent) => {
    if (!localStorage.getItem("did")) {
      e.preventDefault();
      redirectToSignIn();
    }
  };

  const href = `https://bsky.app/intent/compose?text=${encodeURIComponent(text)}`;

  return (
    <>
      <GhostLink
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onClick}
      >
        <IconShare3 size={16} />
        Share on Bluesky
      </GhostLink>
    </>
  );
}
