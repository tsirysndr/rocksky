import { expect, test } from "bun:test";
import { createServer } from "../src/lexicon";
import type { Context } from "../src/context";
import createEvent from "../src/xrpc/app/rocksky/event/createEvent";
import express from "express";
import { once } from "node:events";

for (const method of ["createEvent", "deleteEvent"])
  test(
    method +
      " rejects anonymous users, other DIDs and mismatched handles over HTTP",
    async () => {
      const server = createServer();
      const db = {
        select() {
          return this;
        },
        from() {
          return this;
        },
        where() {
          return this;
        },
        async limit() {
          return [{ handle: "rocksky.app" }];
        },
      };
      const authVerifier = async ({ req }: { req: express.Request }) =>
        req.headers.authorization
          ? { credentials: { did: req.headers.authorization } }
          : {};
      createEvent(server, { authVerifier, db } as unknown as Context);
      const app = express();
      app.use(server.xrpc.router);
      const http = app.listen(0, "127.0.0.1");
      try {
        await once(http, "listening");
        const address = http.address();
        if (!address || typeof address === "string")
          throw Error("Missing port");
        for (const [did, status] of [
          ["", 401],
          ["did:plc:other", 403],
          ["did:plc:7vdlgi2bflelz7mmuxoqjfcr", 403],
        ] as const) {
          const res = await fetch(
            `http://127.0.0.1:${address.port}/xrpc/app.rocksky.event.${method}`,
            {
              method: "POST",
              headers: {
                "content-type": "application/json",
                authorization: did,
              },
              body: JSON.stringify(
                method === "deleteEvent"
                  ? {
                      uri: "at://did:plc:vegqomyce4ssoqs7zwqvgqty/community.lexicon.calendar.event/show",
                    }
                  : {
                      name: "Event",
                      mode: "virtual",
                      kind: "concert",
                      status: "scheduled",
                      startsAt: "2028-04-01T18:30:00Z",
                      streamUrl: "https://example.org/show",
                      artists: [{ name: "Test", role: "headliner" }],
                    },
              ),
            },
          );
          expect(res.status, await res.text()).toBe(status);
        }
      } finally {
        http.close();
      }
    },
  );
