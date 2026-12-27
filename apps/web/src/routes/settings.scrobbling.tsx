import { createFileRoute, redirect } from "@tanstack/react-router";
import Scrobbling from "../pages/settings/Scrobbling";

export const Route = createFileRoute("/settings/scrobbling")({
  beforeLoad: () => {
    if (!localStorage.getItem("token")) throw redirect({ to: "/" });
  },
  component: Scrobbling,
});
