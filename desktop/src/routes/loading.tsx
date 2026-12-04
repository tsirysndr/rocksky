import { createFileRoute, redirect } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import z from "zod";
import { API_URL } from "../consts";

const validateSearch = z.object({
  handle: z.string().optional(),
  prompt: z.string().optional(),
});

export const Route = createFileRoute("/loading")({
  validateSearch: zodValidator(validateSearch),
  // Previously released clients may still open this URL.
  beforeLoad: ({ search }) => {
    const params = new URLSearchParams();
    if (search.handle) params.set("handle", search.handle);
    else if (search.prompt) params.set("prompt", search.prompt);
    const href = params.size
      ? `${API_URL.replace(/\/$/, "")}/login?${params}`
      : "/#sign-in";
    throw redirect({ href, reloadDocument: true, replace: true });
  },
});
