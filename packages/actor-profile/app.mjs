import { safeFetchWrap } from "@atproto-labs/fetch-node";
import { Hono } from "hono";
import { patchSchema, profileFields } from "./schema.mjs";
import { checkStream } from "./stream.mjs";

const collection = "app.rocksky.actor.profile";
const target = (repo) => ({ repo, collection, rkey: "self" });
const publicFetch = safeFetchWrap({
  timeout: 6000,
  responseMaxSize: 128 * 1024,
});

// Public reads never require the profile owner's session or send a bearer token.
async function readProfile(resolver, did) {
  let pds;
  if (/^did:plc:[a-z2-7]{24}$/.test(did)) {
    pds = (await resolver.did.resolveAtprotoData(did)).pds;
  } else if (/^did:web:[a-z0-9.-]+$/i.test(did)) {
    const res = await publicFetch(
      "https://" + did.slice(8) + "/.well-known/did.json",
      { redirect: "error" },
    );
    const doc = await res.json();
    if (!res.ok || doc.id !== did) throw Error("Invalid DID document");
    pds = doc.service?.find(
      (s) =>
        s.type === "AtprotoPersonalDataServer" && s.id.endsWith("#atproto_pds"),
    )?.serviceEndpoint;
  } else throw Error("Invalid DID");
  const url = new URL("/xrpc/com.atproto.repo.getRecord", pds);
  url.search = new URLSearchParams(target(did)).toString();
  const res = await publicFetch(url, { redirect: "error" });
  const data = await res.json();
  if (!res.ok && data.error === "RecordNotFound") return {};
  if (
    !res.ok ||
    data.uri !== `at://${did}/${collection}/self` ||
    data.value?.$type !== collection
  )
    throw Error("Invalid profile response");
  return data.value;
}

// Compare-and-swap prevents an EQ update racing a radio edit from dropping it.
async function mergeProfile(agent, did, patch) {
  const api = agent.com.atproto.repo;
  const params = target(did);
  for (let attempt = 0; attempt < 3; attempt++) {
    let previous;
    try {
      previous = (await api.getRecord(params)).data;
      if (!previous.cid || previous.value?.$type !== collection)
        throw Error("Invalid profile");
    } catch (e) {
      if (e.error !== "RecordNotFound") throw e;
    }
    const record = { $type: collection, ...previous?.value, ...patch };
    if (patch.liveRadio === null) delete record.liveRadio;
    try {
      await api.putRecord({
        ...params,
        record,
        swapRecord: previous?.cid ?? null,
      });
      return record;
    } catch (e) {
      if (e.error !== "InvalidSwap" || attempt === 2) throw e;
    }
  }
}

// Independently validate each field. Other clients can write to the repository.
function view(record) {
  const data = {};
  for (const [key, schema] of Object.entries(profileFields)) {
    const result = schema.safeParse(record[key]);
    if (result.success) data[key] = result.data;
  }
  return data;
}

export function actorProfile({
  resolver,
  verify,
  agent,
  check = checkStream,
  read = readProfile,
}) {
  const app = new Hono();
  app.use("/:did", async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });
  app.get("/:did", async (c) => {
    try {
      return c.json(view(await read(resolver, c.req.param("did"))));
    } catch {
      return c.json(
        { error: "Couldn’t load the public Rocksky profile." },
        503,
      );
    }
  });
  app.put("/:did", async (c) => {
    const did = c.req.param("did");
    const token = /^Bearer (\S+)$/i.exec(
      c.req.header("authorization") ?? "",
    )?.[1];
    const user = token && (await verify(token).catch(() => null));
    if (!user?.did || user.type || !(user.exp * 1000 > Date.now()))
      return c.json({ error: "Sign in again to edit your profile." }, 401);
    if (user.did !== did)
      return c.json({ error: "You can only edit your own profile." }, 403);
    const input = patchSchema.safeParse(await c.req.json().catch(() => null));
    if (!input.success)
      return c.json({ error: "Invalid profile settings." }, 400);
    const patch = input.data;
    if (patch.liveRadio && !(await check(patch.liveRadio.url)))
      return c.json(
        {
          error:
            "Couldn’t verify a live stream. Check that the station is online and use its direct audio, HLS or DASH URL.",
        },
        422,
      );
    try {
      const session = await agent(did);
      if (!session || session.assertDid !== did)
        return c.json({ error: "Sign in again to update your PDS." }, 401);
      return c.json(view(await mergeProfile(session, did, patch)));
    } catch (e) {
      if (e.status === 401 || e.status === 403)
        return c.json(
          {
            error:
              "Sign in again to grant Rocksky access to your profile record.",
          },
          403,
        );
      return c.json(
        {
          error: "Couldn’t update your profile on your PDS. Please try again.",
        },
        503,
      );
    }
  });
  return app;
}
