/**
 * v1.2h: stand-ins for Radix UI primitives (what shadcn/ui is built on) plus class-variance-authority + tailwind-merge,
 * so shadcn components (components/ui/*.tsx, kept as the app wrote them) run in the studio. The primitives keep Radix's
 * DOM contract: the same roles, aria-*, data-state / data-orientation / data-disabled attributes (shadcn's Tailwind
 * classes key off them), asChild through Slot, controlled + uncontrolled values, Escape + click-outside to dismiss.
 * Floating parts (popover, menus, tooltips, select) sit at fixed positions next to their trigger. The export keeps the
 * real packages.
 */
type R = typeof import("react");
type P = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ---------------------------------------------------------------- class helpers */
type ClassValue = unknown;
export function cx(...args: ClassValue[]): string {
  const out: string[] = [];
  for (const a of args) {
    if (!a) continue;
    if (typeof a === "string" || typeof a === "number") out.push(String(a));
    else if (Array.isArray(a)) { const s = cx(...a); if (s) out.push(s); }
    else if (typeof a === "object") for (const [k, v] of Object.entries(a as P)) if (v) out.push(k);
  }
  return out.join(" ");
}
/** class-variance-authority. */
export function cva(base?: ClassValue, config?: { variants?: Record<string, Record<string, ClassValue>>; defaultVariants?: Record<string, unknown>; compoundVariants?: P[] }) {
  return (props: P = {}) => {
    const out: ClassValue[] = [base];
    const pick: P = {};
    for (const [k, opts] of Object.entries(config?.variants ?? {})) {
      const raw = props[k] ?? config?.defaultVariants?.[k];
      const v = raw === true ? "true" : raw === false ? "false" : raw;
      pick[k] = v;
      if (v !== undefined && v !== null) out.push(opts[String(v)]);
    }
    for (const cv of config?.compoundVariants ?? []) {
      const { class: c1, className: c2, ...cond } = cv;
      if (Object.entries(cond).every(([k, v]) => (Array.isArray(v) ? v.includes(pick[k]) : pick[k] === v || String(pick[k]) === String(v)))) out.push(c1, c2);
    }
    out.push(props.class, props.className);
    return cx(...out);
  };
}
/** tailwind-merge: later utilities win over earlier ones in the same group (per variant prefix). */
const TW_SIZES = /^(xs|sm|base|md|lg|xl|\dxl|\[\d.*(px|rem|em)\])$/;
function twGroup(u: string): string {
  const neg = u.replace(/^-/, "");
  const m = /^([a-z]+(?:-[a-z]+)*?)(?:-(.+))?$/.exec(neg);
  if (!m) return neg;
  const [, head, rest = ""] = m;
  if (/^(block|inline|inline-block|inline-flex|flex|grid|inline-grid|hidden|contents|table|flow-root|list-item)$/.test(neg)) return "display";
  if (/^(static|fixed|absolute|relative|sticky)$/.test(neg)) return "position";
  if (/^(visible|invisible|collapse)$/.test(neg)) return "visibility";
  if (/^(italic|not-italic)$/.test(neg)) return "font-style";
  if (/^(underline|overline|line-through|no-underline)$/.test(neg)) return "decoration";
  if (/^(uppercase|lowercase|capitalize|normal-case)$/.test(neg)) return "transform-case";
  if (/^(truncate)$/.test(neg)) return "truncate";
  if (/^(grow|shrink)$/.test(neg)) return neg;
  const sides = /^(p|m)(x|y|t|r|b|l|s|e)?$/.exec(head!);
  if (sides) return `${sides[1]}${sides[2] ?? ""}`;
  if (head === "text") return /^(left|center|right|justify|start|end)$/.test(rest) ? "text-align" : TW_SIZES.test(rest) ? "text-size" : /^(wrap|nowrap|balance|pretty|ellipsis|clip)$/.test(rest) ? "text-wrap" : "text-color";
  if (head === "font") return /^(thin|extralight|light|normal|medium|semibold|bold|extrabold|black|\[\d+\])$/.test(rest) ? "font-weight" : "font-family";
  if (head === "border" || head === "border-x" || head === "border-y" || /^border-[trblse]$/.test(head!)) return /^(\d+|\[.*px\])?$/.test(rest) ? `${head}-width` : /^(solid|dashed|dotted|double|none|hidden)$/.test(rest) ? "border-style" : `${head}-color`;
  if (head === "rounded" || /^rounded-[a-z]{1,2}$/.test(head!) && !/^(sm|md|lg|xl|full|none)$/.test(head!.slice(8))) return head!;
  if (head === "shadow") return /^(sm|md|lg|xl|2xl|inner|none)?$/.test(rest) ? "shadow" : "shadow-color";
  if (head === "ring") return /^(\d+|inset)?$/.test(rest) ? "ring-width" : "ring-color";
  if (head === "outline") return /^(\d+)?$/.test(rest) ? "outline-width" : /^(none|dashed|dotted|double)$/.test(rest) ? "outline-style" : "outline-color";
  if (head === "bg") return /^(fixed|local|scroll)$/.test(rest) ? "bg-attach" : /^(cover|contain|auto)$/.test(rest) ? "bg-size" : /^(center|top|bottom|left|right)/.test(rest) ? "bg-pos" : /^(no-repeat|repeat)/.test(rest) ? "bg-repeat" : /^gradient/.test(rest) ? "bg-image" : "bg-color";
  if (head === "flex") return /^(row|col|row-reverse|col-reverse)$/.test(rest) ? "flex-dir" : /^(wrap|nowrap|wrap-reverse)$/.test(rest) ? "flex-wrap" : "flex";
  if (head === "inset" || /^(top|right|bottom|left|start|end)$/.test(head!)) return head!;
  if (/^(w|h|min-w|min-h|max-w|max-h|size|gap|gap-x|gap-y|space-x|space-y|z|opacity|leading|tracking|items|justify|self|content|place-items|place-content|grid-cols|grid-rows|col|row|order|basis|aspect|overflow|overflow-x|overflow-y|cursor|duration|ease|delay|transition|line-clamp|object|whitespace|break|select|pointer-events|translate-x|translate-y|scale|rotate|blur|fill|stroke)$/.test(head!)) return head!;
  return neg;
}
export function twMerge(...args: ClassValue[]): string {
  const list = cx(...args).split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i]!;
    const parts = c.split(":");
    const util = parts.pop()!.replace(/^!/, "");
    const key = `${parts.sort().join(":")}|${twGroup(util)}`;
    if (seen.has(key)) continue;
    // px-* after p-* keeps both; p-* after px-* removes px-* (tailwind-merge's conflict order).
    if (/\|p$|\|m$/.test(key)) for (const s of ["x", "y", "t", "r", "b", "l", "s", "e"]) seen.add(key + s);
    if (/\|p[xy]$|\|m[xy]$/.test(key)) for (const s of key.endsWith("x") ? ["l", "r", "s", "e"] : ["t", "b"]) seen.add(key.slice(0, -1) + s);
    seen.add(key);
    out.unshift(c);
  }
  return out.join(" ");
}

/* ---------------------------------------------------------------- shared plumbing */
const compose = (...fns: unknown[]) => (...a: unknown[]) => { for (const f of fns) if (typeof f === "function") (f as (...x: unknown[]) => void)(...a); };
const setRef = (ref: unknown, v: unknown) => { if (typeof ref === "function") ref(v); else if (ref && typeof ref === "object") (ref as { current: unknown }).current = v; };
const childRef = (el: { props?: P; ref?: unknown }) => el.props?.ref ?? (el as { ref?: unknown }).ref;

function radixKit(React: R) {
  const h = React.createElement;
  const fwd = (fn: (p: P, ref: unknown) => unknown, name: string) => Object.assign(React.forwardRef(fn as never), { displayName: name });
  /** Merge props onto the single child (Radix Slot). */
  const Slot = fwd(function Slot({ children, ...props }, ref) {
    const kids = React.Children.toArray(children as never) as unknown[];
    const slottable = kids.find((k) => React.isValidElement(k) && (k as { type: unknown }).type === Slottable) as { props: P } | undefined;
    const child = (slottable ? slottable.props.children : kids.length === 1 ? kids[0] : null) as { props: P; type: unknown } | null;
    if (!React.isValidElement(child)) return kids.length ? h(React.Fragment, null, ...(kids as never[])) : null;
    const cp = (child as { props: P }).props;
    const merged: P = { ...props, ...cp };
    for (const k of Object.keys(props)) {
      if (/^on[A-Z]/.test(k) && typeof cp[k] === "function" && typeof props[k] === "function") merged[k] = (...a: unknown[]) => { cp[k](...a); const e = a[0] as { defaultPrevented?: boolean } | undefined; if (!e?.defaultPrevented) props[k](...a); };
    }
    if (props.style || cp.style) merged.style = { ...props.style, ...cp.style };
    if (props.className || cp.className) merged.className = cx(props.className, cp.className);
    const cr = childRef(child as never);
    merged.ref = (el: unknown) => { setRef(ref, el); setRef(cr, el); };
    const inner = slottable ? kids.map((k) => (k === slottable ? (cp.children as never) : k)) : undefined;
    return React.cloneElement(child as never, merged, ...((inner ?? (cp.children === undefined ? [] : [cp.children])) as never[]));
  }, "Slot");
  function Slottable({ children }: { children?: unknown }) { return h(React.Fragment, null, children as never); }
  /** A primitive: its tag, or the child when asChild. */
  const prim = (tag: string, name: string, fixed: (p: P) => P = () => ({})) => fwd(function Prim({ asChild, ...p }, ref) { return h((asChild ? Slot : tag) as never, { ...fixed(p), ...p, ref }); }, name);
  const Primitive = new Proxy({} as P, { get: (t, k) => { if (typeof k !== "string") return undefined; if (!t[k]) t[k] = prim(k, `Primitive.${k}`); return t[k]; } });
  const state = (open: boolean) => (open ? "open" : "closed");
  /** Controlled or uncontrolled value. */
  function useValue<T>(value: T | undefined, def: T, onChange?: (v: T) => void): [T, (v: T) => void] {
    const [own, setOwn] = React.useState<T>(def);
    const cur = value !== undefined ? value : own;
    const ref = React.useRef(cur); ref.current = cur;
    const set = React.useCallback((v: T) => { if (Object.is(v, ref.current)) return; if (value === undefined) setOwn(v); onChange?.(v); }, [value, onChange]); // eslint-disable-line
    return [cur, set];
  }
  const useId = (React as { useId?: () => string }).useId ?? (() => React.useMemo(() => `r${Math.random().toString(36).slice(2, 8)}`, []));

  /* ------------------------------------------------ disclosure (dialog, popover, menus, tooltip, collapsible) */
  interface Disc { open: boolean; setOpen: (v: boolean) => void; anchor: { current: HTMLElement | null }; id: string; kind: string; modal: boolean; dir?: string }
  const DiscCtx = React.createContext<Disc | null>(null);
  const useDisc = () => React.useContext(DiscCtx) ?? { open: false, setOpen: () => {}, anchor: { current: null }, id: "x", kind: "", modal: false };
  const Root = (kind: string, defOpen = false) => function Root(p: P) {
    const [open, setOpen] = useValue<boolean>(p.open, p.defaultOpen ?? defOpen, p.onOpenChange);
    const anchor = React.useRef<HTMLElement | null>(null);
    const id = useId();
    const v = React.useMemo(() => ({ open, setOpen, anchor, id, kind, modal: p.modal !== false }), [open, setOpen, id]); // eslint-disable-line
    const body = h(DiscCtx.Provider, { value: v }, p.children as never);
    return kind === "collapsible" ? h(prim("div", "Collapsible"), { "data-state": state(open), ...(p.disabled ? { "data-disabled": "" } : {}), className: p.className, style: p.style, asChild: p.asChild }, body) : body;
  };
  const Trigger = (name: string, hover = false) => fwd(function Trigger({ asChild, onClick, onPointerEnter, onPointerLeave, onFocus, onBlur, onContextMenu, ...p }, ref) {
    const d = useDisc();
    const ctxMenu = d.kind === "context";
    const t = React.useRef<number | null>(null);
    const hoverOpen = () => { if (t.current) clearTimeout(t.current); t.current = window.setTimeout(() => d.setOpen(true), d.kind === "tooltip" ? 300 : 500); };
    const hoverClose = () => { if (t.current) clearTimeout(t.current); t.current = window.setTimeout(() => d.setOpen(false), 120); };
    const evts: P = hover
      ? { onPointerEnter: compose(onPointerEnter, hoverOpen), onPointerLeave: compose(onPointerLeave, hoverClose), onFocus: compose(onFocus, () => d.setOpen(true)), onBlur: compose(onBlur, () => d.setOpen(false)), onClick }
      : ctxMenu ? { onContextMenu: (e: { preventDefault: () => void; clientX: number; clientY: number }) => { onContextMenu?.(e); e.preventDefault(); (d.anchor as P).point = { x: e.clientX, y: e.clientY }; d.setOpen(true); }, onClick }
      : { onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented && !p.disabled) d.setOpen(!d.open); } };
    const aria: P = d.kind === "tooltip" || d.kind === "hovercard" ? { "aria-describedby": d.open ? `${d.id}-c` : undefined } : ctxMenu ? {} : { "aria-haspopup": d.kind === "dialog" || d.kind === "alertdialog" ? "dialog" : d.kind === "menu" ? "menu" : d.kind === "popover" ? "dialog" : undefined, "aria-expanded": d.open, "aria-controls": d.open ? `${d.id}-c` : undefined };
    return h((asChild ? Slot : ctxMenu ? "span" : "button") as never, { ...(asChild || ctxMenu ? {} : { type: "button" }), ...aria, "data-state": d.kind === "tooltip" ? (d.open ? "delayed-open" : "closed") : state(d.open), ...p, ...evts, ref: (el: HTMLElement | null) => { if (el) d.anchor.current = el; setRef(ref, el); } });
  }, name);
  /** Close on Escape + a press outside (content + anchor count as inside). */
  function useDismiss(el: { current: HTMLElement | null }, d: Disc, on: boolean, opts: { outside?: boolean; onEscape?: (e: KeyboardEvent) => void; onOutside?: (e: Event) => void } = {}) {
    React.useEffect(() => {
      if (!on) return;
      const doc = el.current?.ownerDocument ?? document;
      const key = (e: KeyboardEvent) => { if (e.key !== "Escape") return; opts.onEscape?.(e); if (!e.defaultPrevented) d.setOpen(false); };
      const down = (e: Event) => { const t = e.target as Node; if (el.current?.contains(t) || d.anchor.current?.contains(t)) return; opts.onOutside?.(e); if (!e.defaultPrevented && opts.outside !== false) d.setOpen(false); };
      doc.addEventListener("keydown", key); const tm = setTimeout(() => doc.addEventListener("pointerdown", down), 0);
      return () => { doc.removeEventListener("keydown", key); clearTimeout(tm); doc.removeEventListener("pointerdown", down); };
    }, [on]); // eslint-disable-line
  }
  /** Fixed position next to the anchor (side / align / sideOffset), flipped when it would leave the viewport. */
  function useFloat(el: { current: HTMLElement | null }, d: Disc, on: boolean, side = "bottom", align = "center", offset = 0): P {
    const [pos, setPos] = React.useState<P>({ position: "fixed", top: 0, left: 0, visibility: "hidden" });
    React.useLayoutEffect(() => {
      if (!on) return;
      const place = () => {
        const a = d.anchor.current, c = el.current;
        if (!c) return;
        const win = c.ownerDocument.defaultView ?? window;
        const pt = (d.anchor as P).point as { x: number; y: number } | undefined;
        const r = d.kind === "context" && pt ? { top: pt.y, bottom: pt.y, left: pt.x, right: pt.x, width: 0, height: 0 } : a?.getBoundingClientRect() ?? { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
        const w = c.offsetWidth, ht = c.offsetHeight;
        let s = side;
        if (s === "bottom" && r.bottom + offset + ht > win.innerHeight && r.top - offset - ht > 0) s = "top";
        if (s === "top" && r.top - offset - ht < 0) s = "bottom";
        let top = s === "bottom" ? r.bottom + offset : s === "top" ? r.top - offset - ht : r.top;
        let left = s === "right" ? r.right + offset : s === "left" ? r.left - offset - w : r.left;
        if (s === "top" || s === "bottom") left = d.kind === "context" ? r.left : align === "start" ? r.left : align === "end" ? r.right - w : r.left + r.width / 2 - w / 2;
        else top = align === "start" ? r.top : align === "end" ? r.bottom - ht : r.top + r.height / 2 - ht / 2;
        left = Math.max(4, Math.min(left, win.innerWidth - w - 4)); top = Math.max(4, top);
        setPos({ position: "fixed", top, left, zIndex: 50, "--radix-popper-anchor-width": `${r.width}px`, "--radix-select-trigger-width": `${r.width}px`, "--radix-popover-trigger-width": `${r.width}px`, "--radix-dropdown-menu-trigger-width": `${r.width}px`, "--radix-popper-available-height": `${win.innerHeight - r.bottom - 8}px`, "--radix-select-content-available-height": `${win.innerHeight - r.bottom - 8}px`, _side: s });
      };
      place();
      const win = el.current?.ownerDocument.defaultView ?? window;
      win.addEventListener("resize", place); win.addEventListener("scroll", place, true);
      return () => { win.removeEventListener("resize", place); win.removeEventListener("scroll", place, true); };
    }, [on, side, align, offset]); // eslint-disable-line
    return pos;
  }
  const Portal = function Portal({ children }: P) { return h(React.Fragment, null, children as never); };
  const Overlay = (name: string) => fwd(function Overlay({ asChild, forceMount, ...p }, ref) { const d = useDisc(); if (!d.open && !forceMount) return null; return h((asChild ? Slot : "div") as never, { "data-state": state(d.open), "data-wren-overlay": "", style: { pointerEvents: "auto", ...p.style }, ...p, ref, onClick: compose(p.onClick, (e: { target: unknown; currentTarget: unknown }) => { if (e.target === e.currentTarget && d.kind === "dialog") d.setOpen(false); }) }); }, name);
  const Content = (name: string, floating: boolean, role: string) => fwd(function Content({ asChild, forceMount, side, align, sideOffset = 0, alignOffset: _ao, avoidCollisions: _ac, collisionPadding: _cp, sticky: _st, hideWhenDetached: _hw, onEscapeKeyDown, onPointerDownOutside, onInteractOutside, onOpenAutoFocus: _oa, onCloseAutoFocus: _ca, onFocusOutside: _fo, loop: _lp, position: _pos, ...p }, ref) {
    const d = useDisc();
    const el = React.useRef<HTMLElement | null>(null);
    useDismiss(el, d, d.open, { outside: d.kind !== "alertdialog", onEscape: onEscapeKeyDown, onOutside: compose(onPointerDownOutside, onInteractOutside) as never });
    const pos = useFloat(el, d, d.open && floating, side ?? (d.kind === "tooltip" ? "top" : "bottom"), align ?? (d.kind === "menu" || d.kind === "context" ? "start" : "center"), sideOffset);
    React.useEffect(() => { if (d.open && (d.kind === "dialog" || d.kind === "alertdialog")) { const f = el.current?.querySelector<HTMLElement>("[autofocus],input,button:not([data-wren-close]),[tabindex]"); f?.focus?.({ preventScroll: true }); } }, [d.open]); // eslint-disable-line
    if (!d.open && !forceMount) return null;
    const { _side, ...float } = pos;
    const s = floating ? { ...float, ...p.style } : p.style;
    const roleAttrs: P = role === "dialog" ? { role: d.kind === "alertdialog" ? "alertdialog" : "dialog", "aria-modal": d.modal || undefined, "aria-labelledby": `${d.id}-t`, "aria-describedby": `${d.id}-d` } : role ? { role } : {};
    return h((asChild ? Slot : "div") as never, { id: `${d.id}-c`, tabIndex: -1, ...roleAttrs, "data-state": d.kind === "tooltip" ? "delayed-open" : state(d.open), ...(floating ? { "data-side": _side, "data-align": align ?? "center" } : {}), ...p, style: s, ref: (x: HTMLElement | null) => { el.current = x; setRef(ref, x); }, ...(d.kind === "tooltip" || d.kind === "hovercard" ? { onPointerEnter: () => d.setOpen(true), onPointerLeave: () => d.setOpen(false) } : {}) });
  }, name);
  const Title = (tag: string, suffix: string) => fwd(function Title({ asChild, ...p }, ref) { const d = useDisc(); return h((asChild ? Slot : tag) as never, { id: `${d.id}-${suffix}`, ...p, ref }); }, "Title");
  const Close = (name: string) => fwd(function Close({ asChild, onClick, ...p }, ref) { const d = useDisc(); return h((asChild ? Slot : "button") as never, { ...(asChild ? {} : { type: "button" }), "data-wren-close": "", ...p, ref, onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented) d.setOpen(false); } }); }, name);
  const Arrow = function Arrow() { return null; };

  /* dialogs */
  const dialog = (kind: string) => ({ Root: Root(kind), Trigger: Trigger(`${kind}.Trigger`), Portal, Overlay: Overlay(`${kind}.Overlay`), Content: Content(`${kind}.Content`, false, "dialog"), Title: Title("h2", "t"), Description: Title("p", "d"), Close: Close(`${kind}.Close`), Action: Close(`${kind}.Action`), Cancel: Close(`${kind}.Cancel`) });
  const popover = { Root: Root("popover"), Trigger: Trigger("Popover.Trigger"), Anchor: fwd(function Anchor({ asChild, ...p }, ref) { const d = useDisc(); return h((asChild ? Slot : "div") as never, { ...p, ref: (el: HTMLElement | null) => { d.anchor.current = el; setRef(ref, el); } }); }, "Popover.Anchor"), Portal, Content: Content("Popover.Content", true, "dialog"), Close: Close("Popover.Close"), Arrow };
  const tooltipKit = (kind: string) => ({ Provider: Portal, Root: Root(kind), Trigger: Trigger(`${kind}.Trigger`, true), Portal, Content: Content(`${kind}.Content`, true, kind === "tooltip" ? "tooltip" : ""), Arrow });

  /* menus */
  const MenuCtx = React.createContext<{ value?: string; set?: (v: string) => void }>({});
  const item = (name: string, role = "menuitem") => fwd(function Item({ asChild, onSelect, onClick, disabled, textValue: _tv, inset: _in, checked, onCheckedChange, value, ...p }, ref) {
    const d = useDisc();
    const radio = React.useContext(MenuCtx);
    const isRadio = role === "menuitemradio", on = isRadio ? radio.value === value : !!checked;
    const pick = (e: { defaultPrevented?: boolean; preventDefault: () => void }) => {
      onClick?.(e); if (disabled) return;
      const ev = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      onSelect?.(ev);
      if (role === "menuitemcheckbox") onCheckedChange?.(!checked);
      if (isRadio) radio.set?.(value);
      if (!ev.defaultPrevented) d.setOpen(false);
    };
    const [hl, setHl] = React.useState(false);
    return h((asChild ? Slot : "div") as never, { role, tabIndex: disabled ? undefined : -1, ...(role !== "menuitem" ? { "aria-checked": on, "data-state": on ? "checked" : "unchecked" } : {}), ...(disabled ? { "data-disabled": "", "aria-disabled": true } : {}), ...(hl ? { "data-highlighted": "" } : {}), ...p, ref, onClick: pick, onPointerEnter: compose(p.onPointerEnter, () => setHl(true)), onPointerLeave: compose(p.onPointerLeave, () => setHl(false)), onKeyDown: compose(p.onKeyDown, (e: { key: string; preventDefault: () => void }) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(e as never); } }) });
  }, name);
  const ItemIndicator = function ItemIndicator({ children, forceMount: _f, ...p }: P) { return h("span", p, children as never); };
  const MenuRadioGroup = function RadioGroup({ value, onValueChange, children, ...p }: P) { return h(MenuCtx.Provider, { value: { value, set: onValueChange } }, h("div", { role: "group", ...p }, children as never)); };
  const menu = (kind: "menu" | "context") => ({
    Root: Root(kind), Trigger: Trigger(kind === "menu" ? "DropdownMenu.Trigger" : "ContextMenu.Trigger"), Portal, Content: Content("Menu.Content", true, "menu"),
    Item: item("Menu.Item"), CheckboxItem: item("Menu.CheckboxItem", "menuitemcheckbox"), RadioItem: item("Menu.RadioItem", "menuitemradio"), RadioGroup: MenuRadioGroup, ItemIndicator,
    Label: prim("div", "Menu.Label"), Separator: prim("div", "Menu.Separator", () => ({ role: "separator", "aria-orientation": "horizontal" })), Group: prim("div", "Menu.Group", () => ({ role: "group" })), Arrow,
    Sub: function Sub({ children }: P) { return h(React.Fragment, null, children as never); }, SubTrigger: item("Menu.SubTrigger"), SubContent: prim("div", "Menu.SubContent", () => ({ role: "menu" })),
  });

  /* tabs */
  const TabsCtx = React.createContext<{ value?: string; set: (v: string) => void; orientation: string; id: string }>({ set: () => {}, orientation: "horizontal", id: "t" });
  const tabs = {
    Root: fwd(function Tabs({ asChild, value, defaultValue, onValueChange, orientation = "horizontal", activationMode: _am, dir: _d, ...p }, ref) { const [v, set] = useValue<string | undefined>(value, defaultValue, onValueChange); const id = useId(); return h(TabsCtx.Provider, { value: { value: v, set: set as never, orientation, id } }, h((asChild ? Slot : "div") as never, { "data-orientation": orientation, dir: "ltr", ...p, ref })); }, "Tabs"),
    List: fwd(function TabsList({ asChild, loop: _l, ...p }, ref) { const t = React.useContext(TabsCtx); return h((asChild ? Slot : "div") as never, { role: "tablist", "aria-orientation": t.orientation, "data-orientation": t.orientation, tabIndex: 0, ...p, ref }); }, "TabsList"),
    Trigger: fwd(function TabsTrigger({ asChild, value, disabled, onClick, ...p }, ref) { const t = React.useContext(TabsCtx); const on = t.value === value; return h((asChild ? Slot : "button") as never, { type: "button", role: "tab", "aria-selected": on, "aria-controls": `${t.id}-c-${value}`, id: `${t.id}-t-${value}`, "data-state": on ? "active" : "inactive", "data-orientation": t.orientation, tabIndex: on ? 0 : -1, ...(disabled ? { disabled: true, "data-disabled": "" } : {}), ...p, ref, onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented && !disabled) t.set(value); } }); }, "TabsTrigger"),
    Content: fwd(function TabsContent({ asChild, value, forceMount, ...p }, ref) { const t = React.useContext(TabsCtx); const on = t.value === value; if (!on && !forceMount) return null; return h((asChild ? Slot : "div") as never, { role: "tabpanel", "data-state": on ? "active" : "inactive", "data-orientation": t.orientation, "aria-labelledby": `${t.id}-t-${value}`, id: `${t.id}-c-${value}`, tabIndex: 0, hidden: !on, ...p, ref }); }, "TabsContent"),
  };

  /* accordion */
  const AccCtx = React.createContext<{ open: (v: string) => boolean; toggle: (v: string) => void; orientation: string; disabled?: boolean }>({ open: () => false, toggle: () => {}, orientation: "vertical" });
  const AccItemCtx = React.createContext<{ value: string; open: boolean; disabled?: boolean; id: string }>({ value: "", open: false, id: "a" });
  const accordion = {
    Root: fwd(function Accordion({ asChild, type = "single", value, defaultValue, onValueChange, collapsible, disabled, orientation = "vertical", dir: _d, ...p }, ref) {
      const multi = type === "multiple";
      const [v, set] = useValue<unknown>(value, defaultValue ?? (multi ? [] : ""), onValueChange);
      const list = multi ? ((v as string[]) ?? []) : v ? [v as string] : [];
      const toggle = (x: string) => { if (multi) set(list.includes(x) ? list.filter((y) => y !== x) : [...list, x]); else set(list.includes(x) ? (collapsible ? "" : x) : x); };
      return h(AccCtx.Provider, { value: { open: (x) => list.includes(x), toggle, orientation, disabled } }, h((asChild ? Slot : "div") as never, { "data-orientation": orientation, ...p, ref }));
    }, "Accordion"),
    Item: fwd(function AccordionItem({ asChild, value, disabled, ...p }, ref) { const a = React.useContext(AccCtx); const open = a.open(value); const id = useId(); return h(AccItemCtx.Provider, { value: { value, open, disabled: disabled || a.disabled, id } }, h((asChild ? Slot : "div") as never, { "data-state": state(open), "data-orientation": a.orientation, ...(disabled ? { "data-disabled": "" } : {}), ...p, ref })); }, "AccordionItem"),
    Header: fwd(function AccordionHeader({ asChild, ...p }, ref) { const i = React.useContext(AccItemCtx); return h((asChild ? Slot : "h3") as never, { "data-state": state(i.open), "data-orientation": "vertical", ...p, ref }); }, "AccordionHeader"),
    Trigger: fwd(function AccordionTrigger({ asChild, onClick, ...p }, ref) { const a = React.useContext(AccCtx); const i = React.useContext(AccItemCtx); return h((asChild ? Slot : "button") as never, { type: "button", "aria-expanded": i.open, "aria-controls": `${i.id}-c`, id: `${i.id}-t`, "data-state": state(i.open), "data-orientation": "vertical", ...(i.disabled ? { disabled: true, "data-disabled": "" } : {}), ...p, ref, onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented && !i.disabled) a.toggle(i.value); } }); }, "AccordionTrigger"),
    Content: fwd(function AccordionContent({ asChild, forceMount, ...p }, ref) { const i = React.useContext(AccItemCtx); if (!i.open && !forceMount) return null; return h((asChild ? Slot : "div") as never, { role: "region", id: `${i.id}-c`, "aria-labelledby": `${i.id}-t`, "data-state": state(i.open), "data-orientation": "vertical", ...p, style: { "--radix-accordion-content-height": "auto", "--radix-collapsible-content-height": "auto", ...p.style }, ref }); }, "AccordionContent"),
  };
  const collapsible = {
    Root: Root("collapsible"), Trigger: Trigger("Collapsible.Trigger"),
    Content: fwd(function CollapsibleContent({ asChild, forceMount, ...p }, ref) { const d = useDisc(); if (!d.open && !forceMount) return null; return h((asChild ? Slot : "div") as never, { id: `${d.id}-c`, "data-state": state(d.open), ...p, style: { "--radix-collapsible-content-height": "auto", ...p.style }, ref }); }, "CollapsibleContent"),
  };

  /* form controls */
  const CheckCtx = React.createContext<{ checked: boolean | "indeterminate" }>({ checked: false });
  const checkbox = {
    Root: fwd(function Checkbox({ asChild, checked, defaultChecked, onCheckedChange, disabled, required, name, value = "on", onClick, ...p }, ref) {
      const [v, set] = useValue<boolean | "indeterminate">(checked, defaultChecked ?? false, onCheckedChange);
      const st = v === "indeterminate" ? "indeterminate" : v ? "checked" : "unchecked";
      return h(CheckCtx.Provider, { value: { checked: v } }, h((asChild ? Slot : "button") as never, { type: "button", role: "checkbox", "aria-checked": v === "indeterminate" ? "mixed" : !!v, "aria-required": required, "data-state": st, value, ...(disabled ? { disabled: true, "data-disabled": "" } : {}), ...p, ref, onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented && !disabled) set(v === "indeterminate" ? true : !v); } }), name ? h("input", { type: "checkbox", "aria-hidden": true, tabIndex: -1, name, value, checked: !!v && v !== "indeterminate", readOnly: true, style: { position: "absolute", pointerEvents: "none", opacity: 0, margin: 0, width: 1, height: 1 } }) : null);
    }, "Checkbox"),
    Indicator: fwd(function CheckboxIndicator({ asChild, forceMount, ...p }, ref) { const c = React.useContext(CheckCtx); if (!c.checked && !forceMount) return null; return h((asChild ? Slot : "span") as never, { "data-state": c.checked === "indeterminate" ? "indeterminate" : c.checked ? "checked" : "unchecked", style: { pointerEvents: "none", ...p.style }, ...p, ref }); }, "CheckboxIndicator"),
  };
  const SwitchCtx = React.createContext(false);
  const switchKit = {
    Root: fwd(function Switch({ asChild, checked, defaultChecked, onCheckedChange, disabled, required, name: _n, value = "on", onClick, ...p }, ref) { const [v, set] = useValue<boolean>(checked, defaultChecked ?? false, onCheckedChange); return h(SwitchCtx.Provider, { value: v }, h((asChild ? Slot : "button") as never, { type: "button", role: "switch", "aria-checked": v, "aria-required": required, "data-state": v ? "checked" : "unchecked", value, ...(disabled ? { disabled: true, "data-disabled": "" } : {}), ...p, ref, onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented && !disabled) set(!v); } })); }, "Switch"),
    Thumb: fwd(function SwitchThumb({ asChild, ...p }, ref) { const v = React.useContext(SwitchCtx); return h((asChild ? Slot : "span") as never, { "data-state": v ? "checked" : "unchecked", ...p, ref }); }, "SwitchThumb"),
  };
  const RadioCtx = React.createContext<{ value?: string; set: (v: string) => void; disabled?: boolean; name?: string }>({ set: () => {} });
  const RadioItemCtx = React.createContext(false);
  const radio = {
    Root: fwd(function RadioGroup({ asChild, value, defaultValue, onValueChange, disabled, name, orientation, required, loop: _l, dir: _d, ...p }, ref) { const [v, set] = useValue<string | undefined>(value, defaultValue, onValueChange); return h(RadioCtx.Provider, { value: { value: v, set: set as never, disabled, name } }, h((asChild ? Slot : "div") as never, { role: "radiogroup", "aria-required": required, "aria-orientation": orientation, ...(disabled ? { "data-disabled": "" } : {}), dir: "ltr", ...p, ref })); }, "RadioGroup"),
    Item: fwd(function RadioGroupItem({ asChild, value, disabled, onClick, ...p }, ref) { const g = React.useContext(RadioCtx); const on = g.value === value; const off = disabled || g.disabled; return h(RadioItemCtx.Provider, { value: on }, h((asChild ? Slot : "button") as never, { type: "button", role: "radio", "aria-checked": on, "data-state": on ? "checked" : "unchecked", value, ...(off ? { disabled: true, "data-disabled": "" } : {}), ...p, ref, onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented && !off) g.set(value); } })); }, "RadioGroupItem"),
    Indicator: fwd(function RadioGroupIndicator({ asChild, forceMount, ...p }, ref) { const on = React.useContext(RadioItemCtx); if (!on && !forceMount) return null; return h((asChild ? Slot : "span") as never, { "data-state": on ? "checked" : "unchecked", ...p, ref }); }, "RadioGroupIndicator"),
  };
  const toggle = { Root: fwd(function Toggle({ asChild, pressed, defaultPressed, onPressedChange, disabled, onClick, ...p }, ref) { const [v, set] = useValue<boolean>(pressed, defaultPressed ?? false, onPressedChange); return h((asChild ? Slot : "button") as never, { type: "button", "aria-pressed": v, "data-state": v ? "on" : "off", ...(disabled ? { disabled: true, "data-disabled": "" } : {}), ...p, ref, onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented && !disabled) set(!v); } }); }, "Toggle") };
  const TGCtx = React.createContext<{ on: (v: string) => boolean; toggle: (v: string) => void; type: string }>({ on: () => false, toggle: () => {}, type: "single" });
  const toggleGroup = {
    Root: fwd(function ToggleGroup({ asChild, type = "single", value, defaultValue, onValueChange, disabled: _d, rovingFocus: _r, loop: _l, orientation, dir: _dir, ...p }, ref) { const multi = type === "multiple"; const [v, set] = useValue<unknown>(value, defaultValue ?? (multi ? [] : ""), onValueChange); const list = multi ? ((v as string[]) ?? []) : v ? [v as string] : []; return h(TGCtx.Provider, { value: { type, on: (x) => list.includes(x), toggle: (x) => set(multi ? (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]) : list.includes(x) ? "" : x) } }, h((asChild ? Slot : "div") as never, { role: "group", dir: "ltr", "data-orientation": orientation, ...p, ref })); }, "ToggleGroup"),
    Item: fwd(function ToggleGroupItem({ asChild, value, disabled, onClick, ...p }, ref) { const g = React.useContext(TGCtx); const on = g.on(value); return h((asChild ? Slot : "button") as never, { type: "button", ...(g.type === "single" ? { role: "radio", "aria-checked": on } : { "aria-pressed": on }), "data-state": on ? "on" : "off", ...(disabled ? { disabled: true, "data-disabled": "" } : {}), ...p, ref, onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented && !disabled) g.toggle(value); } }); }, "ToggleGroupItem"),
  };
  const label = { Root: prim("label", "Label") };
  const separator = { Root: fwd(function Separator({ asChild, decorative, orientation = "horizontal", ...p }, ref) { return h((asChild ? Slot : "div") as never, { ...(decorative ? { role: "none" } : { role: "separator", "aria-orientation": orientation === "vertical" ? "vertical" : undefined }), "data-orientation": orientation, ...p, ref }); }, "Separator") };
  const AvCtx = React.createContext<{ status: string; set: (s: string) => void }>({ status: "idle", set: () => {} });
  const avatar = {
    Root: fwd(function Avatar({ asChild, ...p }, ref) { const [status, set] = React.useState("idle"); return h(AvCtx.Provider, { value: { status, set } }, h((asChild ? Slot : "span") as never, { ...p, ref })); }, "Avatar"),
    Image: fwd(function AvatarImage({ asChild: _a, src, onLoadingStatusChange, ...p }, ref) { const a = React.useContext(AvCtx); React.useEffect(() => { if (!src) { a.set("error"); return; } a.set("loading"); const img = new Image(); img.onload = () => { a.set("loaded"); onLoadingStatusChange?.("loaded"); }; img.onerror = () => { a.set("error"); onLoadingStatusChange?.("error"); }; img.src = src; }, [src]); return a.status === "loaded" ? h("img", { src, ...p, ref }) : null; }, "AvatarImage"), // eslint-disable-line
    Fallback: fwd(function AvatarFallback({ asChild, delayMs: _d, ...p }, ref) { const a = React.useContext(AvCtx); return a.status === "loaded" ? null : h((asChild ? Slot : "span") as never, { ...p, ref }); }, "AvatarFallback"),
  };
  const progress = {
    Root: fwd(function Progress({ asChild, value, max = 100, getValueLabel: _g, ...p }, ref) { const st = value === null || value === undefined ? "indeterminate" : value >= max ? "complete" : "loading"; return h((asChild ? Slot : "div") as never, { role: "progressbar", "aria-valuemax": max, "aria-valuemin": 0, "aria-valuenow": value ?? undefined, "data-state": st, "data-value": value ?? undefined, "data-max": max, ...p, ref }); }, "Progress"),
    Indicator: prim("div", "ProgressIndicator"),
  };
  const SliderCtx = React.createContext<{ values: number[]; min: number; max: number; orientation: string }>({ values: [0], min: 0, max: 100, orientation: "horizontal" });
  const pct = (v: number, min: number, max: number) => ((v - min) / (max - min || 1)) * 100;
  const slider = {
    Root: fwd(function Slider({ asChild, value, defaultValue, onValueChange, onValueCommit, min = 0, max = 100, step = 1, disabled, orientation = "horizontal", inverted: _i, name: _n, minStepsBetweenThumbs: _m, dir: _d, ...p }, ref) {
      const [vals, set] = useValue<number[]>(value, defaultValue ?? [min], onValueChange);
      const el = React.useRef<HTMLElement | null>(null);
      const at = (clientX: number, clientY: number) => { const r = el.current!.getBoundingClientRect(); const f = orientation === "vertical" ? 1 - (clientY - r.top) / (r.height || 1) : (clientX - r.left) / (r.width || 1); const raw = min + Math.max(0, Math.min(1, f)) * (max - min); return Math.round(raw / step) * step; };
      const move = (x: number, y: number) => { const v = at(x, y); const i = vals.length === 1 ? 0 : vals.reduce((best, cur, j) => (Math.abs(cur - v) < Math.abs(vals[best]! - v) ? j : best), 0); const next = [...vals]; next[i] = v; next.sort((a, b) => a - b); set(next); return next; };
      return h(SliderCtx.Provider, { value: { values: vals, min, max, orientation } }, h((asChild ? Slot : "span") as never, { dir: "ltr", "data-orientation": orientation, ...(disabled ? { "data-disabled": "", "aria-disabled": true } : {}), ...p, style: { "--radix-slider-thumb-transform": "translateX(-50%)", ...p.style }, ref: (x: HTMLElement | null) => { el.current = x; setRef(ref, x); },
        onPointerDown: (e: PointerEvent & { currentTarget: HTMLElement }) => { if (disabled) return; let last = move(e.clientX, e.clientY); const doc = e.currentTarget.ownerDocument; const mv = (ev: PointerEvent) => { last = move(ev.clientX, ev.clientY); }; const up = () => { doc.removeEventListener("pointermove", mv); doc.removeEventListener("pointerup", up); onValueCommit?.(last); }; doc.addEventListener("pointermove", mv); doc.addEventListener("pointerup", up); },
        onKeyDown: (e: { key: string; preventDefault: () => void }) => { const d = /Right|Up/.test(e.key) ? step : /Left|Down/.test(e.key) ? -step : 0; if (!d || disabled) return; e.preventDefault(); set(vals.map((v) => Math.max(min, Math.min(max, v + d)))); } }));
    }, "Slider"),
    Track: prim("span", "SliderTrack", () => ({ "data-orientation": "horizontal" })),
    Range: fwd(function SliderRange({ asChild, ...p }, ref) { const s = React.useContext(SliderCtx); const lo = s.values.length > 1 ? pct(Math.min(...s.values), s.min, s.max) : 0, hi = pct(Math.max(...s.values), s.min, s.max); return h((asChild ? Slot : "span") as never, { "data-orientation": s.orientation, ...p, style: { position: "absolute", left: `${lo}%`, right: `${100 - hi}%`, ...p.style }, ref }); }, "SliderRange"),
    Thumb: fwd(function SliderThumb({ asChild, index, ...p }, ref) { const s = React.useContext(SliderCtx); const holder = React.useRef<HTMLElement | null>(null); const i = index ?? (() => { const parent = holder.current?.parentElement?.parentElement; const all = parent ? Array.from(parent.querySelectorAll("[role=slider]")) : []; const k = all.indexOf(holder.current?.firstElementChild as Element); return k < 0 ? 0 : k; })(); const v = s.values[i] ?? s.values[0] ?? 0; return h("span", { ref: holder, style: { position: "absolute", left: `${pct(v, s.min, s.max)}%`, transform: "var(--radix-slider-thumb-transform)" } }, h((asChild ? Slot : "span") as never, { role: "slider", tabIndex: 0, "aria-valuemin": s.min, "aria-valuemax": s.max, "aria-valuenow": v, "aria-orientation": s.orientation, "data-orientation": s.orientation, ...p, ref })); }, "SliderThumb"),
  };
  const scrollArea = {
    Root: fwd(function ScrollArea({ asChild, type: _t, scrollHideDelay: _s, dir: _d, ...p }, ref) { return h((asChild ? Slot : "div") as never, { dir: "ltr", ...p, style: { position: "relative", "--radix-scroll-area-corner-width": "0px", "--radix-scroll-area-corner-height": "0px", ...p.style }, ref }); }, "ScrollArea"),
    Viewport: fwd(function ScrollAreaViewport({ asChild, children, ...p }, ref) { return h((asChild ? Slot : "div") as never, { "data-radix-scroll-area-viewport": "", ...p, style: { overflowX: "hidden", overflowY: "auto", ...p.style }, ref }, h("div", { style: { minWidth: "100%", display: "table" } }, children as never)); }, "ScrollAreaViewport"),
    Scrollbar: () => null, ScrollAreaScrollbar: () => null, Thumb: () => null, ScrollAreaThumb: () => null, Corner: () => null,
  };

  /* select */
  const SelCtx = React.createContext<{ value?: string; set: (v: string) => void; labels: Map<string, unknown>; bump: () => void; placeholderShown: boolean; disabled?: boolean }>({ set: () => {}, labels: new Map(), bump: () => {}, placeholderShown: true });
  const SelItemCtx = React.createContext<{ value: string; on: boolean }>({ value: "", on: false });
  const select = {
    Root: function Select({ value, defaultValue, onValueChange, open, defaultOpen, onOpenChange, disabled, name, required, children }: P) {
      const [v, set] = useValue<string | undefined>(value, defaultValue, onValueChange);
      const [o, setO] = useValue<boolean>(open, defaultOpen ?? false, onOpenChange);
      const anchor = React.useRef<HTMLElement | null>(null);
      const id = useId();
      const labels = React.useRef(new Map<string, unknown>()).current;
      const [, tick] = React.useState(0);
      const disc = React.useMemo(() => ({ open: o, setOpen: setO, anchor, id, kind: "select", modal: false }), [o, setO, id]);
      return h(DiscCtx.Provider, { value: disc }, h(SelCtx.Provider, { value: { value: v, set: (x: string) => { set(x); setO(false); }, labels, bump: () => tick((n) => n + 1), placeholderShown: v === undefined || v === "", disabled } }, children as never, name ? h("select", { "aria-hidden": true, tabIndex: -1, name, value: v ?? "", required, disabled, onChange: () => {}, style: { position: "absolute", opacity: 0, pointerEvents: "none", width: 1, height: 1 } }, h("option", { value: v ?? "" })) : null));
    },
    Trigger: fwd(function SelectTrigger({ asChild, onClick, ...p }, ref) { const d = useDisc(); const s = React.useContext(SelCtx); return h((asChild ? Slot : "button") as never, { type: "button", role: "combobox", "aria-controls": `${d.id}-c`, "aria-expanded": d.open, "aria-autocomplete": "none", dir: "ltr", "data-state": state(d.open), ...(s.disabled ? { disabled: true, "data-disabled": "" } : {}), ...(s.placeholderShown ? { "data-placeholder": "" } : {}), ...p, ref: (el: HTMLElement | null) => { if (el) d.anchor.current = el; setRef(ref, el); }, onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented && !s.disabled) d.setOpen(!d.open); } }); }, "SelectTrigger"),
    Value: fwd(function SelectValue({ asChild, placeholder, children, ...p }, ref) { const s = React.useContext(SelCtx); const shown = children ?? (s.value !== undefined && s.value !== "" ? s.labels.get(s.value) ?? s.value : placeholder); return h((asChild ? Slot : "span") as never, { style: { pointerEvents: "none" }, ...p, ref }, shown as never); }, "SelectValue"),
    Icon: fwd(function SelectIcon({ asChild, children, ...p }, ref) { return h((asChild ? Slot : "span") as never, { "aria-hidden": true, ...p, ref }, (children ?? "▼") as never); }, "SelectIcon"),
    Portal,
    Content: fwd(function SelectContent({ asChild, position: _p, side, align, sideOffset = 4, onEscapeKeyDown, onPointerDownOutside, onCloseAutoFocus: _c, ...p }, ref) {
      const d = useDisc();
      const el = React.useRef<HTMLElement | null>(null);
      useDismiss(el, d, d.open, { onEscape: onEscapeKeyDown, onOutside: onPointerDownOutside });
      const pos = useFloat(el, d, d.open, side ?? "bottom", align ?? "start", sideOffset);
      const { _side, ...float } = pos;
      // Closed, it still renders (hidden) so the trigger can show the chosen item's text.
      return h((asChild ? Slot : "div") as never, { id: `${d.id}-c`, role: "listbox", "data-state": state(d.open), "data-side": _side, dir: "ltr", ...p, style: d.open ? { ...float, ...p.style } : { display: "none" }, ref: (x: HTMLElement | null) => { el.current = x; setRef(ref, x); } });
    }, "SelectContent"),
    Viewport: prim("div", "SelectViewport", () => ({ role: "presentation" })),
    Item: fwd(function SelectItem({ asChild, value, disabled, textValue: _t, onClick, ...p }, ref) { const s = React.useContext(SelCtx); const on = s.value === value; const [hl, setHl] = React.useState(false); return h(SelItemCtx.Provider, { value: { value, on } }, h((asChild ? Slot : "div") as never, { role: "option", "aria-selected": on && hl, "data-state": on ? "checked" : "unchecked", tabIndex: disabled ? undefined : -1, ...(hl ? { "data-highlighted": "" } : {}), ...(disabled ? { "data-disabled": "", "aria-disabled": true } : {}), ...p, ref, onPointerEnter: () => setHl(true), onPointerLeave: () => setHl(false), onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented && !disabled) s.set(value); } })); }, "SelectItem"),
    ItemText: fwd(function SelectItemText({ asChild, children, ...p }, ref) { const s = React.useContext(SelCtx); const it = React.useContext(SelItemCtx); React.useLayoutEffect(() => { const had = s.labels.get(it.value); s.labels.set(it.value, children); if (had === undefined && s.value === it.value) s.bump(); }); return h((asChild ? Slot : "span") as never, { ...p, ref }, children as never); }, "SelectItemText"),
    ItemIndicator: fwd(function SelectItemIndicator({ asChild, ...p }, ref) { const it = React.useContext(SelItemCtx); return it.on ? h((asChild ? Slot : "span") as never, { "aria-hidden": true, ...p, ref }) : null; }, "SelectItemIndicator"),
    Group: prim("div", "SelectGroup", () => ({ role: "group" })), Label: prim("div", "SelectLabel"), Separator: prim("div", "SelectSeparator", () => ({ "aria-hidden": true })),
    ScrollUpButton: () => null, ScrollDownButton: () => null, Arrow,
  };

  /* navigation menu */
  const NavCtx = React.createContext<{ value: string; set: (v: string) => void }>({ value: "", set: () => {} });
  const NavItemCtx = React.createContext("");
  const navigation = {
    Root: fwd(function NavigationMenu({ asChild, value, defaultValue, onValueChange, delayDuration: _d, skipDelayDuration: _s, orientation = "horizontal", dir: _dir, ...p }, ref) { const [v, set] = useValue<string>(value, defaultValue ?? "", onValueChange); return h(NavCtx.Provider, { value: { value: v, set } }, h((asChild ? Slot : "nav") as never, { "aria-label": "Main", "data-orientation": orientation, dir: "ltr", ...p, ref })); }, "NavigationMenu"),
    List: fwd(function NavigationMenuList({ asChild, ...p }, ref) { return h("div", { style: { position: "relative" } }, h((asChild ? Slot : "ul") as never, { "data-orientation": "horizontal", ...p, ref })); }, "NavigationMenuList"),
    Item: fwd(function NavigationMenuItem({ asChild, value, ...p }, ref) { const id = useId(); return h(NavItemCtx.Provider, { value: value ?? id }, h((asChild ? Slot : "li") as never, { ...p, ref })); }, "NavigationMenuItem"),
    Trigger: fwd(function NavigationMenuTrigger({ asChild, onClick, ...p }, ref) { const n = React.useContext(NavCtx); const v = React.useContext(NavItemCtx); const on = n.value === v; return h((asChild ? Slot : "button") as never, { type: "button", "data-state": state(on), "aria-expanded": on, ...p, ref, onClick: (e: { defaultPrevented?: boolean }) => { onClick?.(e); if (!e.defaultPrevented) n.set(on ? "" : v); } }); }, "NavigationMenuTrigger"),
    Content: fwd(function NavigationMenuContent({ asChild, forceMount, ...p }, ref) { const n = React.useContext(NavCtx); const v = React.useContext(NavItemCtx); const on = n.value === v; if (!on && !forceMount) return null; return h((asChild ? Slot : "div") as never, { "data-state": state(on), ...p, style: { position: "absolute", zIndex: 50, ...p.style }, ref }); }, "NavigationMenuContent"),
    Link: fwd(function NavigationMenuLink({ asChild, active, onSelect: _o, ...p }, ref) { return h((asChild ? Slot : "a") as never, { ...(active ? { "data-active": "", "aria-current": "page" } : {}), ...p, ref }); }, "NavigationMenuLink"),
    Viewport: () => null, Indicator: () => null, Sub: function Sub({ children }: P) { return h(React.Fragment, null, children as never); },
  };
  const visuallyHidden = { Root: prim("span", "VisuallyHidden", () => ({ style: { position: "absolute", border: 0, width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap", wordWrap: "normal" } })) };
  const aspect = { Root: fwd(function AspectRatio({ ratio = 1, style, children, ...p }, ref) { return h("div", { style: { position: "relative", width: "100%", paddingBottom: `${100 / ratio}%` }, "data-radix-aspect-ratio-wrapper": "" }, h("div", { ...p, ref, style: { ...style, position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } }, children as never)); }, "AspectRatio") };
  const toast = {
    Provider: Portal, Viewport: prim("ol", "ToastViewport", () => ({ tabIndex: -1 })),
    Root: fwd(function Toast({ asChild, open, defaultOpen = true, onOpenChange, duration: _d, type: _t, forceMount, ...p }, ref) { const [o, set] = useValue<boolean>(open, defaultOpen, onOpenChange); const anchor = React.useRef<HTMLElement | null>(null); const disc = React.useMemo(() => ({ open: o, setOpen: set, anchor, id: "toast", kind: "toast", modal: false }), [o, set]); if (!o && !forceMount) return null; return h(DiscCtx.Provider, { value: disc }, h((asChild ? Slot : "li") as never, { role: "status", "aria-live": "off", "data-state": state(o), "data-swipe-direction": "right", tabIndex: 0, ...p, ref })); }, "Toast"),
    Title: prim("div", "ToastTitle"), Description: prim("div", "ToastDescription"), Action: Close("ToastAction"), Close: Close("ToastClose"),
  };
  const form = { Root: prim("form", "Form"), Field: prim("div", "FormField"), Label: prim("label", "FormLabel"), Control: prim("input", "FormControl"), Message: prim("span", "FormMessage"), Submit: prim("button", "FormSubmit", () => ({ type: "submit" })) };
  const menubar = { ...menu("menu"), Root: prim("div", "Menubar", () => ({ role: "menubar" })), Menu: Root("menu") };

  return { Slot, Slottable, Primitive, dialog: dialog("dialog"), alertDialog: dialog("alertdialog"), popover, tooltip: tooltipKit("tooltip"), hoverCard: tooltipKit("hovercard"), dropdown: menu("menu"), context: menu("context"), menubar, tabs, accordion, collapsible, checkbox, switchKit, radio, toggle, toggleGroup, label, separator, avatar, progress, slider, scrollArea, select, navigation, visuallyHidden, aspect, toast, form, portal: { Root: Portal } };
}

/** Each package's parts + the Name / NamePart aliases Radix also exports (Dialog, DialogTrigger, …). */
const PKG: Record<string, [keyof ReturnType<typeof radixKit>, string]> = {
  dialog: ["dialog", "Dialog"], "alert-dialog": ["alertDialog", "AlertDialog"], popover: ["popover", "Popover"], tooltip: ["tooltip", "Tooltip"], "hover-card": ["hoverCard", "HoverCard"],
  "dropdown-menu": ["dropdown", "DropdownMenu"], "context-menu": ["context", "ContextMenu"], menubar: ["menubar", "Menubar"], tabs: ["tabs", "Tabs"], accordion: ["accordion", "Accordion"], collapsible: ["collapsible", "Collapsible"],
  checkbox: ["checkbox", "Checkbox"], switch: ["switchKit", "Switch"], "radio-group": ["radio", "RadioGroup"], toggle: ["toggle", "Toggle"], "toggle-group": ["toggleGroup", "ToggleGroup"], label: ["label", "Label"],
  separator: ["separator", "Separator"], avatar: ["avatar", "Avatar"], progress: ["progress", "Progress"], slider: ["slider", "Slider"], "scroll-area": ["scrollArea", "ScrollArea"], select: ["select", "Select"],
  "navigation-menu": ["navigation", "NavigationMenu"], "visually-hidden": ["visuallyHidden", "VisuallyHidden"], "aspect-ratio": ["aspect", "AspectRatio"], toast: ["toast", "Toast"], form: ["form", "Form"], portal: ["portal", "Portal"],
};
const kits = new WeakMap<object, ReturnType<typeof radixKit>>();
const kitFor = (React: R) => { let k = kits.get(React); if (!k) { k = radixKit(React); kits.set(React, k); } return k; };
function pkgExports(k: ReturnType<typeof radixKit>, part: keyof ReturnType<typeof radixKit>, Name: string): P {
  const parts = k[part] as P;
  const out: P = { ...parts };
  for (const [key, v] of Object.entries(parts)) out[key === "Root" ? Name : `${Name}${key}`] = v;
  if (Name === "Switch") out.Switch = parts.Root;
  return out;
}
export const RADIX_SPECS = /^(@radix-ui\/react-[a-z-]+|radix-ui|class-variance-authority|tailwind-merge|cmdk|vaul|sonner)$/;
/** The stand-in for a Radix / shadcn helper package (null = none). */
export function radixShim(spec: string, React: R): unknown {
  if (spec === "class-variance-authority") return { cva, cx, default: cva };
  if (spec === "tailwind-merge") return { twMerge, twJoin: cx, extendTailwindMerge: () => twMerge, default: twMerge };
  const k = kitFor(React);
  if (spec === "radix-ui") {
    const out: P = { Slot: { Root: k.Slot, Slot: k.Slot, Slottable: k.Slottable }, Primitive: k.Primitive };
    for (const [, [part, Name]] of Object.entries(PKG)) out[Name] = k[part];
    return out;
  }
  if (spec === "sonner") return { Toaster: () => null, toast: Object.assign((m: unknown) => console.info("[toast]", m), { success: (m: unknown) => console.info("[toast]", m), error: (m: unknown) => console.info("[toast]", m), info: (m: unknown) => console.info("[toast]", m), promise: () => {}, dismiss: () => {} }) };
  if (spec === "vaul") { const d = pkgExports(k, "dialog", "Drawer"); return { Drawer: { ...k.dialog, NestedRoot: k.dialog.Root, Handle: () => null }, ...d }; }
  if (spec === "cmdk") return cmdkKit(React);
  const name = spec.replace("@radix-ui/react-", "");
  if (name === "slot") return { Slot: k.Slot, Slottable: k.Slottable, Root: k.Slot, createSlot: () => k.Slot };
  if (name === "primitive") return { Primitive: k.Primitive, dispatchDiscreteCustomEvent: () => {} };
  if (name === "icons") return null;
  const hit = PKG[name];
  if (hit) return pkgExports(k, hit[0], hit[1]);
  // Anything else from Radix: plain primitives so the app still draws.
  return new Proxy({}, { get: (_t, key) => (typeof key === "string" && key !== "__esModule" && key !== "then" && key !== "default" ? k.Primitive.div : undefined) });
}
/** cmdk (shadcn's Command): a filtered list. */
function cmdkKit(React: R) {
  const h = React.createElement;
  const Ctx = React.createContext<{ q: string; setQ: (s: string) => void }>({ q: "", setQ: () => {} });
  const Command = Object.assign(React.forwardRef(function Command({ children, shouldFilter: _s, filter: _f, value: _v, onValueChange: _o, loop: _l, label: _lb, ...p }: P, ref) { const [q, setQ] = React.useState(""); return h(Ctx.Provider, { value: { q, setQ } }, h("div", { "cmdk-root": "", ...p, ref }, children as never)); } as never), {} as P);
  const Input = React.forwardRef(function CommandInput({ value, onValueChange, ...p }: P, ref) { const c = React.useContext(Ctx); return h("input", { "cmdk-input": "", role: "combobox", ...p, ref, value: value ?? c.q, onChange: (e: { target: { value: string } }) => { c.setQ(e.target.value); onValueChange?.(e.target.value); } }); } as never);
  const Item = React.forwardRef(function CommandItem({ value, onSelect, children, keywords, disabled, ...p }: P, ref) { const c = React.useContext(Ctx); const text = `${value ?? ""} ${typeof children === "string" ? children : ""} ${(keywords ?? []).join(" ")}`.toLowerCase(); if (c.q && !text.includes(c.q.toLowerCase())) return null; return h("div", { "cmdk-item": "", role: "option", ...(disabled ? { "data-disabled": "true", "aria-disabled": true } : {}), ...p, ref, onClick: () => onSelect?.(value ?? (typeof children === "string" ? children : "")) }, children as never); } as never);
  const pass = (attr: string, role?: string) => React.forwardRef(function Part({ heading, children, ...p }: P, ref) { return h("div", { [attr]: "", role, ...p, ref }, heading ? h("div", { "cmdk-group-heading": "" }, heading as never) : null, children as never); } as never);
  const Empty = function CommandEmpty(_p: P) { return null; };
  Object.assign(Command, { Input, Item, List: pass("cmdk-list", "listbox"), Group: pass("cmdk-group", "group"), Separator: pass("cmdk-separator", "separator"), Empty, Loading: () => null, Dialog: Command });
  return { Command, default: Command, CommandInput: Input, CommandItem: Item, useCommandState: () => undefined };
}
