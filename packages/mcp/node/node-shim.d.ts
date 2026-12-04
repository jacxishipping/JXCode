// Minimal Node typings for Wren's node-only MCP code (the sandbox has no @types/node).
declare module "node:http" {
  export interface IncomingMessage extends AsyncIterable<string | Uint8Array> {
    headers: Record<string, string | string[] | undefined>;
    method?: string;
    url?: string;
    on(ev: "close" | "end" | "data", fn: (...a: unknown[]) => void): this;
    setEncoding(enc: string): void;
    socket: { remoteAddress?: string };
  }
  export interface ServerResponse {
    writeHead(status: number, headers?: Record<string, string | number>): this;
    setHeader(name: string, value: string): void;
    write(chunk: string): boolean;
    end(chunk?: string | Uint8Array): void;
    readonly writableEnded: boolean;
    headersSent: boolean;
    on(ev: "close" | "finish", fn: () => void): this;
  }
  export interface Server { listen(port: number, host?: string, cb?: () => void): Server; close(cb?: () => void): void; address(): { port: number } | string | null; once(ev: "error", fn: (e: unknown) => void): Server; off(ev: "error", fn: (e: unknown) => void): Server }
  export function createServer(fn?: (req: IncomingMessage, res: ServerResponse) => void): Server;
}
declare module "node:crypto" {
  export function randomUUID(): string;
  export function randomBytes(n: number): { toString(enc: "hex" | "base64url"): string };
  export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
  export function createHash(alg: string): { update(s: string | Uint8Array): { digest(enc: "hex" | "base64url" | "base64"): string } };
  export function createHmac(alg: string, key: string | Uint8Array): { update(s: string | Uint8Array): { digest(enc: "hex" | "base64url" | "base64"): string } };
}
declare module "node:fs" {
  export function readFileSync(p: string | URL, enc: "utf8"): string;
  export function readFileSync(p: string | URL): Uint8Array;
  export function statSync(p: string, o?: { throwIfNoEntry?: boolean }): { isFile(): boolean; isDirectory(): boolean; size: number; mtimeMs: number } | undefined;
  export function writeFileSync(p: string, data: string | Uint8Array, o?: unknown): void;
  export function mkdirSync(p: string, o?: { recursive?: boolean }): void;
  export function rmSync(p: string, o?: { recursive?: boolean; force?: boolean }): void;
  export function readdirSync(p: string): string[];
  export function existsSync(p: string): boolean;
  export function renameSync(a: string, b: string): void;
  export function watch(p: string, fn: () => void): { close(): void };
}
declare module "node:path" { export function resolve(...p: string[]): string; export function dirname(p: string): string; export function basename(p: string): string; export function join(...p: string[]): string; export function extname(p: string): string; export const sep: string }
declare module "node:readline" { export function createInterface(o: { input: unknown; crlfDelay?: number }): AsyncIterable<string> }
declare const process: {
  argv: string[];
  env: Record<string, string | undefined>;
  stdin: unknown;
  stdout: { write(s: string): boolean };
  stderr: { write(s: string): boolean };
  exit(code?: number): never;
  cwd(): string;
  execPath: string;
  on(ev: string, fn: (...a: unknown[]) => void): void;
  emitWarning: (w: unknown, ...rest: unknown[]) => void;
};
declare const Buffer: { from(s: string | Uint8Array, enc?: string): Uint8Array & { toString(enc?: string): string }; byteLength(s: string): number };
declare module "node:zlib" { export function inflateRawSync(b: Uint8Array): Uint8Array }
declare module "node:child_process" {
  export interface ChildProcess { exitCode: number | null; kill(sig?: string): boolean; stderr: { on(ev: "data", fn: (d: unknown) => void): void } | null }
  export function spawn(cmd: string, args: string[], o?: { cwd?: string; env?: Record<string, string>; stdio?: unknown }): ChildProcess;
}
declare module "node:dns/promises" { export function lookup(host: string, o: { all: true }): Promise<{ address: string; family: number }[]>; }
declare module "node:net" { export function isIP(s: string): number; }

declare module "node:sqlite" { export class DatabaseSync { constructor(path: string); exec(sql: string): void; prepare(sql: string): { run(...a: unknown[]): { changes: number | bigint }; get(...a: unknown[]): Record<string, unknown> | undefined; all(...a: unknown[]): Record<string, unknown>[] } } }
