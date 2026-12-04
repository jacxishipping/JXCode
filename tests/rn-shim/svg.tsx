// react-native-svg for the DOM shim: real SVG elements, and toDataURL via a canvas.
import { createElement, forwardRef, useImperativeHandle, useRef } from "react";
export { SvgXml } from "./expo.tsx";
const Svg = forwardRef(({ width, height, children, style: _s, color, ...rest }: any, ref: any) => {
  const el = useRef<SVGSVGElement | null>(null);
  useImperativeHandle(ref, () => ({ toDataURL(cb: (b64: string) => void) { const x = new XMLSerializer().serializeToString(el.current!); (window as any).__sigSvg = x; cb(btoa(unescape(encodeURIComponent(x)))); } }));
  return createElement("svg", { ...rest, ref: el, xmlns: "http://www.w3.org/2000/svg", width, height, style: { display: "block", color } }, children);
});
export default Svg;
export const Path = ({ d, stroke, strokeWidth, fill }: any) => createElement("path", { d, stroke, strokeWidth, fill, strokeLinecap: "round", strokeLinejoin: "round" });

// v2.6c the rest of react-native-svg, as plain SVG elements (the DOM adapter maps imported <svg> markup onto these).
const el = (tag: string) => ({ children, style: _s, ...rest }: any) => createElement(tag, rest, children);
export const Circle = el("circle"), Rect = el("rect"), G = el("g"), Line = el("line"), Polyline = el("polyline"), Polygon = el("polygon"), Ellipse = el("ellipse"), Defs = el("defs"), LinearGradient = el("linearGradient"), RadialGradient = el("radialGradient"), Stop = el("stop"), Text = el("text");
