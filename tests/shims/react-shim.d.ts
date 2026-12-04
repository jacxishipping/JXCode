// Minimal React typings so we can type-check generated apps without @types/react.
declare module "react" {
  export type ReactNode = any;
  export type ComponentType<P = {}> = (props: P) => any;
  export type SetState<T> = (v: T | ((prev: T) => T)) => void;
  export function useState<T>(init: T | (() => T)): [T, SetState<T>];
  export function useEffect(fn: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useLayoutEffect(fn: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useCallback<T extends (...a: any[]) => any>(fn: T, deps: readonly unknown[]): T;
  export function useMemo<T>(fn: () => T, deps: readonly unknown[]): T;
  export function useRef<T>(init: T): { current: T };
  export function useId(): string;
  export function useRef<T>(init: T | null): { current: T | null };
  export const Children: { toArray(c: ReactNode): any[]; count(c: ReactNode): number };
  export type CSSProperties = { [k: string]: string | number | undefined };
  export type ReactElement = any;
  export interface Context<T> { Provider: (props: { value: T; children?: ReactNode }) => any }
  export function createContext<T>(v: T): Context<T>;
  export function useContext<T>(c: Context<T>): T;
  export function createElement(type: any, props?: any, ...children: any[]): any;
  export interface MouseEvent<T = Element> { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; preventDefault(): void; currentTarget: T }
  export interface FormEvent<T = Element> { preventDefault(): void; currentTarget: T }
  export const StrictMode: (props: { children?: ReactNode }) => any;
  export const Fragment: (props: { children?: ReactNode }) => any;
}
declare module "react/jsx-runtime" {
  export const jsx: any; export const jsxs: any; export const Fragment: any;
  export namespace JSX {
    interface Element {}
    interface IntrinsicElements { [k: string]: any }
    interface IntrinsicAttributes { key?: string | number }
    interface ElementChildrenAttribute { children: {} }
  }
}
declare module "react-dom" {
  export function flushSync<T>(fn: () => T): T;
}
declare module "react-dom/client" {
  export function createRoot(el: Element): { render(n: any): void };
}
declare module "*.css" {}
