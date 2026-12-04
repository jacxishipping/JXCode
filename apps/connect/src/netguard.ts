import { AsyncLocalStorage } from "node:async_hooks";
import { lookup as dnsLookup } from "node:dns";
import net from "node:net";
import { privateAddress } from "./proxy.ts";

/**
 * DNS-rebinding-proof outbound guard. targetOk() checks an address once, but fetch resolves the name again when it
 * connects, so a hostile DNS server can answer "public" to the check and "127.0.0.1" to the connect. Requests made
 * on behalf of users (proxy, vault calls, stock files, store webhooks) run inside `guarded()`: every socket opened
 * there checks the address it is really connecting to, at connect time, and refuses private ones.
 */
const store = new AsyncLocalStorage<boolean>();
const BLOCKED = "Private addresses can't be reached through Connect";
const refuse = () => Object.assign(new Error(BLOCKED), { code: "EACCES" });

type LookupCb = (err: NodeJS.ErrnoException | null, address?: string | net.LookupAddress[], family?: number) => void;
export function safeLookup(host: string, opts: unknown, cb?: LookupCb) {
  const done = (typeof opts === "function" ? opts : cb) as LookupCb;
  const o = (typeof opts === "object" && opts ? opts : {}) as { all?: boolean; family?: number };
  dnsLookup(host, { ...o, all: true }, (err, addrs) => {
    if (err) return done(err);
    const list = addrs as net.LookupAddress[];
    if (!list.length || list.some((a) => privateAddress(a.address))) return done(refuse());
    if (o.all) done(null, list); else done(null, list[0]!.address, list[0]!.family);
  });
}

let installed = false;
/** Patch Socket.connect once; it only acts inside guarded() (or always, with `always`: the functions runner). */
export function installNetGuard(always = false) {
  if (installed) return;
  installed = true;
  const orig = net.Socket.prototype.connect;
  const on = () => always || store.getStore() === true;
  const patched = function (this: net.Socket, ...args: unknown[]) {
    if (!on()) return (orig as (...a: unknown[]) => net.Socket).apply(this, args);
    const first = Array.isArray(args[0]) ? (args[0] as unknown[])[0] : args[0];
    if (first && typeof first === "object") {
      const o = first as { path?: string; host?: string; lookup?: unknown };
      if (o.path) throw refuse();
      const host = String(o.host ?? "localhost").replace(/^\[|\]$/g, "");
      if (net.isIP(host)) { if (privateAddress(host)) throw refuse(); }
      else o.lookup = safeLookup;
      return (orig as (...a: unknown[]) => net.Socket).apply(this, args);
    }
    // connect(port, host?, cb?) or connect(path, cb?)
    if (typeof first === "string" && !/^\d+$/.test(first)) throw refuse();
    const host = typeof args[1] === "string" ? args[1] : "localhost";
    const cb = args.find((a) => typeof a === "function");
    if (net.isIP(host) && privateAddress(host)) throw refuse();
    return (orig as (...a: unknown[]) => net.Socket).call(this, { port: Number(first), host, ...(net.isIP(host) ? {} : { lookup: safeLookup }) }, cb);
  };
  Object.defineProperty(net.Socket.prototype, "connect", { value: patched, writable: false, configurable: false });
}

/** Run outbound work for a user with the guard on (no-op when private targets are allowed for local testing). */
export function guarded<T>(fn: () => Promise<T>, allowPrivate = process.env.PROXY_ALLOW_PRIVATE === "1"): Promise<T> {
  if (allowPrivate) return fn();
  installNetGuard();
  return store.run(true, fn);
}
