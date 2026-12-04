// Test-only Expo shims (router, image, svg, fonts, players, storage).
import { createElement, useEffect, useState } from "react";
import { View, flatten } from "./react-native";

type Route = { pattern: string; comp: any };
const w = window as any;
const routes = (): Route[] => w.__routes ?? [];
const listeners = new Set<() => void>();
export const router = { push(href: string) { (w.__pushes ??= []).push(href); w.__path = href; history.pushState(null, "", "#" + href); listeners.forEach((f) => f()); }, back() { history.back(); }, replace(href: string) { (w.__replaces ??= []).push(href); router.push(href); } };
w.__router = router;
function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split("/").filter(Boolean), b = path.split("?")[0]!.split("/").filter(Boolean);
  if (a.length !== b.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) { if (a[i]!.startsWith(":")) out[a[i]!.slice(1)] = decodeURIComponent(b[i]!); else if (a[i] !== b[i]) return null; }
  return out;
}
function current() { const path = w.__path ?? "/"; for (const r of routes()) { const m = match(r.pattern, path); if (m) return { r, m }; } return null; }
export function Stack() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((x) => x + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  const hit = current();
  w.__params = hit?.m ?? {};
  return hit ? createElement(hit.r.comp, { key: w.__path }) : createElement("div", { "data-404": 1 }, "404");
}
Stack.Screen = (_: any) => null;
export function usePathname() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((x) => x + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  return (w.__path ?? "/").split("?")[0];
}
export const useSafeAreaInsets = () => ({ top: 47, bottom: 34, left: 0, right: 0 });
export const useLocalSearchParams = () => w.__params ?? {};
export const Link = ({ href, children }: any) => createElement("a", { onClick: () => router.push(href) }, children);
export const Image = ({ source, style, accessibilityLabel }: any) => createElement("img", { src: typeof source === "number" ? "" : source?.uri, alt: accessibilityLabel ?? "", style: { ...flatten(style), objectFit: "cover", display: "block" } });
export const SafeAreaView = (p: any) => View(p);
export const SvgXml = ({ xml, width, height }: any) => createElement("div", { "data-svg": 1, style: { width: typeof width === "number" ? width + "px" : width, height: typeof height === "number" ? height + "px" : height }, dangerouslySetInnerHTML: { __html: xml } });
export const useFonts = () => [true, null];
export const StatusBar = () => null;
export const useVideoPlayer = () => ({ loop: false, muted: false, play() {}, pause() {} });
export const VideoView = () => createElement("div", { "data-video": 1, style: { background: "#000", width: "100%", height: "100%" } });
export const useAudioPlayer = () => ({ play() {}, pause() {} });
export const useAudioPlayerStatus = () => ({ playing: false, currentTime: 0, duration: 0 });
export const WebView = ({ source, onMessage }: any) => { useEffect(() => { const f = (e: MessageEvent) => { if (typeof e.data === "string" && e.data.includes("wrenHeight")) onMessage?.({ nativeEvent: { data: e.data } }); }; window.addEventListener("message", f); return () => window.removeEventListener("message", f); }, [onMessage]); return createElement("div", { "data-webview": source?.uri ?? "html" }); };
export default function LottieView() { return createElement("div", { "data-lottie": 1 }); }
export const setStringAsync = async (s: string) => { w.__clip = s; return true; };
export const AsyncStorage = { getItem: async (k: string) => localStorage.getItem(k), setItem: async (k: string, v: string) => localStorage.setItem(k, v), multiGet: async (ks: string[]) => ks.map((k) => [k, localStorage.getItem(k)]), removeItem: async (k: string) => localStorage.removeItem(k) };
// expo-web-browser: the test decides what the payment page hands back (window.__payReturn).
export const openAuthSessionAsync = async (url: string, redirect: string) => { w.__payOpened = { url, redirect }; (w.__browser ??= []).push({ url, redirect }); const back = typeof w.__authReturn === "function" ? w.__authReturn(url, redirect) : w.__payReturn; return back ? { type: "success", url: back } : { type: "cancel" }; };
export const getRandomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
export const openBrowserAsync = async (url: string) => { w.__payOpened = { url }; return { type: "opened" }; };
// expo-crypto
export const CryptoDigestAlgorithm = { SHA256: "SHA-256" };
export const digestStringAsync = async (_alg: string, s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
