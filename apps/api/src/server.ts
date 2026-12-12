import "./otel";
import dns from "node:dns";
import { installOutboundAgent } from "./lib/outbound";
import { consola } from "consola";
import { ctx } from "context";
import cors from "cors";
import type { Request, Response } from "express";
import express from "express";
import { createProxyMiddleware } from "http-proxy-middleware";
import { createServer } from "lexicon";
import { xrpcTelemetry } from "lib/xrpcTelemetry";
import API from "./xrpc";

dns.setDefaultResultOrder("ipv4first");
installOutboundAgent();

process.on("unhandledRejection", (err) => {
  consola.error("Unhandled rejection:", err);
});
process.on("uncaughtException", (err) => {
  consola.error("Uncaught exception:", err);
});

const proxyMiddleware = createProxyMiddleware<Request, Response>({
  target: "http://localhost:8000",
  changeOrigin: true,
});

let server = createServer({
  validateResponse: false,
  payload: {
    jsonLimit: 100 * 1024, // 100kb
    textLimit: 100 * 1024, // 100kb
    blobLimit: 5 * 1024 * 1024, // 5mb
  },
});

server = API(server, ctx);

const app = express();
app.use(cors());
app.use(xrpcTelemetry());
app.get("/xrpc/_health", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ status: "ok", version: "0.0.1" });
});
app.use(server.xrpc.router);
app.use(proxyMiddleware);

app.listen(process.env.ROCKSKY_XPRC_PORT || 3004, () => {
  consola.info(
    `Rocksky XRPC API is running on port ${process.env.ROCKSKY_XRPC_PORT || 3004}`,
  );
});
