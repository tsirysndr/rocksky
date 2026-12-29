#!/usr/bin/env bun
import {
  readdirSync,
  readFileSync,
  statSync,
  mkdirSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createConsola } from "consola";

import { emitTypescript } from "./emit-typescript";
import { emitGo } from "./emit-go";
import { emitPython } from "./emit-python";
import { emitPythonPydantic } from "./emit-python-pydantic";
import { emitRust } from "./emit-rust";
import { emitKotlin } from "./emit-kotlin";
import { emitRuby } from "./emit-ruby";
import { emitElixir } from "./emit-elixir";
import { emitClojure } from "./emit-clojure";
import { emitGleam, emitGleamApi } from "./emit-gleam";

import { emitPythonModels, emitPythonApi } from "./emit-python-xrpc";
import {
  emitErlangHeader,
  emitErlangModels,
  emitErlangApi,
  emitElixirModels,
  emitElixirApi,
} from "./emit-beam-xrpc";

import type {
  Registry,
  NamedType,
  Field,
  TypeRef,
  EndpointDef,
} from "./registry";

const log = createConsola({
  level: 4,
  formatOptions: { date: false, colors: true, compact: false },
});
const tag = (name: string) => log.withTag(name);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");
const LEX_DIR = join(REPO, "apps", "api", "lexicons");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p, out);
    else if (name.endsWith(".json")) out.push(p);
  }
  return out;
}

function pascal(s: string): string {
  return s
    .replace(/[^A-Za-z0-9]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join("");
}

function nsidNs(nsid: string): string {
  // Keep the existing ProfileRecord SDK name for app.bsky.actor.profile.
  if (nsid === "app.rocksky.actor.profile") return "RockskyActorProfile";
  const segs = nsid.split(".");
  let last = segs[segs.length - 1];
  if ((last === "defs" || last === "def") && segs.length >= 2) {
    last = segs[segs.length - 2];
  }
  return pascal(last);
}

// The namespace segment (second-to-last), used to disambiguate endpoint type
// names when two namespaces expose the same method name.
function nsidParentNs(nsid: string): string {
  const segs = nsid.split(".");
  return segs.length >= 2 ? pascal(segs[segs.length - 2]) : "";
}

// Disambiguating prefix for a def whose bare name is claimed by more than one
// lexicon. The second-to-last segment only carries information when it is a
// real sub-namespace (`app.rocksky.playlist.song` → "Playlist"); on a top-level
// NSID it is the authority (`app.rocksky.song` → "rocksky"), which says
// nothing, so those keep the bare name and the deeper NSID is the one that
// gets qualified.
function defQualifier(nsid: string): string {
  return nsid.split(".").length >= 4 ? nsidParentNs(nsid) : "";
}

function typeNameFor(
  nsid: string,
  defName: string,
  kind: "record" | "object" | "params",
  mainSuffix?: string,
  qualifier = "",
): string {
  const ns = qualifier + nsidNs(nsid);
  if (defName === "main") {
    if (kind === "record") return ns + "Record";
    if (kind === "params") return ns + (mainSuffix ?? "Params");
    return ns + (mainSuffix ?? "");
  }
  const dn = pascal(defName);
  return dn.toLowerCase().startsWith(ns.toLowerCase()) ? dn : ns + dn;
}

function resolveRef(
  currentNsid: string,
  ref: string,
): { nsid: string; def: string } {
  const [maybeNsid, defPart] = ref.split("#");
  const nsid = maybeNsid && maybeNsid.length > 0 ? maybeNsid : currentNsid;
  const def = defPart && defPart.length > 0 ? defPart : "main";
  return { nsid, def };
}

const FORMAT_PRIM: Record<string, TypeRef> = {
  datetime: { kind: "primitive", name: "datetime" },
  "at-uri": { kind: "primitive", name: "at-uri" },
  uri: { kind: "primitive", name: "uri" },
  "at-identifier": { kind: "primitive", name: "at-identifier" },
  did: { kind: "primitive", name: "did" },
  cid: { kind: "primitive", name: "cid" },
  handle: { kind: "primitive", name: "at-identifier" },
};

interface ParseCtx {
  nsid: string;
  parentTypeName: string;
  hoist: (name: string, t: NamedType) => void;
  refs: Set<string>;
  refMap: Map<string, string>;
}

function parseTypeRef(
  node: any,
  ctx: ParseCtx,
  fieldNameForHoist?: string,
): TypeRef {
  if (!node || typeof node !== "object") return { kind: "unknown" };
  switch (node.type) {
    case "string": {
      if (node.knownValues && Array.isArray(node.knownValues)) {
        return { kind: "primitive", name: "string" };
      }
      if (node.format && FORMAT_PRIM[node.format]) {
        return FORMAT_PRIM[node.format];
      }
      return { kind: "primitive", name: "string" };
    }
    case "integer":
      return { kind: "primitive", name: "integer" };
    case "boolean":
      return { kind: "primitive", name: "boolean" };
    case "bytes":
      return { kind: "primitive", name: "bytes" };
    case "blob":
      return { kind: "primitive", name: "blob" };
    case "cid-link":
      return { kind: "primitive", name: "cid-link" };
    case "unknown":
      return { kind: "unknown" };
    case "array":
      return {
        kind: "array",
        items: parseTypeRef(node.items, ctx, fieldNameForHoist),
      };
    case "ref": {
      const r = resolveRef(ctx.nsid, node.ref);
      const id = `${r.nsid}#${r.def}`;
      ctx.refs.add(id);
      return { kind: "ref", targetId: id };
    }
    case "union": {
      const ids: string[] = [];
      for (const ref of node.refs ?? []) {
        const r = resolveRef(ctx.nsid, ref);
        const id = `${r.nsid}#${r.def}`;
        ctx.refs.add(id);
        ids.push(id);
      }
      return { kind: "union", options: ids };
    }
    case "object": {
      const hoistName =
        ctx.parentTypeName +
        (fieldNameForHoist ? pascal(fieldNameForHoist) : "Object");
      const nested = buildNamedType(hoistName, node, ctx);
      ctx.hoist(hoistName, nested);
      return { kind: "ref", targetId: `__inline:${hoistName}` };
    }
    default:
      return { kind: "unknown" };
  }
}

function buildNamedType(name: string, node: any, ctx: ParseCtx): NamedType {
  const required: string[] = node.required ?? [];
  const fields: Field[] = [];
  const props = node.properties ?? {};
  for (const [propName, propNode] of Object.entries<any>(props)) {
    const childCtx: ParseCtx = { ...ctx, parentTypeName: name };
    const t = parseTypeRef(propNode, childCtx, propName);
    fields.push({
      name: propName,
      description: propNode.description,
      required: required.includes(propName),
      nullable: node.nullable?.includes(propName) || undefined,
      type: t,
    });
  }
  return { name, description: node.description, fields };
}

function buildRegistry(): Registry {
  const files = walk(LEX_DIR).sort();
  const types: NamedType[] = [];
  const refMap = new Map<string, string>();
  const refs = new Set<string>();
  const endpoints: EndpointDef[] = [];

  // Endpoint type names (Params/Input/Output/Message) are derived from the
  // method — the last NSID segment — so two namespaces exposing the same method
  // name (e.g. app.rocksky.library.getSong and app.rocksky.song.getSong) would
  // produce the same name and silently clobber each other. Pre-scan to find the
  // colliding stems, then qualify only those with the namespace segment
  // (LibraryGetSong vs SongGetSong). Unique method names keep their short names,
  // so nothing that isn't actually colliding is renamed.
  const stemProducers = new Map<string, Set<string>>();
  for (const f of files) {
    let doc: any;
    try {
      doc = JSON.parse(readFileSync(f, "utf8"));
    } catch {
      continue;
    }
    const nsid: string = doc.id;
    if (!nsid) continue;
    for (const def of Object.values<any>(doc.defs ?? {})) {
      if (
        def.type === "query" ||
        def.type === "procedure" ||
        def.type === "subscription"
      ) {
        const stem = nsidNs(nsid);
        let set = stemProducers.get(stem);
        if (!set) stemProducers.set(stem, (set = new Set()));
        set.add(nsid);
      }
    }
  }
  const endpointStem = (nsid: string): string => {
    const stem = nsidNs(nsid);
    const producers = stemProducers.get(stem);
    return producers && producers.size > 1 ? nsidParentNs(nsid) + stem : stem;
  };

  // Record and object defs have the same hazard: `app.rocksky.playlist.song`
  // and `app.rocksky.song` both reduce to "Song", so both want `SongRecord`.
  // Pre-scan the unqualified names and qualify the ones that clash.
  const defProducers = new Map<string, Set<string>>();
  for (const f of files) {
    let doc: any;
    try {
      doc = JSON.parse(readFileSync(f, "utf8"));
    } catch {
      continue;
    }
    const nsid: string = doc.id;
    if (!nsid) continue;
    for (const [defName, def] of Object.entries<any>(doc.defs ?? {})) {
      if (def.type !== "record" && def.type !== "object") continue;
      const name = typeNameFor(nsid, defName, def.type);
      let set = defProducers.get(name);
      if (!set) defProducers.set(name, (set = new Set()));
      set.add(nsid);
    }
  }
  const defTypeName = (
    nsid: string,
    def: string,
    kind: "record" | "object",
  ): string => {
    const bare = typeNameFor(nsid, def, kind);
    const producers = defProducers.get(bare);
    if (!producers || producers.size <= 1) return bare;
    return typeNameFor(nsid, def, kind, undefined, defQualifier(nsid));
  };

  const hoist = (name: string, t: NamedType) => {
    if (!types.find((x) => x.name === name)) types.push(t);
  };

  const recordDef = (nsid: string, defName: string, name: string) => {
    refMap.set(`${nsid}#${defName}`, name);
  };

  for (const f of files) {
    const raw = readFileSync(f, "utf8");
    let doc: any;
    try {
      doc = JSON.parse(raw);
    } catch {
      continue;
    }
    const nsid: string = doc.id;
    if (!nsid) continue;
    const defs = doc.defs ?? {};
    for (const [defName, def] of Object.entries<any>(defs)) {
      const baseCtx = { nsid, refs, refMap };
      switch (def.type) {
        case "record": {
          const name = defTypeName(nsid, defName, "record");
          recordDef(nsid, defName, name);
          const ctx: ParseCtx = { ...baseCtx, parentTypeName: name, hoist };
          const t = buildNamedType(name, def.record ?? {}, ctx);
          types.push(t);
          break;
        }
        case "object": {
          const name = defTypeName(nsid, defName, "object");
          recordDef(nsid, defName, name);
          const ctx: ParseCtx = { ...baseCtx, parentTypeName: name, hoist };
          const t = buildNamedType(name, def, ctx);
          types.push(t);
          break;
        }
        case "query":
        case "procedure":
        case "subscription": {
          const paramsName = endpointStem(nsid) + "Params";
          if (def.parameters && def.parameters.properties) {
            const ctx: ParseCtx = {
              ...baseCtx,
              parentTypeName: paramsName,
              hoist,
            };
            const t = buildNamedType(paramsName, def.parameters, ctx);
            types.push(t);
          }
          if (
            def.type === "procedure" &&
            def.input?.schema?.type === "object"
          ) {
            const name = endpointStem(nsid) + "Input";
            const ctx: ParseCtx = { ...baseCtx, parentTypeName: name, hoist };
            const t = buildNamedType(name, def.input.schema, ctx);
            types.push(t);
          }
          let outputRef: TypeRef | null = null;
          if (def.output?.schema) {
            const schema = def.output.schema;
            if (schema.type === "object") {
              const name = endpointStem(nsid) + "Output";
              const ctx: ParseCtx = { ...baseCtx, parentTypeName: name, hoist };
              const t = buildNamedType(name, schema, ctx);
              types.push(t);
              outputRef = { kind: "ref", targetId: `__inline:${name}` };
            } else {
              const ctx: ParseCtx = {
                ...baseCtx,
                parentTypeName: endpointStem(nsid) + "Output",
                hoist,
              };
              outputRef = parseTypeRef(schema, ctx);
            }
          }
          const inputRef = def.input?.schema
            ? def.input.schema.type === "object"
              ? ({
                  kind: "ref",
                  targetId: `__inline:${endpointStem(nsid)}Input`,
                } as TypeRef)
              : parseTypeRef(def.input.schema, {
                  ...baseCtx,
                  parentTypeName: endpointStem(nsid) + "Input",
                  hoist,
                })
            : undefined;
          endpoints.push({
            nsid,
            kind: def.type,
            output: outputRef,
            params: def.parameters?.properties ? paramsName : undefined,
            input: inputRef,
            binaryOutput:
              !!def.output && def.output.encoding !== "application/json",
          });
          if (def.message?.schema?.type === "object") {
            const name = endpointStem(nsid) + "Message";
            const ctx: ParseCtx = { ...baseCtx, parentTypeName: name, hoist };
            const t = buildNamedType(name, def.message.schema, ctx);
            types.push(t);
          }
          break;
        }
        default:
          break;
      }
    }
  }

  for (const t of types) {
    if (t.name.startsWith("__inline:")) continue;
    refMap.set(`__inline:${t.name}`, t.name);
  }

  for (const t of types) {
    for (const f of t.fields) f.type = resolveTypeRef(f.type, refMap);
  }
  for (const ep of endpoints) {
    if (ep.output) ep.output = resolveTypeRef(ep.output, refMap);
    if (ep.input) ep.input = resolveTypeRef(ep.input, refMap);
  }

  // Two types may legitimately arrive under one name (the same inline object
  // hoisted from several call sites). Two *different* shapes under one name is
  // a naming bug, and keeping the first silently drops the other — which is how
  // app.rocksky.playlist.song once clobbered app.rocksky.song's SongRecord.
  const seen = new Map<string, NamedType>();
  for (const t of types) {
    const prev = seen.get(t.name);
    if (!prev) {
      seen.set(t.name, t);
      continue;
    }
    const sig = (x: NamedType) =>
      JSON.stringify(x.fields.map((f) => [f.name, f.required, f.type]));
    if (sig(prev) !== sig(t)) {
      throw new Error(
        `Type name collision: "${t.name}" is produced by two lexicons with different shapes. ` +
          `Qualify one of them in typeNameFor/defQualifier.`,
      );
    }
  }
  const deduped = Array.from(seen.values()).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const sortedEndpoints = endpoints
    .slice()
    .sort((a, b) => a.nsid.localeCompare(b.nsid));

  return { types: deduped, refMap, endpoints: sortedEndpoints };
}

function resolveTypeRef(t: TypeRef, refMap: Map<string, string>): TypeRef {
  switch (t.kind) {
    case "array":
      return { kind: "array", items: resolveTypeRef(t.items, refMap) };
    case "ref": {
      const name = refMap.get(t.targetId) ?? "unknown";
      return { kind: "ref", targetId: name };
    }
    case "union": {
      const opts = t.options.map((id) => refMap.get(id) ?? "unknown");
      return { kind: "union", options: opts };
    }
    default:
      return t;
  }
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function writeOut(langLog: ReturnType<typeof tag>, p: string, content: string) {
  mkdirSync(dirname(p), { recursive: true });
  const existed = existsSync(p);
  writeFileSync(p, content, "utf8");
  const rel = p.replace(REPO + "/", "");
  const verb = existed ? "updated" : "created";
  langLog.success(`${verb} \`${rel}\` (${fmtBytes(content.length)})`);
}

const LANG_ICONS: Record<string, string> = {
  typescript: "TS",
  go: "GO",
  python: "PY",
  "python-pydantic": "PYD",
  rust: "RS",
  kotlin: "KT",
  ruby: "RB",
  elixir: "EX",
  clojure: "CLJ",
  gleam: "GLM",
};

async function main() {
  const t0 = Date.now();
  log.box({
    title: "rocksky · lexgen",
    message: "generating SDK type bindings from atproto lexicons",
    style: { borderColor: "magenta", padding: 1 },
  });

  const parseLog = tag("parse");
  parseLog.start(`scanning ${LEX_DIR.replace(REPO + "/", "")}`);
  const reg = buildRegistry();
  parseLog.success(`parsed ${reg.types.length} named types`);

  // The Go (indigo), TypeScript (atcute) and Rust SDKs consume generated lexicon
  // types. Gleam, Erlang, Elixir and Python also expose generated typed XRPC
  // APIs alongside their existing native-core bindings.
  //
  // sdk/rust was dropped from this list at some point while its generated.rs
  // stayed in the tree — lib.rs still exposes it and models.rs re-exports from
  // it, so it silently went stale (it still carried the removed
  // app.rocksky.playlistItem). Keep it here.
  const targets = [
    {
      lang: "typescript",
      path: join(REPO, "sdk/typescript/src/generated/types.ts"),
      fn: emitTypescript,
    },
    { lang: "go", path: join(REPO, "sdk/go/rocksky/gen/types.go"), fn: emitGo },
    {
      lang: "rust",
      path: join(REPO, "sdk/rust/src/generated.rs"),
      fn: emitRust,
    },
    {
      lang: "gleam",
      path: join(REPO, "sdk/gleam/src/rocksky/models.gleam"),
      fn: emitGleam,
    },
    {
      lang: "gleam",
      path: join(REPO, "sdk/gleam/src/rocksky/api.gleam"),
      fn: emitGleamApi,
    },
    {
      lang: "erlang",
      path: join(REPO, "sdk/erlang/include/rocksky_models.hrl"),
      fn: emitErlangHeader,
    },
    {
      lang: "erlang",
      path: join(REPO, "sdk/erlang/src/rocksky_models.erl"),
      fn: emitErlangModels,
    },
    {
      lang: "erlang",
      path: join(REPO, "sdk/erlang/src/rocksky_xrpc.erl"),
      fn: emitErlangApi,
    },
    {
      lang: "elixir",
      path: join(REPO, "sdk/elixir/lib/rocksky/models.ex"),
      fn: emitElixirModels,
    },
    {
      lang: "elixir",
      path: join(REPO, "sdk/elixir/lib/rocksky/api.ex"),
      fn: emitElixirApi,
    },
    {
      lang: "python",
      path: join(REPO, "sdk/python/src/rocksky/models.py"),
      fn: emitPythonModels,
    },
    {
      lang: "python",
      path: join(REPO, "sdk/python/src/rocksky/api.py"),
      fn: emitPythonApi,
    },
  ];

  const selected = ["gleam", "erlang", "elixir", "python"].filter((lang) =>
    process.argv.includes(`--${lang}`),
  );
  for (const [lang, mod, file] of [
    ["gleam", "rocksky_gleam_http", "sdk/gleam/src/rocksky_gleam_http.erl"],
    ["erlang", "rocksky_xrpc_http", "sdk/erlang/src/rocksky_xrpc_http.erl"],
  ]) {
    if (!selected.length || selected.includes(lang))
      writeOut(
        tag(lang),
        join(REPO, file),
        readFileSync(join(HERE, "xrpc-http.erl.template"), "utf8").replace(
          "MODULE_NAME",
          mod,
        ),
      );
  }
  let totalBytes = 0;
  for (const t of targets.filter(
    (t) => !selected.length || selected.includes(t.lang),
  )) {
    const langLog = tag(`${LANG_ICONS[t.lang] ?? t.lang}`);
    langLog.start(`emitting ${t.lang}`);
    const content = t.fn(reg);
    totalBytes += content.length;
    writeOut(langLog, t.path, content);
  }

  const ms = Date.now() - t0;
  log.box({
    title: "done",
    message: [
      `${reg.types.length} types  ·  ${targets.length} languages`,
      `${fmtBytes(totalBytes)} written  ·  ${ms} ms`,
    ].join("\n"),
    style: { borderColor: "green", padding: 1 },
  });
}

try {
  await main();
} catch (err) {
  log.error(err);
  process.exit(1);
}
