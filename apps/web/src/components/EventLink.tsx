import { Link } from "@tanstack/react-router";
import type { DirectoryLinkProps } from "../types/event";
import { parseFilters } from "../types/event";

export default function EventLink({ to, ...props }: DirectoryLinkProps) {
  const [path, query] = to.split("?");
  if (path === "/events")
    return (
      <Link
        {...props}
        to="/events"
        search={parseFilters(Object.fromEntries(new URLSearchParams(query)))}
      />
    );
  return <Link {...props} to={path} />;
}
