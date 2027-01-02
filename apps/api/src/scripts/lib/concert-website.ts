import { Parser } from "htmlparser2";
import type { Listing } from "./concert-feeds";
import { countryCode } from "./concert";

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : undefined;
}
function link(value: unknown, base: string) {
  const path = text(value);
  if (!path || !URL.canParse(path, base)) return;
  const url = new URL(path, base);
  if (
    ["http:", "https:"].includes(url.protocol) &&
    !url.username &&
    !url.password
  )
    return url.href;
}

type Node = Record<string, unknown>;
function object(value: unknown): Node {
  return (value && typeof value === "object" ? value : {}) as Node;
}
function many(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [value];
}
function listing(event: Node, page: string): Listing | undefined {
  const status = text(event.eventStatus);
  if (status && !/(^|\/)EventScheduled$/.test(status)) return;
  const datetime = text(event.startDate);
  if (
    !datetime ||
    !/[T ]\d\d:\d\d.*(Z|[+-]\d\d:?\d\d)$/.test(datetime) ||
    !Number.isFinite(Date.parse(datetime))
  )
    return;
  const location = object(event.location);
  const address = object(location.address);
  const name = text(location.name);
  const country = countryCode(
    text(address.addressCountry) ?? text(object(address.addressCountry).name),
  );
  const lineup = [
    ...new Set(
      many(event.performer ?? event.performers)
        .map((a) => text(a) ?? text(object(a).name))
        .filter(Boolean),
    ),
  ];
  if (!country || !name || !lineup.length) return;
  const url = link(event.url, page) ?? page;
  const offers = many(event.offers).map((o) => ({
    url: link(object(o).url, page),
  }));
  return {
    provider: "website",
    id: url,
    url,
    datetime,
    lineup,
    title: text(event.name),
    offers,
    venue: {
      name,
      country,
      city: text(address.addressLocality),
      region: text(address.addressRegion),
      street_address: text(address.streetAddress),
      postal_code: text(address.postalCode),
    },
  };
}

export function parsePage(html: string, page: string) {
  const shows: Listing[] = [];
  function visit(value: unknown) {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;
    const node = object(value);
    if (
      many(node["@type"]).some(
        (t) => typeof t === "string" && /(^|\/)MusicEvent$/.test(t),
      )
    ) {
      const show = listing(node, page);
      if (show) shows.push(show);
    }
    Object.values(node).forEach(visit);
  }
  let json: string | undefined;
  new Parser({
    onopentag(name, attrs) {
      if (
        name === "script" &&
        attrs.type?.toLowerCase() === "application/ld+json"
      )
        json = "";
    },
    ontext(chunk) {
      if (json !== undefined) json += chunk;
    },
    onclosetag(name) {
      if (name !== "script" || json === undefined) return;
      const data = json;
      json = undefined;
      try {
        visit(JSON.parse(data));
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    },
  }).end(html);
  return shows;
}

// Only request the supplied page. Neither script code nor embedded URLs are executed.
export async function* website(page: string) {
  if (!link(page, page) || !page.startsWith("https://"))
    throw Error("Expected a public HTTPS page URL");
  const response = await fetch(page, {
    headers: { "User-Agent": "Rocksky/1.0 (https://rocksky.app)" },
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
  if (!response.ok) throw Error("Website HTTP " + response.status);
  yield* parsePage(await response.text(), page);
}
