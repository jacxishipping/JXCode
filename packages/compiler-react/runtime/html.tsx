import { createElement, type ReactNode } from "react";

/**
 * Any element by tag name with any attributes: custom elements (<model-viewer>), attributes React's
 * types don't list, CSS custom properties in style. Plain tags with known attributes are written as JSX.
 */
export function El({ tag, attrs, children, ...rest }: { tag: string; attrs?: Record<string, unknown>; children?: ReactNode; [prop: string]: unknown }) {
  return createElement(tag, { ...attrs, ...rest }, children);
}
