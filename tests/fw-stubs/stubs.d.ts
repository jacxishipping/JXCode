// Minimal type stubs for checking Wren's Vue / Svelte / Angular exports offline (the real packages aren't here).
declare module "vue" {
  export interface Ref<T> { value: T }
  export function ref<T>(v: T): Ref<T>;
  export function ref<T>(v?: T): Ref<T | undefined>;
  export function onMounted(fn: () => void): void;
  export function onBeforeUnmount(fn: () => void): void;
  export function createApp(c: unknown): { use(p: unknown): { mount(sel: string): unknown } };
  export type DefineComponent<A, B, C> = { __a?: A; __b?: B; __c?: C };
}
declare module "vue-router" {
  export interface RouteLocation { path: string }
  export interface Router { push(to: string): Promise<unknown>; afterEach(fn: (to: RouteLocation) => void): void }
  export function createRouter(o: { history: unknown; routes: { path: string; component: () => Promise<unknown> }[]; scrollBehavior?: (to: RouteLocation, from: RouteLocation, saved: { top: number } | null) => unknown }): Router;
  export function createWebHistory(): unknown;
}
declare module "*.vue" { const c: unknown; export default c; }
declare module "*.svelte" { const c: import("svelte").Component; export default c; }
declare module "svelte" {
  export type Component = (...a: unknown[]) => unknown;
  export function mount(c: unknown, o: { target: Element }): unknown;
  export function onMount(fn: () => void | (() => void)): void;
}
declare module "svelte/store" {
  export interface Writable<T> { set(v: T): void; subscribe(fn: (v: T) => void): () => void }
  export function writable<T>(v: T): Writable<T>;
}
declare module "vite" { export function defineConfig(c: unknown): unknown }
declare module "@vitejs/plugin-vue" { export default function vue(o?: { template?: { compilerOptions?: { isCustomElement?: (tag: string) => boolean } } }): unknown }
declare module "@sveltejs/vite-plugin-svelte" { export function svelte(o?: unknown): unknown }
declare module "@angular/core" {
  export function Component(o: { selector: string; standalone?: boolean; template?: string; templateUrl?: string; imports?: unknown[]; encapsulation?: unknown; schemas?: unknown[]; host?: Record<string, string> }): ClassDecorator;
  export const CUSTOM_ELEMENTS_SCHEMA: unknown;
  export function Input(): PropertyDecorator;
  export enum ViewEncapsulation { Emulated = 0, None = 2, ShadowDom = 3 }
  export class ElementRef<T = unknown> { nativeElement: T }
  export interface AfterViewInit { ngAfterViewInit(): void }
  export interface OnDestroy { ngOnDestroy(): void }
  export function inject<T>(token: abstract new (...a: never[]) => T): T;
  export function inject<T>(token: unknown): T;
  export interface ApplicationConfig { providers: unknown[] }
  export function provideZoneChangeDetection(o?: { eventCoalescing?: boolean }): unknown;
  export interface WritableSignal<T> { (): T; set(v: T): void; update(fn: (v: T) => T): void }
  export function signal<T>(v: T): WritableSignal<T>;
}
declare module "@angular/router" {
  export interface Route { path?: string; pathMatch?: "full" | "prefix"; loadComponent?: () => Promise<unknown> }
  export type Routes = Route[];
  export class NavigationEnd { urlAfterRedirects: string }
  export class Router { events: { subscribe(fn: (e: unknown) => void): unknown }; navigateByUrl(url: string): Promise<boolean> }
  export const RouterOutlet: unknown;
  export function provideRouter(r: Routes, ...f: unknown[]): unknown;
  export function withInMemoryScrolling(o: { scrollPositionRestoration?: "top" | "enabled" | "disabled"; anchorScrolling?: "enabled" | "disabled" }): unknown;
}
declare module "@angular/platform-browser" { export function bootstrapApplication(c: unknown, cfg?: unknown): Promise<unknown> }

// Svelte 5 runes (the compiler provides them in .svelte / .svelte.ts files).
declare function $state<T>(v: T): T;
