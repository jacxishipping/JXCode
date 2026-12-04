/**
 * Wren's site runtime (v1.1n / v1.1o): what the exported pages need once they're on screen: scroll + pointer motion
 * (the same fx runtime as the React export), tabs, FAQs, carousels, counters, typewriters, countdowns, modals, forms,
 * live values + Show when, and the project's actions through Wren's logic engine (wren-logic.js, the one the iOS +
 * Android apps run). The plain HTML export boots it per page; the Vue, Svelte + Angular exports mount it per route.
 */
import { startFx } from "../../../../packages/compiler-react/runtime/fx.ts";

type Props = Record<string, unknown>;
export interface NodeSpec { type: string; props: Props; bind?: Record<string, string>; visibleIf?: unknown[]; visibleMatch?: "all" | "any"; rows?: unknown[]; live?: string }
export interface PageData { root: string; server?: boolean; nodes: Record<string, NodeSpec>; load?: string[] }
interface Engine { run(id: string, eventJson?: string, atJson?: string): void; formula(src: string, atJson?: string): string; rules(rulesJson: string, match: "all" | "any", atJson?: string, fieldJson?: string): boolean; setScreen(w: number, h: number): void; input(key: string, valueJson: string): void }

let page: PageData = { root: "./", nodes: {} };
const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));
const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) && v !== "" && v !== undefined && v !== null ? Number(v) : d);
const node = (el: Element | null) => (el ? page.nodes[(el as HTMLElement).dataset.wid ?? ""] : undefined);
let nav: ((to: string) => void) | undefined;
let gen = 0;
let intervals: ReturnType<typeof setInterval>[] = [];

/** "/work" → the page's folder relative to this file, so the site also works opened straight from disk. */
export function localHref(route: string, root = page.root): string {
  if (!route.startsWith("/") || route.startsWith("//")) return route;
  const m = /^([^?#]*)(.*)$/.exec(route)!;
  const path = m[1]!.replace(/^\/+|\/+$/g, "");
  return `${root}${path ? `${path}/` : ""}${location.protocol === "file:" ? "index.html" : ""}${m[2]}`;
}
const goTo = (route: string) => { if (nav && route.startsWith("/") && !route.startsWith("//")) nav(route); else location.href = localHref(route); };

/* ---------------------------------------------------------------- toasts */
function toast(message: string) {
  let box = document.querySelector<HTMLElement>(".wren-toasts");
  if (!box) { box = document.createElement("div"); box.className = "wren-toasts"; box.setAttribute("role", "status"); document.body.appendChild(box); }
  const t = document.createElement("div"); t.className = "wren-toast"; t.textContent = message; box.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

/* ---------------------------------------------------------------- modals */
const backdropOf = (id: string) => document.querySelector(`[data-wid="${CSS.escape(id)}"]`)?.closest<HTMLElement>(".l-modal__backdrop") ?? null;
function modal(id: string, open: boolean) {
  const b = id ? backdropOf(id) : [...document.querySelectorAll<HTMLElement>(".l-modal__backdrop:not([hidden])")].pop() ?? null;
  if (!b) return;
  b.hidden = !open;
  document.documentElement.classList.toggle("wren-modal-open", !!document.querySelector(".l-modal__backdrop:not([hidden])"));
  if (open) (b.querySelector<HTMLElement>("input, button, [tabindex]") ?? b).focus?.();
}

/* ---------------------------------------------------------------- SHA-256 (sync, for the engine's hashed coupons) */
function sha256(text: string): string {
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const bytes = [...new TextEncoder().encode(text)];
  const bits = bytes.length * 8;
  bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (bits >>> (i * 8)) & 0xff);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const r = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < bytes.length; o += 64) {
    const w = new Array<number>(64);
    for (let i = 0; i < 16; i++) w[i] = (bytes[o + i * 4]! << 24) | (bytes[o + i * 4 + 1]! << 16) | (bytes[o + i * 4 + 2]! << 8) | bytes[o + i * 4 + 3]!;
    for (let i = 16; i < 64; i++) { const a = w[i - 15]!, b = w[i - 2]!; w[i] = (w[i - 16]! + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + w[i - 7]! + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) | 0; }
    let [a, b, c, d, e, f, g, hh] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => { h[i] = (h[i]! + v) | 0; });
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}

/* ---------------------------------------------------------------- the logic engine */
let engine: Engine | null = null;
function startEngine(bundle: string | null | undefined) {
  const W = (globalThis as { Wren?: { start(j: string): Engine } }).Wren;
  if (!bundle || !W) return;
  (globalThis as { __host?: unknown }).__host = {
    go: (route: string) => goTo(route),
    back: () => history.back(),
    toast,
    openUrl: (url: string) => { if (url.startsWith("/")) goTo(url); else window.open(url, "_blank", "noopener"); },
    copy: (t: string) => { void navigator.clipboard?.writeText(t); },
    fetch: (method: string, url: string, headers: string, body: string | null, done: (s: number, t: string) => void) => {
      let h: Record<string, string> = {}; try { h = JSON.parse(headers || "{}") as Record<string, string>; } catch { /* none */ }
      fetch(url, { method, headers: h, body: body ?? undefined }).then((r) => r.text().then((t) => done(r.status, t)), () => done(0, ""));
    },
    timer: (ms: number, done: () => void) => { setTimeout(done, ms); },
    save: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
    load: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
    changed: () => document.dispatchEvent(new CustomEvent("wren:changed")),
    modal,
    log: (m: string) => console.info(`[wren] ${m}`),
    sha256,
    checkout: (url: string) => { location.href = url; },
    random: (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join(""),
    haptic: (style: string) => { navigator.vibrate?.(style === "heavy" || style === "error" ? 30 : 12); },
    share: (j: string, done: (r: string) => void) => { const d = JSON.parse(j) as ShareData; if (navigator.share) navigator.share(d).then(() => done("shared"), () => done("cancelled")); else { void navigator.clipboard?.writeText(d.url || d.text || ""); toast("Link copied"); done("shared"); } },
    location: (done: (e: string, j: string) => void) => { if (!navigator.geolocation) return done("Location isn't available here", ""); navigator.geolocation.getCurrentPosition((p) => done("", JSON.stringify({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy })), (e) => done(e.message || "Location was blocked", "")); },
    notify: (title: string, body: string, delay: number, done: (e: string) => void) => {
      const show = () => { try { new Notification(title, { body }); done(""); } catch { toast(`${title}${body ? `: ${body}` : ""}`); done(""); } };
      if (!("Notification" in window)) { toast(title); return done(""); }
      void Notification.requestPermission().then((perm) => { if (perm !== "granted") { toast(title); return done(""); } setTimeout(show, Math.max(0, delay) * 1000); });
    },
  };
  // Served by the exported server (Python, PHP, Go, Java…): saved requests with keys + forms go to it.
  if (page.server) { try { const b = JSON.parse(bundle) as { apiUrl?: string }; b.apiUrl = location.origin; bundle = JSON.stringify(b); } catch { /* as is */ } }
  try { engine = W.start(bundle); } catch (e) { console.warn("[wren] logic didn't start", e); }
}
const run = (action: unknown, event?: unknown) => { if (engine && typeof action === "string" && action) engine.run(action, event === undefined ? undefined : JSON.stringify(event)); };

/* ---------------------------------------------------------------- widgets */
const ACTION_KEYS = ["onClick", "ctaAction", "onSelect", "onPress"];
function wire() {
  document.addEventListener("click", (e) => {
    const t = e.target as Element;
    // Tabs
    const tab = t.closest<HTMLElement>(".l-tabs__tab");
    if (tab) {
      const box = tab.closest(".l-tabs")!; const tabs = [...box.querySelectorAll<HTMLElement>(":scope > .l-tabs__bar > .l-tabs__tab")]; const k = tabs.indexOf(tab);
      tabs.forEach((x, i) => { x.classList.toggle("is-on", i === k); x.setAttribute("aria-selected", String(i === k)); });
      box.querySelectorAll<HTMLElement>(":scope > .l-tabs__pane").forEach((p, i) => { p.hidden = i !== k; });
      return;
    }
    // FAQ
    const q = t.closest<HTMLElement>(".b-faq__q");
    if (q) {
      const item = q.closest(".b-faq__item")!; const open = !item.classList.contains("is-open");
      item.parentElement?.querySelectorAll(".b-faq__item").forEach((it) => { it.classList.remove("is-open"); it.querySelector<HTMLElement>(".b-faq__a")?.setAttribute("hidden", ""); const s = it.querySelector(".b-faq__q > span:last-child"); if (s) s.textContent = "+"; });
      if (open) { item.classList.add("is-open"); item.querySelector<HTMLElement>(".b-faq__a")?.removeAttribute("hidden"); const s = q.querySelector("span:last-child"); if (s) s.textContent = "-"; }
      return;
    }
    // Carousel arrows + dots
    const arrow = t.closest<HTMLElement>(".l-carousel__arrow, .l-carousel__dots > button");
    if (arrow) { const c = arrow.closest<HTMLElement>(".l-carousel")!; const cur = carouselIndex(c); const dots = [...c.querySelectorAll(".l-carousel__dots > button")]; carouselGo(c, arrow.classList.contains("l-carousel__arrow--prev") ? cur - 1 : arrow.classList.contains("l-carousel__arrow--next") ? cur + 1 : dots.indexOf(arrow)); return; }
    // Modals: the × and the backdrop
    if (t.closest(".l-modal__x")) { const b = t.closest<HTMLElement>(".l-modal__backdrop"); if (b) { b.hidden = true; document.documentElement.classList.remove("wren-modal-open"); } return; }
    if (t.classList.contains("l-modal__backdrop") && node(t.querySelector("[data-wid]"))?.props.dismissable !== false) { (t as HTMLElement).hidden = true; document.documentElement.classList.remove("wren-modal-open"); return; }
    // Actions: the nearest layer with one (blocks run theirs from their own buttons)
    const host = t.closest<HTMLElement>("[data-wid]");
    const n = node(host);
    if (!n || n.type === "layout.form" || n.type.startsWith("block.contact")) return;
    if (n.type.startsWith("block.") && !t.closest("button, a.btn")) return;
    const key = ACTION_KEYS.find((k) => typeof n.props[k] === "string" && n.props[k]);
    if (!key) return;
    if (t.closest("a[href]") && !n.type.startsWith("element.button")) e.preventDefault();
    run(n.props[key]);
  });
  // Single-page apps (Vue, Svelte, Angular): links inside the site move through the app's router.
  document.addEventListener("click", (e) => {
    if (!nav || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
    const href = a?.getAttribute("href") ?? "";
    if (!a || a.target === "_blank" || a.hasAttribute("download") || !href.startsWith("/") || href.startsWith("//")) return;
    e.preventDefault(); nav(href);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { const b = [...document.querySelectorAll<HTMLElement>(".l-modal__backdrop:not([hidden])")].pop(); if (b && node(b.querySelector("[data-wid]"))?.props.dismissable !== false) { b.hidden = true; document.documentElement.classList.remove("wren-modal-open"); } } });
  // Forms: send to their endpoint (JSON), run their action, say thanks.
  document.addEventListener("submit", (e) => {
    const form = e.target as HTMLFormElement;
    const host = form.closest<HTMLElement>("[data-wid]"); const n = node(host);
    if (!n) return;
    e.preventDefault();
    const fd = new FormData(form);
    if (str(fd.get("_gotcha") ?? fd.get("website") ?? "")) return; // honeypot
    const values: Record<string, unknown> = {};
    fd.forEach((v, k) => { if (typeof v === "string") values[k] = k in values ? [values[k], v].flat() : v; });
    const endpoint = str(n.props.endpoint) || (page.server ? "/api/forms" : "");
    const done = () => { const ok = document.createElement("p"); ok.className = n.type.startsWith("block.contact") ? "b-contact__ok" : "form__success"; ok.setAttribute("role", "status"); ok.textContent = str(n.props.successText) || "Thanks!"; form.replaceWith(ok); };
    const btn = form.querySelector<HTMLButtonElement>("[type=submit]"); if (btn) btn.disabled = true;
    const send = endpoint ? fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ form: str(n.props.name) || "Form", values, page: location.pathname, at: new Date().toISOString() }) }) : Promise.resolve(new Response(null, { status: 204 }));
    send.then((r) => { if (!r.ok && r.status !== 0) throw new Error(String(r.status)); run(n.props.onSubmit, values); done(); }, () => { if (btn) btn.disabled = false; toast("Couldn't send. Check your connection and try again."); })
      .catch(() => { if (btn) btn.disabled = false; toast("Couldn't send. Please try again."); });
  });
}

function carouselIndex(c: HTMLElement): number {
  const tr = c.querySelector<HTMLElement>(".l-carousel__track"); const first = tr?.children[0] as HTMLElement | undefined;
  if (!tr || !first) return 0;
  const gap = parseFloat(getComputedStyle(c).getPropertyValue("--gap")) || 0;
  return Math.round(tr.scrollLeft / Math.max(1, first.offsetWidth + gap));
}
function carouselGo(c: HTMLElement, k: number) {
  const tr = c.querySelector<HTMLElement>(".l-carousel__track"); if (!tr) return;
  const per = Math.max(1, Math.round(num(getComputedStyle(c).getPropertyValue("--per"), 1)));
  const pages = Math.max(1, tr.children.length - per + 1); const n = ((k % pages) + pages) % pages;
  const slide = tr.children[n] as HTMLElement | undefined;
  tr.scrollTo({ left: slide ? slide.offsetLeft - tr.offsetLeft * 0 : 0, behavior: "smooth" });
  c.querySelectorAll(".l-carousel__dots > button").forEach((d, i) => d.classList.toggle("is-on", i === n));
}

function animateWidgets(root: ParentNode, my: number) {
  const live = () => my === gen;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const el of root.querySelectorAll<HTMLElement>("[data-wid]")) {
    const n = node(el); if (!n) continue;
    const p = n.props;
    if (n.type === "element.counter") {
      const to = num(p.to, 0), from = num(p.from, 0), dur = num(p.duration, 1600), dec = num(p.decimals, 0);
      const show = (v: number) => { el.textContent = `${str(p.prefix)}${v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })}${str(p.suffix)}`; };
      if (reduced) { show(to); continue; }
      show(from);
      const io = new IntersectionObserver((es) => {
        if (!live()) { io.disconnect(); return; }
        if (!es.some((x) => x.isIntersecting)) return; io.disconnect();
        const t0 = performance.now();
        const tick = (t: number) => { const k = Math.min(1, (t - t0) / Math.max(1, dur)); show(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      }, { threshold: 0.3 });
      io.observe(el);
    } else if (n.type === "element.typewriter") {
      const words = str(p.words).split("\n").map((w) => w.trim()).filter(Boolean); const word = el.querySelector<HTMLElement>(".el-typewriter__word");
      if (!word || words.length === 0 || reduced) continue;
      const speed = num(p.speed, 70), pause = num(p.pause, 1500); let w = 0, c = 0, back = false;
      const step = () => {
        if (!live()) return;
        const cur = words[w % words.length]!;
        c += back ? -1 : 1; word.textContent = cur.slice(0, c);
        if (!back && c >= cur.length) { back = true; return setTimeout(step, pause); }
        if (back && c <= 0) { back = false; w++; }
        setTimeout(step, back ? speed / 2 : speed);
      };
      word.textContent = ""; setTimeout(step, speed);
    } else if (n.type === "element.countdown") {
      const target = new Date(str(p.to)).getTime();
      const tick = () => {
        if (!live()) return;
        const left = Math.max(0, (Number.isFinite(target) ? target : 0) - Date.now());
        if (left === 0 && str(p.doneText)) { el.classList.add("is-done"); el.textContent = str(p.doneText); return; }
        let rest = left;
        el.querySelectorAll(".el-countdown__num").forEach((s, i) => { const ms = [86400000, 3600000, 60000, 1000][i]!; const v = Math.floor(rest / ms); rest -= v * ms; s.textContent = String(v).padStart(2, "0"); });
        setTimeout(tick, 1000 - (Date.now() % 1000));
      };
      tick();
    } else if (n.type === "layout.carousel") {
      const every = num(p.autoplay, 0); if (!every || reduced) continue;
      let paused = false; el.addEventListener("pointerenter", () => { paused = true; }); el.addEventListener("pointerleave", () => { paused = false; });
      intervals.push(setInterval(() => { if (!paused && !document.hidden) carouselGo(el, carouselIndex(el) + 1); }, every * 1000));
    }
  }
  // Dots follow manual swipes.
  for (const c of root.querySelectorAll<HTMLElement>(".l-carousel")) c.querySelector(".l-carousel__track")?.addEventListener("scroll", () => { const k = carouselIndex(c); c.querySelectorAll(".l-carousel__dots > button").forEach((d, i) => d.classList.toggle("is-on", i === k)); }, { passive: true });
}

/* ---------------------------------------------------------------- live values + Show when */
/** One bound value onto its element (text, src, href, value, checked, attributes). */
function applyBind(el: HTMLElement, k: string, v: unknown): void {
  const text = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (k === "src" && el instanceof HTMLImageElement) { if (el.getAttribute("src") !== text) el.src = text; }
  else if (k === "href" && el instanceof HTMLAnchorElement) el.href = localHref(text);
  else if (k === "value" && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) el.value = text;
  else if (k.startsWith("attr.")) { const name = k.slice(5); if (name === "class") { const was = el.dataset.wcls ?? ""; if (was) el.classList.remove(...was.split(/\s+/).filter(Boolean)); if (text) el.classList.add(...text.split(/\s+/).filter(Boolean)); el.dataset.wcls = text; } else if (/^(disabled|checked|hidden|readonly|required|selected|open|multiple)$/.test(name)) el.toggleAttribute(name, !!v && v !== "false"); else if (name === "href" && el instanceof HTMLAnchorElement) el.href = localHref(text); else el.setAttribute(name, text); }
  else if (k === "checked" && el instanceof HTMLInputElement) el.checked = !!v && v !== "false";
  else if (k === "value" && el instanceof HTMLSelectElement) el.value = text;
  else if (k === "text" || k === "label") { const t = el.querySelector(".nb-sr") ? el.querySelector(".nb-sr")! : el; if (t.textContent !== text) { t.textContent = text; el.querySelector("[aria-hidden='true']")?.remove(); } }
}

/* v1.2d: lists over variables redraw when the variable changes: the drawn row is the template, cloned per row. */
const loops = new WeakMap<HTMLElement, { tpl: HTMLElement; empty: HTMLElement | null; sig: string }>();
function drawLoops() {
  for (const el of document.querySelectorAll<HTMLElement>("[data-each]")) {
    if (el.closest("[data-wn]")) continue;
    const id = el.dataset.each ?? "";
    const n = specs[id] ?? page.nodes[id];
    const src = n?.bind?.source;
    if (!n?.live && (!src || !/^(state\.|=)/.test(src))) continue;
    let st = loops.get(el);
    if (!st) { const tpl = el.querySelector<HTMLElement>(":scope > wren-row"); if (!tpl) continue; const t = tpl.cloneNode(true) as HTMLElement; t.removeAttribute("hidden"); st = { tpl: t, empty: el.querySelector<HTMLElement>(":scope > wren-empty"), sig: "" }; loops.set(el, st); }
    const rows = listRows(id);
    const sig = JSON.stringify(rows);
    if (sig === st.sig) continue;
    st.sig = sig;
    for (const r of el.querySelectorAll(":scope > wren-row")) r.remove();
    rows.forEach((item, index) => {
      const r = st!.tpl.cloneNode(true) as HTMLElement;
      for (const x of r.querySelectorAll<HTMLElement>("[data-wid]")) { const m = node(x); for (const [k, b] of Object.entries(m?.bind ?? {})) if (b) applyBind(x, k, bindValue(b, item, index)); }
      for (const w of r.querySelectorAll<HTMLElement>("wren-if[data-wif]")) w.hidden = !showRule(w.dataset.wif ?? "", item, index);
      r.dataset.row = String(index);
      el.insertBefore(r, st!.empty);
    });
    if (st.empty) st.empty.hidden = rows.length > 0;
  }
}
const rowBound = (v: unknown) => /\bitem\b|\bindex\b/.test(JSON.stringify(v ?? ""));
function refresh() {
  for (const fn of listeners) { try { fn(); } catch (e) { console.warn("[wren]", e); } }
  if (!engine) return;
  engine.setScreen(innerWidth, innerHeight);
  drawLoops();
  for (const el of document.querySelectorAll<HTMLElement>("wren-if[data-wif]")) {
    const n = page.nodes[el.dataset.wif ?? ""];
    if (!n?.visibleIf || rowBound(n.visibleIf)) continue;
    const form = el.closest("form"); const field = form ? JSON.stringify(Object.fromEntries(new FormData(form).entries())) : undefined;
    el.hidden = !engine.rules(JSON.stringify(n.visibleIf), n.visibleMatch ?? "all", undefined, field);
  }
  for (const el of document.querySelectorAll<HTMLElement>("[data-wid]")) {
    if (el.hasAttribute("data-wn")) continue; // the framework shows this one's values itself
    const n = node(el); if (!n?.bind) continue;
    for (const [k, b] of Object.entries(n.bind)) {
      if (!b || rowBound(b) || !(b.startsWith("state.") || b.startsWith("="))) continue;
      let v: unknown; try { v = JSON.parse(engine.formula(b.startsWith("=") ? b.slice(1) : b)); } catch { continue; }
      applyBind(el, k, v);
    }
  }
}

export interface WrenApp {
  /** Bring a drawn page to life; returns the clean-up for when it leaves the screen. */
  mount(root: HTMLElement, data: PageData): () => void;
  /** Run one of the project's actions by id. */
  run(actionId: string, event?: unknown): void;
  /** v1.1t: called whenever variables change (frameworks re-render what reads them). */
  onChange(fn: () => void): () => void;
  /** Does this layer's Show when pass (in a list row: for that row)? */
  show(id: string, item?: unknown, index?: number): boolean;
  /** A bound prop's current value as text. */
  value(id: string, key: string, item?: unknown, index?: number): string;
  /** The rows a list layer shows now. */
  rows(id: string): unknown[];
  /** "/blog/:slug" filled from a row. */
  route(pattern: string, item?: unknown): string;
}

/* ---------------------------------------------------------------- v1.1t framework bridge */
let specs: Record<string, NodeSpec> = {};
const listeners = new Set<() => void>();
const at = (item: unknown, index?: number) => (item === undefined ? undefined : JSON.stringify({ item, index: index ?? 0 }));
const textOf = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
function pathValue(b: string, item: unknown, index?: number): unknown {
  if (b === "index") return index ?? 0;
  if (b === "item") return item;
  if (b.startsWith("item.")) return b.slice(5).split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), item);
  return undefined;
}
function bindValue(b: string, item?: unknown, index?: number): unknown {
  if (!b.startsWith("=") && !b.startsWith("state.")) return pathValue(b, item, index);
  if (!engine) return undefined;
  try { return JSON.parse(engine.formula(b.startsWith("=") ? b.slice(1) : b, at(item, index))); } catch { return undefined; }
}
const showRule = (id: string, item?: unknown, index?: number) => {
  const n = specs[id] ?? page.nodes[id];
  if (!n?.visibleIf?.length) return true;
  if (!engine) return true;
  return engine.rules(JSON.stringify(n.visibleIf), n.visibleMatch ?? "all", at(item, index));
};
function listRows(id: string): unknown[] {
  const n = specs[id] ?? page.nodes[id];
  if (!n) return [];
  const src = n.bind?.source;
  let rows = n.rows ?? [];
  // v2.5b a list on a live Wren Database collection: the engine's copy once it's loaded (sorted, filtered, limited).
  if (n.live && engine) { const v = bindValue(`=data.${n.live}`); if (Array.isArray(v)) return v; }
  if (n.type === "layout.repeat" && src && engine && (src.startsWith("state.") || src.startsWith("="))) {
    const v = bindValue(src);
    rows = Array.isArray(v) ? v : [];
    const limit = Math.max(0, Math.round(num(n.props.limit, 0)));
    if (limit) rows = rows.slice(0, limit);
  }
  return rows;
}
const fill = (pattern: string, item: unknown) => pattern.replace(/:([A-Za-z_][\w]*)/g, (_m, k: string) => encodeURIComponent(textOf((item as Record<string, unknown> | undefined)?.[k])));

let started = false;
/** One per site: the logic engine (variables live across pages) + the page-independent listeners. */
export function createWrenApp(o: { bundle?: string | null; navigate?: (to: string) => void; server?: boolean; nodes?: Record<string, NodeSpec> } = {}): WrenApp {
  nav = o.navigate;
  if (o.nodes) specs = { ...specs, ...o.nodes };
  if (o.server) page = { ...page, server: true };
  if (!started) {
    started = true;
    document.documentElement.classList.add("wren-js");
    startEngine(o.bundle);
    wire();
    document.addEventListener("wren:changed", refresh);
    // v1.2c: inputs bound to a variable (two-way) write it as you type / tick.
    const two = (e: Event) => {
      const el = e.target as HTMLInputElement;
      const host = el?.closest?.("[data-wid]") as HTMLElement | null;
      if (!host || host !== el || !engine) return;
      const n = node(host); const b = n?.bind?.checked ?? n?.bind?.value;
      if (!b || !b.startsWith("state.")) return;
      const key = b.slice(6).split(".")[0]!;
      const v = n!.bind!.checked ? el.checked : el.type === "number" || el.type === "range" ? Number(el.value) : el.value;
      engine.input(key, JSON.stringify(v));
      refresh();
    };
    // (first: a form's own refresh would otherwise put the old value back before the variable is written)
    document.addEventListener("input", two);
    document.addEventListener("change", two);
    document.addEventListener("input", (e) => { if ((e.target as Element).closest?.("form")) refresh(); });
    addEventListener("resize", () => refresh(), { passive: true });
  }
  return {
    mount(root, data) {
      page = o.server && !data.server ? { ...data, server: true } : data;
      const my = ++gen;
      for (const t of intervals) clearInterval(t);
      intervals = [];
      animateWidgets(root, my);
      const stopFx = startFx(document);
      refresh();
      // Page-load triggers run through the engine.
      for (const id of data.load ?? []) run(id);
      return () => { if (gen === my) { gen++; for (const t of intervals) clearInterval(t); intervals = []; } stopFx(); };
    },
    run: (id, ev) => run(id, ev),
    onChange: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    show: showRule,
    value: (id, key, item, index) => { const b = (specs[id] ?? page.nodes[id])?.bind?.[key]; return b ? textOf(bindValue(b, item, index)) : ""; },
    rows: listRows,
    route: (pattern, item) => fill(pattern, item),
  };
}
