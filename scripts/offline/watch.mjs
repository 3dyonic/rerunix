/**
 * Loaded into every Node process of the offline check (NODE_OPTIONS=--import). It changes nothing a command does:
 * it writes one line to RX_WATCH_LOG for every connection, name lookup, UDP send, fetch and program started, so the
 * check can show what was tried even when the sandbox refused it and the code swallowed the error.
 * With RX_FIXED_NOW set, the clock reads that time in every process, so two runs can be compared byte for byte.
 */
import cp from "node:child_process";
import dgram from "node:dgram";
import dns from "node:dns";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import net from "node:net";

const LOG = process.env.RX_WATCH_LOG;
const note = (what, target) => {
  if (!LOG) return;
  try {
    fs.appendFileSync(LOG, JSON.stringify({ pid: process.pid, what, target: String(target).slice(0, 200) }) + "\n");
  } catch {
    /* never change what the command does */
  }
};
const LOOPBACK = /^(127\.|::1$|::ffff:127\.|localhost$)/;
const where = (args) => {
  let a = args[0];
  if (Array.isArray(a)) a = a[0];
  if (a && typeof a === "object") return a.path ? `unix:${a.path}` : `${a.host ?? "localhost"}:${a.port}`;
  if (typeof a === "number") return `${typeof args[1] === "string" ? args[1] : "localhost"}:${a}`;
  if (typeof a === "string") return /^\d+$/.test(a) ? `localhost:${a}` : `unix:${a}`;
  return "unknown";
};
const isLocal = (t) => t.startsWith("unix:") || LOOPBACK.test(t.replace(/^\[/, "").replace(/\]?:\d+$/, ""));

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const t = where(args);
  note(isLocal(t) ? "connect-local" : "connect", t);
  return connect.apply(this, args);
};

for (const fn of ["lookup", "resolve", "resolve4", "resolve6", "resolveAny", "lookupService"]) {
  const orig = dns[fn];
  if (typeof orig === "function")
    dns[fn] = function (host, ...rest) {
      if (!LOOPBACK.test(String(host))) note("dns", host);
      return orig.call(this, host, ...rest);
    };
  const p = dns.promises[fn];
  if (typeof p === "function")
    dns.promises[fn] = function (host, ...rest) {
      if (!LOOPBACK.test(String(host))) note("dns", host);
      return p.call(this, host, ...rest);
    };
}

const send = dgram.Socket.prototype.send;
dgram.Socket.prototype.send = function (...args) {
  note("udp", args.find((x) => typeof x === "string") ?? "unknown");
  return send.apply(this, args);
};

if (typeof globalThis.fetch === "function") {
  const f = globalThis.fetch;
  globalThis.fetch = function (input, init) {
    const url = typeof input === "string" ? input : input?.url ?? String(input);
    let host = "";
    try {
      host = new URL(url).hostname;
    } catch {
      /* a relative url */
    }
    note(LOOPBACK.test(host) ? "fetch-local" : "fetch", url);
    return f.call(this, input, init);
  };
}

for (const fn of ["spawn", "spawnSync", "execFile", "execFileSync", "exec", "execSync", "fork"]) {
  const orig = cp[fn];
  cp[fn] = function (cmd, ...rest) {
    note("program", fn === "fork" ? `node ${cmd}` : String(cmd).split(/\s+/)[0]);
    return orig.call(this, cmd, ...rest);
  };
}

const fixed = process.env.RX_FIXED_NOW ? Date.parse(process.env.RX_FIXED_NOW) : NaN;
if (!Number.isNaN(fixed)) {
  const RealDate = Date;
  class FixedDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [fixed]));
    }
    static now() {
      return fixed;
    }
  }
  globalThis.Date = FixedDate;
}

syncBuiltinESMExports();
