// Submission callbacks only, on a loopback port, so durable publication does
// not queue behind public traffic on the REST service. No public routes and
// no NATS subscribers: those stay with the REST service.
import "./otel";
import dns from "node:dns";
import { installOutboundAgent } from "./lib/outbound";
import { serve } from "@hono/node-server";
import { consola } from "consola";
import { Hono } from "hono";
import submissionsApp from "./submissions/app";

dns.setDefaultResultOrder("ipv4first");
installOutboundAgent();

const port = Number(process.env.SUBMISSIONS_CALLBACK_PORT) || 8099;

const app = new Hono();
// Load-balancer probe across callback hosts; unauthenticated, reveals nothing.
app.get("/internal/submissions/health", (c) => c.text("ok"));
app.route("/internal/submissions", submissionsApp);

serve({ fetch: app.fetch, hostname: "127.0.0.1", port });
consola.info(`Submission callbacks listening on 127.0.0.1:${port}`);
