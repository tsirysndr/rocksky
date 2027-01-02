import { IconArrowLeft } from "@tabler/icons-react";
import type { ComponentType } from "react";
import type { DirectoryLinkProps } from "./event";

export default function EventBackButton({
  canGoBack,
  Link,
  fallback,
}: {
  canGoBack: boolean;
  Link: ComponentType<DirectoryLinkProps>;
  fallback: string;
}) {
  const icon = <IconArrowLeft size={20} aria-hidden="true" />;
  return canGoBack ? (
    <button
      type="button"
      className="ev-icon ev-history"
      title="Go back"
      aria-label="Go back"
      onClick={() => window.history.back()}
    >
      {icon}
    </button>
  ) : (
    <Link to={fallback} className="ev-icon ev-history">
      {icon}
      <span className="ev-sr">
        {fallback === "/events" ? "Back to events" : "Back to home"}
      </span>
    </Link>
  );
}
