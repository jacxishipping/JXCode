/**
 * v2.8a: a tiny SMTP sender for Wren's own emails (sign-up codes, password resets). No dependencies.
 * Works with Gmail (smtp.gmail.com:465 + an app password), QQ Mail (smtp.qq.com:465 + the authorization code)
 * or any SMTP server: 465 = TLS from the start, 587 = STARTTLS.
 *   WREN_SMTP_HOST, WREN_SMTP_PORT (465), WREN_SMTP_USER, WREN_SMTP_PASS, WREN_MAIL_FROM ("Wren <you@gmail.com>")
 * WREN_MAIL_DEV=1 (no SMTP) writes codes to the server log instead, for testing on your own machine.
 */
import { connect as tlsConnect, type TLSSocket } from "node:tls";
import { connect as netConnect, type Socket } from "node:net";
import { randomBytes } from "node:crypto";

export interface Mail { to: string; subject: string; text: string; html: string }
export type SendMail = (m: Mail) => Promise<void>;
export interface SmtpConfig { host: string; port: number; user: string; pass: string; from: string; secure: "tls" | "starttls" | "plain"; heloName?: string }

export function smtpConfig(env = process.env): SmtpConfig | null {
  const host = (env.WREN_SMTP_HOST ?? "").trim();
  if (!host) return null;
  const port = Number(env.WREN_SMTP_PORT) || 465;
  const user = (env.WREN_SMTP_USER ?? "").trim();
  const sec = (env.WREN_SMTP_SECURE ?? "").trim();
  return { host, port, user, pass: env.WREN_SMTP_PASS ?? "", from: (env.WREN_MAIL_FROM ?? "").trim() || (user ? `Wren <${user}>` : "Wren <no-reply@localhost>"), secure: sec === "plain" ? "plain" : sec === "starttls" || port === 587 ? "starttls" : "tls" };
}

const addr = (s: string) => /<([^>]+)>/.exec(s)?.[1] ?? s.trim();
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const wrap = (s: string) => s.replace(/.{1,76}/g, "$&\r\n");
const encWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const fromHeader = (s: string) => { const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(s); return m && m[1] ? `${encWord(m[1].replace(/^"|"$/g, ""))} <${m[2]}>` : s; };

export function buildMessage(from: string, m: Mail, now = new Date()): string {
  const boundary = `wren_${randomBytes(9).toString("hex")}`;
  const domain = addr(from).split("@")[1] || "localhost";
  return [
    `From: ${fromHeader(from)}`, `To: ${m.to}`, `Subject: ${encWord(m.subject)}`, `Date: ${now.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${randomBytes(12).toString("hex")}@${domain}>`, "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${boundary}"`, "",
    `--${boundary}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", wrap(b64(m.text)).trimEnd(),
    `--${boundary}`, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", wrap(b64(m.html)).trimEnd(),
    `--${boundary}--`, "",
  ].join("\r\n");
}

/** One SMTP conversation: read replies line by line, multi-line replies end at "NNN ". */
class Conv {
  private buf = ""; private waiters: ((l: string) => void)[] = []; private lines: string[] = []; private failed: Error | null = null;
  sock!: Socket | TLSSocket;
  constructor(sock: Socket | TLSSocket) { this.attach(sock); }
  attach(sock: Socket | TLSSocket) {
    this.sock = sock; this.buf = "";
    sock.setEncoding("utf8");
    sock.on("data", (d: string) => { this.buf += d; let i; while ((i = this.buf.indexOf("\n")) >= 0) { const l = this.buf.slice(0, i).replace(/\r$/, ""); this.buf = this.buf.slice(i + 1); const w = this.waiters.shift(); if (w) w(l); else this.lines.push(l); } });
    sock.on("error", (e) => { this.failed = e; for (const w of this.waiters.splice(0)) w(`599 ${e.message}`); });
    sock.on("close", () => { for (const w of this.waiters.splice(0)) w("599 connection closed"); });
  }
  private line(): Promise<string> { if (this.lines.length) return Promise.resolve(this.lines.shift()!); if (this.failed) return Promise.resolve(`599 ${this.failed.message}`); return new Promise((r) => this.waiters.push(r)); }
  async reply(): Promise<{ code: number; text: string }> {
    let text = "";
    for (;;) { const l = await this.line(); text += l + "\n"; if (!/^\d{3}-/.test(l)) return { code: Number(l.slice(0, 3)) || 599, text }; }
  }
  async cmd(c: string, ok: number[]): Promise<string> {
    this.sock.write(c + "\r\n");
    const r = await this.reply();
    if (!ok.includes(r.code)) throw new Error(`SMTP ${c.split(" ")[0]} failed: ${r.text.trim().split("\n").pop()}`);
    return r.text;
  }
}

export function createMailer(cfg: SmtpConfig, timeoutMs = 20_000): SendMail {
  return async (m) => {
    const opened = await new Promise<Socket | TLSSocket>((resolve, reject) => {
      const s = cfg.secure === "tls" ? tlsConnect({ host: cfg.host, port: cfg.port, servername: cfg.host }, () => resolve(s)) : netConnect({ host: cfg.host, port: cfg.port }, () => resolve(s));
      s.once("error", reject);
      s.setTimeout(timeoutMs, () => { s.destroy(new Error("SMTP timed out")); });
    });
    const c = new Conv(opened);
    try {
      const hi = await c.reply();
      if (hi.code !== 220) throw new Error(`SMTP server said: ${hi.text.trim()}`);
      const helo = cfg.heloName ?? "wren";
      let caps = await c.cmd(`EHLO ${helo}`, [250]);
      if (cfg.secure === "starttls") {
        await c.cmd("STARTTLS", [220]);
        const raw = c.sock as Socket;
        raw.removeAllListeners("data");
        const t = await new Promise<TLSSocket>((resolve, reject) => { const ts = tlsConnect({ socket: raw, servername: cfg.host }, () => resolve(ts)); ts.once("error", reject); });
        c.attach(t);
        caps = await c.cmd(`EHLO ${helo}`, [250]);
      }
      if (cfg.user) {
        if (/AUTH[^\n]*PLAIN/i.test(caps)) await c.cmd(`AUTH PLAIN ${b64(`\0${cfg.user}\0${cfg.pass}`)}`, [235]);
        else { await c.cmd("AUTH LOGIN", [334]); await c.cmd(b64(cfg.user), [334]); await c.cmd(b64(cfg.pass), [235]); }
      }
      await c.cmd(`MAIL FROM:<${addr(cfg.from)}>`, [250]);
      await c.cmd(`RCPT TO:<${addr(m.to)}>`, [250, 251]);
      await c.cmd("DATA", [354]);
      const body = buildMessage(cfg.from, m).replace(/\r\n\./g, "\r\n..");
      await c.cmd(`${body}\r\n.`, [250]);
      await c.cmd("QUIT", [221, 250]).catch(() => {});
    } finally { c.sock.destroy(); }
  };
}
