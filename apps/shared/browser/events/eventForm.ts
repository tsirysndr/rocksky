import type { EventFormValues } from "../../eventForm";
import { eventPayload } from "../../eventForm";
export * from "../../eventForm";
import { canCreate, type Viewer } from "./event";

// Leave room for the rest of the form within the XRPC server's 100 KiB JSON limit.
export async function preparePoster(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw Error("Choose a JPEG, PNG or WebP up to 12 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Unable to process the poster.");
    for (const size of [1280, 960, 720, 480]) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.82).split(",")[1];
      if (data && data.length <= 76000) return data;
    }
    throw Error("Choose a smaller poster.");
  } finally {
    bitmap.close();
  }
}

export async function publishEvent(
  apiUrl: string,
  viewer: Viewer,
  values: EventFormValues,
) {
  const token = localStorage.getItem("token");
  if (!token || !canCreate(viewer))
    throw Error("Sign in with an approved organizer account.");
  const body = eventPayload(values);
  if (new Blob([body]).size > 100 * 1024)
    throw Error(
      "Event too large. Shorten the description or use a poster URL.",
    );
  const response = await fetch(apiUrl + "/xrpc/app.rocksky.event.createEvent", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw Error(data?.message || "Could not publish the event.");
  if (
    typeof data?.uri !== "string" ||
    !data.uri.startsWith(
      "at://" + viewer.did + "/community.lexicon.calendar.event/",
    )
  )
    throw Error(
      "Publication could not be confirmed. Check your events before retrying.",
    );
  return data.uri as string;
}
