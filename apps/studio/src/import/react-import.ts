import { Parser, type Node as AcornNode } from "acorn";
import jsx from "acorn-jsx";
import { createNode, createProject, htmlTreeToNodes, newId, type Action, type CodeComponent, type CodeProp, type ComponentDef, type Collection, type ComponentProp, type Condition, type Field, type HtmlTree, type ImportReport, type Node, type Project, type StateVar, type Step } from "../../../../packages/core/src/index.ts";
import { BASE_CSS as WREN_BASE_CSS } from "../../../../packages/compiler-react/src/blocks.ts";
import { stripTypes } from "../../../../packages/compiler-react/src/strip-types.ts";
import { cssModuleMap, isAssetFile, isStyleFile, loadModuleComponent, resolveModule, scopeCssModule } from "../code/jsx.ts";
import { ICON_PATHS } from "../../../../packages/core/src/icons.ts";
import { lucideName, scopeCss, STYLED_SHEET } from "../code/libs.ts";
import { shimFor } from "../code/shims.ts";
import * as ReactNS from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { compileTailwind, tailwindCandidates, tailwindTheme } from "./tailwind.ts";

/**
 * v1.2a React import, round one. Any React code in (pasted, a zip, a GitHub repo), an editable project out, with
 * nothing dropped:
 *   - a Wren export (builder.project.json / wren.project.json inside) comes back as the identical project;
 *   - routes (React Router <Route> + route objects, Next.js pages/ + app/) become pages;
 *   - components whose markup is static (props allowed) become Wren layers, reused ones Wren components with
 *     text / image / link props; HTML keeps every tag + attribute, inline styles become the layer's CSS;
 *   - everything else (state, effects, handlers, libraries) stays the code it was: a code component that runs
 *     the original module, with the local files it imports kept as written;
 *   - global CSS goes into the site stylesheet, public/ + imported images into Assets, npm packages into the
 *     exported package.json; every file + component is accounted for in the import report.
 */
const JSXParser = Parser.extend(jsx());
type N = AcornNode & Record<string, any>;

export interface ImportInput { files: Record<string, Uint8Array>; name: string; source: string }
export interface ImportAsset { path: string; bytes: Uint8Array; mime: string; ref: string }
export interface ImportResult { project: Project; report: ImportReport; assets: ImportAsset[] }

const dec = new TextDecoder();
const SKIP_DIR = /(^|\/)(node_modules|dist|build|out|\.git|\.next|\.vercel|\.turbo|coverage|\.cache)\//;
const SOURCE = /\.(tsx|ts|jsx|js|mjs)$/;
const CONFIG = /(^|\/)(vite|next|webpack|rollup|babel|postcss|tailwind|eslint|prettier|jest|vitest|playwright|svelte|astro)\.config\.|\.d\.ts$|(^|\/)(setupTests|reportWebVitals|serviceWorker)\./;
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", wav: "audio/wav", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf" };
const mimeOf = (p: string) => MIME[p.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";

/** Drop the zip's top folder ("my-app/src/App.tsx" → "src/App.tsx") + build output. */
export function normalizeFiles(files: Record<string, Uint8Array>): Record<string, Uint8Array> {
  const keys = Object.keys(files).filter((k) => !k.endsWith("/") && !SKIP_DIR.test(`/${k}`) && !/(^|\/)(\.DS_Store|__MACOSX)/.test(k));
  const tops = new Set(keys.map((k) => k.split("/")[0]));
  const strip = tops.size === 1 && keys.every((k) => k.includes("/")) ? `${[...tops][0]}/` : "";
  return Object.fromEntries(keys.map((k) => [k.slice(strip.length), files[k]!]));
}

/* ------------------------------------------------------------------ modules + components */
interface Mod { path: string; text: string; js: string; ast: N | null; error?: string; imports: Map<string, { from: string; name: string }> }
interface Comp { key: string; name: string; mod: Mod; fn: N; exportName: string | null; params: N[] }

function parseModule(path: string, text: string): Mod {
  const mod: Mod = { path, text, js: text, ast: null, imports: new Map() };
  try {
    mod.js = /\.(tsx?|mts|cts)$/.test(path) ? stripTypes(text, { jsx: path.endsWith("x") }) : text;
    mod.ast = JSXParser.parse(mod.js, { ecmaVersion: "latest", sourceType: "module", allowHashBang: true, allowReturnOutsideFunction: false }) as N;
  } catch (e) { mod.error = (e as Error).message; return mod; }
  unchain(mod.ast);
  for (const st of mod.ast.body as N[]) {
    if (st.type !== "ImportDeclaration") continue;
    for (const sp of st.specifiers as N[]) mod.imports.set(sp.local.name, { from: String(st.source.value), name: sp.type === "ImportDefaultSpecifier" ? "default" : sp.type === "ImportNamespaceSpecifier" ? "*" : String(sp.imported.name ?? sp.imported.value) });
  }
  return mod;
}

/* ------------------------------------------------------------------ v1.2i library snapshots */
const SNAP_LIB = (from: string): "mui" | "chakra" | "recharts" | "mui-icons" | "chakra-icons" | null =>
  /^@mui\/icons-material|^@material-ui\/icons/.test(from) ? "mui-icons" : /^@mui\/material|^@material-ui\/core/.test(from) ? "mui" : /^@chakra-ui\/icons/.test(from) ? "chakra-icons" : /^@chakra-ui\/react/.test(from) ? "chakra" : from === "recharts" ? "recharts" : null;
const SNAP_OK: Record<string, RegExp> = {
  mui: /^(Slider|RadioGroup|Radio|FormLabel|Box|Container|Stack|Grid|Grid2|Typography|Button|IconButton|Fab|Paper|Card|CardContent|CardActions|CardActionArea|CardMedia|CardHeader|Divider|AppBar|Toolbar|Link|Chip|Avatar|AvatarGroup|Badge|List|ListItem|ListItemButton|ListItemText|ListItemIcon|ListItemAvatar|ListSubheader|Alert|AlertTitle|Skeleton|CircularProgress|LinearProgress|Table|TableHead|TableBody|TableFooter|TableRow|TableCell|TableContainer|Breadcrumbs|SvgIcon|ButtonGroup|TextField|InputBase|OutlinedInput|FilledInput|Input|InputAdornment|Select|NativeSelect|MenuItem|FormControl|InputLabel|FormLabel|FormHelperText|FormGroup|FormControlLabel|Checkbox|Switch|Dialog|DialogTitle|DialogContent|DialogContentText|DialogActions|Modal|Drawer|SwipeableDrawer|Backdrop|Tabs|Tab|Accordion|AccordionSummary|AccordionDetails|AccordionActions)$/,
  chakra: /^(RadioGroup|Radio|Box|Flex|Stack|HStack|VStack|Center|AbsoluteCenter|Square|Circle|Spacer|Container|SimpleGrid|Grid|GridItem|Wrap|WrapItem|Heading|Text|Link|LinkBox|LinkOverlay|Button|IconButton|ButtonGroup|Badge|Tag|TagLabel|Avatar|AvatarGroup|Divider|Separator|Image|Img|Card|CardHeader|CardBody|CardFooter|Spinner|Alert|AlertIcon|AlertTitle|AlertDescription|Code|Kbd|Mark|List|UnorderedList|OrderedList|ListItem|ListIcon|Stat|StatLabel|StatNumber|StatHelpText|StatGroup|StatArrow|Progress|Skeleton|SkeletonText|SkeletonCircle|VisuallyHidden|Icon|Input|Textarea|Select|NativeSelect|InputGroup|InputLeftElement|InputRightElement|InputLeftAddon|InputRightAddon|FormControl|FormLabel|FormHelperText|FormErrorMessage|Field|Checkbox|Switch|Modal|ModalOverlay|ModalContent|ModalHeader|ModalBody|ModalFooter|ModalCloseButton|Drawer|DrawerOverlay|DrawerContent|DrawerHeader|DrawerBody|DrawerFooter|DrawerCloseButton|AlertDialog|AlertDialogOverlay|AlertDialogContent|AlertDialogHeader|AlertDialogBody|AlertDialogFooter|Dialog|DialogOverlay|DialogContent|DialogHeader|DialogBody|DialogFooter|Tabs|TabList|Tab|TabPanels|TabPanel|TabIndicator|Accordion|AccordionItem|AccordionButton|AccordionPanel|AccordionIcon)$/,
  recharts: /^(ResponsiveContainer|LineChart|BarChart|AreaChart|PieChart|ComposedChart|ScatterChart)$/,
  kit: /^[A-Z]/,
  "mui-icons": /./, "chakra-icons": /./,
};
/**
 * v1.2n: the app's own UI kit (shadcn/ui-style files in components/ui, or any local file built on Radix / cva / vaul /
 * cmdk): its components are drawn by their real code (with Wren's Radix + cva stand-ins) and come in as layers, like MUI.
 */
let KIT_FILES: Record<string, string> | null = null;
const KIT_SRC = /from\s+["'](@radix-ui\/|radix-ui["']|class-variance-authority|vaul|cmdk)/;
function kitPath(modPath: string, from: string): string | null {
  if (!KIT_FILES || !/^[.@~/]/.test(from)) return null;
  const p = resolveModule(KIT_FILES, modPath, from);
  if (!p || !/\.(tsx|jsx|ts|js)$/.test(p)) return null;
  return /(^|\/)components\/ui\//.test(p) || KIT_SRC.test(KIT_FILES[p] ?? "") ? p : null;
}
/** How many components of each library came in as layers (for the import report). */
export const SNAPPED = new Map<string, number>();
const LIB_LABEL: Record<string, string> = { kit: "UI kit (components/ui)", mui: "MUI", "mui-icons": "MUI icons", chakra: "Chakra UI", "chakra-icons": "Chakra icons", recharts: "Recharts" };
/** v1.2j: library fields + overlays that still come in as layers (two-way bound fields, dialogs shown by a variable). */
const FIELD_CHECK = /^(Checkbox|Switch)$/;
const FIELD_VALUE = /^(TextField|InputBase|OutlinedInput|FilledInput|Input|Select|NativeSelect|Textarea|Slider)$/;
const OVERLAY = /^(Dialog|Modal|Drawer|SwipeableDrawer|AlertDialog)$/;
/** v1.2k: widgets with their own state (tabs, accordions) are drawn once per state; each copy shows when its variable says so. */
const WIDGET = /^(Tabs|Accordion|RadioGroup)$/;
const WIDGET_PROPS = /^(value|onChange|index|defaultIndex|defaultValue|onValueChange|expanded|defaultExpanded|open|defaultOpen|onOpenChange)$/;
/** v1.2o: UI-kit (Radix / shadcn) widgets with state of their own. */
const KIT_WIDGET = /^(Tabs|Accordion|Dialog|AlertDialog|Sheet)$/;
const OV_BACKDROP = /\b(MuiBackdrop-root|chakra-modal__overlay)\b/;
const OV_CONTAINER = /\b(MuiDialog-container|chakra-modal__content-container)\b/;
function mkAct(ctx: Ctx, name: string, steps: Step[]): string {
  const act: Action = { id: newId("act"), name: `${ctx.comp}: ${name}`, steps };
  ctx.logic!.actions.push(act);
  return act.id;
}
/** onClose / onOpenChange={(e) => setOpen(e.open)} → the action that hides the overlay. */
function closeOf(pn: string, e: N, ctx: Ctx): string | null {
  if (pn === "onOpenChange" && isFn(e)) {
    const body = e.body.type === "BlockStatement" ? (e.body.body.length === 1 && e.body.body[0].type === "ExpressionStatement" ? e.body.body[0].expression : null) : e.body;
    if (body?.type === "CallExpression" && body.callee.type === "Identifier" && ctx.setters.has(body.callee.name)) { const key = ctx.setters.get(body.callee.name)!; return mkAct(ctx, `close ${key}`, [{ kind: "setState", key, value: false }]); }
    return null;
  }
  return actionOf(e, ctx);
}
/** v1.2k: the states a tabs / accordion widget can be in, the variable that holds it, and what each header click does. */
function widgetStates(el: N, name: string, lib: string, ctx: Ctx): { list: { override: Record<string, unknown>; cond: Condition | Condition[]; click: (i: number, x: HtmlTree) => string | null }[]; hit: (x: HtmlTree) => boolean } | null {
  if (lib === "kit" ? !KIT_WIDGET.test(name) : !WIDGET.test(name) || !/^(mui|chakra)$/.test(lib)) return null;
  if (!ctx.logic) throw new NotStatic(`keeps its own ${name === "Tabs" ? "selected tab" : "open panel"}`);
  const attr = (n: string) => (el.openingElement.attributes as N[]).find((a) => a.type === "JSXAttribute" && a.name.name === n);
  const expr = (n: string): N | null => { const a = attr(n); return a?.value?.type === "JSXExpressionContainer" ? a.value.expression : a?.value ?? null; };
  const lit = (n: string): unknown => { const e = expr(n); if (!e) return undefined; try { return evalLit(e, ctx.consts); } catch { return undefined; } };
  // A variable named by the app (value={tab}) or a new one for an uncontrolled widget.
  const varOf = (controlled: string, base: string, initial: unknown, type: StateVar["type"]): string => {
    const e = expr(controlled);
    if (e) { if (e.type === "Identifier" && ctx.state.has(e.name)) return ctx.state.get(e.name)!; throw new NotStatic(`works out "${controlled}" while it runs`); }
    let key = base, n = 2;
    while (ctx.logic!.taken.has(key)) key = `${base}${n++}`;
    ctx.logic!.taken.add(key);
    ctx.logic!.vars.push({ key, type, initial } as StateVar);
    return key;
  };
  const kidsNamed = (node: N, re: RegExp): N[] => (node.children as N[]).flatMap((c) => {
    if (c.type !== "JSXElement") return c.type === "JSXFragment" ? kidsNamed(c, re) : [];
    const t = tagOf(c.openingElement.name), i = ctx.mod.imports.get(t.split(".")[0]!);
    const nm = i ? (i.name === "default" ? t : [i.name, ...t.split(".").slice(1)].join(".")) : t;
    return re.test(nm) ? [c] : [];
  });
  const set = (key: string, value: unknown, label: string) => mkAct(ctx, `${label} ${key}`, [{ kind: "setState", key, value }]);
  const ofTab = (c: N, i: number): unknown => { const a = (c.openingElement.attributes as N[]).find((x) => x.type === "JSXAttribute" && x.name.name === "value"); if (!a) return i; try { return a.value?.type === "Literal" ? a.value.value : evalLit(a.value.expression, ctx.consts); } catch { throw new NotStatic("a tab whose value is worked out while it runs"); } };
  if (name === "Tabs" && lib === "kit") {
    // shadcn/Radix Tabs: <Tabs defaultValue="a"><TabsList><TabsTrigger value="a">…  (value / onValueChange when controlled)
    const deep = (node: N): N[] => (node.children as N[] ?? []).flatMap((c) => c.type === "JSXElement" ? (/^(TabsTrigger|Tabs\.Trigger|Trigger)$/.test(tagOf(c.openingElement.name)) ? [c] : deep(c)) : c.type === "JSXFragment" ? deep(c) : []);
    const trig = deep(el);
    if (!trig.length) return null;
    const values = trig.map((c, i) => ofTab(c, i));
    const start = lit("defaultValue") ?? values[0];
    const key = varOf("value", "tab", start, typeof values[0] === "number" ? "number" : "string");
    const acts = values.map((v) => set(key, v, `tab ${String(v)}:`));
    return { hit: (x) => x.attrs.role === "tab", list: values.map((v) => ({ override: { value: v }, cond: { source: `state.${key}`, op: "is", value: String(v) } as Condition, click: (i: number) => acts[i] ?? null })) };
  }
  if (lib === "kit" && /^(Dialog|AlertDialog|Sheet)$/.test(name)) {
    // shadcn/Radix Dialog, AlertDialog, Sheet: drawn closed + open; the trigger opens it, Close / Cancel / Action and the overlay close it.
    const key = varOf("open", name === "Sheet" ? "sheetOpen" : "dialogOpen", !!lit("defaultOpen"), "boolean");
    const show = mkAct(ctx, `open ${key}`, [{ kind: "setState", key, value: true }]);
    const hide = mkAct(ctx, `close ${key}`, [{ kind: "setState", key, value: false }]);
    return {
      hit: (x) => x.attrs["aria-haspopup"] === "dialog" || "data-wren-close" in x.attrs || "data-wren-overlay" in x.attrs,
      list: [false, true].map((v) => ({ override: { open: v }, cond: { source: `state.${key}`, op: v ? "isTrue" : "isFalse" } as Condition, click: (_i: number, x: HtmlTree) => (x.attrs["aria-haspopup"] === "dialog" ? (v ? hide : show) : v ? hide : null) })),
    };
  }
  if (lib === "kit" && name === "Accordion") {
    const deep = (node: N): N[] => (node.children as N[] ?? []).flatMap((c) => c.type === "JSXElement" ? (/^(AccordionItem|Accordion\.Item|Item)$/.test(tagOf(c.openingElement.name)) ? [c] : deep(c)) : c.type === "JSXFragment" ? deep(c) : []);
    const items = deep(el);
    const values = items.map((c) => { const a = (c.openingElement.attributes as N[]).find((x) => x.type === "JSXAttribute" && x.name.name === "value"); try { return a ? (a.value?.type === "Literal" ? a.value.value : evalLit(a.value.expression, ctx.consts)) : undefined; } catch { return undefined; } });
    if (!items.length || values.some((v) => typeof v !== "string")) throw new NotStatic("has accordion items Wren can't read");
    const hit = (x: HtmlTree) => x.tag === "button" && "aria-expanded" in x.attrs && !("aria-haspopup" in x.attrs);
    if (lit("type") === "multiple") {
      if (items.length > 4) throw new NotStatic("an accordion with more than 4 panels that open together");
      if (expr("value")) throw new NotStatic("keeps its open panels in a list while it runs");
      const d = lit("defaultValue");
      const keys = values.map((_, i) => varOf("__none", `open${i + 1}`, Array.isArray(d) && d.includes(values[i]), "boolean"));
      const toggles = keys.map((k) => mkAct(ctx, `toggle ${k}`, [{ kind: "toggleState", key: k }]));
      return { hit, list: [...Array(1 << items.length).keys()].map((m) => ({ override: { value: values.filter((_, i) => m & (1 << i)) }, cond: keys.map((k, i): Condition => ({ source: `state.${k}`, op: m & (1 << i) ? "isTrue" : "isFalse" })), click: (i: number) => toggles[i] ?? null })) };
    }
    const key = varOf("value", "open", lit("defaultValue") ?? "", "string");
    const collapsible = !!attr("collapsible");
    const acts = (values as string[]).map((v) => collapsible ? mkAct(ctx, `toggle ${v} ${key}`, [{ kind: "setState", key, value: `(${key} == ${JSON.stringify(v)} ? "" : ${JSON.stringify(v)})`, formula: true }]) : set(key, v, `open ${v}:`));
    return { hit, list: ["", ...(values as string[])].map((v) => ({ override: { value: v }, cond: { source: `state.${key}`, op: "is", value: v } as Condition, click: (i: number) => acts[i] ?? null })) };
  }
  if (name === "Tabs" && lib === "mui") {
    const tabs = kidsNamed(el, /^Tab$/);
    const values = tabs.map(ofTab);
    if (!tabs.length) return null;
    const key = varOf("value", "tab", values[0], typeof values[0] === "number" ? "number" : "string");
    const acts = values.map((v) => set(key, v, `tab ${String(v)}:`));
    return { hit: (x) => x.attrs.role === "tab", list: values.map((v) => ({ override: { value: v }, cond: { source: `state.${key}`, op: "is", value: String(v) }, click: (i) => acts[i] ?? null })) };
  }
  if (name === "Tabs" && lib === "chakra") {
    const list = kidsNamed(el, /^(TabList|Tabs\.List)$/)[0];
    const tabs = list ? kidsNamed(list, /^(Tab|Tabs\.Trigger)$/) : [];
    if (!tabs.length) return null;
    const v3 = !!attr("value") || !!attr("defaultValue") || tabs.some((t) => (t.openingElement.attributes as N[]).some((a) => a.type === "JSXAttribute" && a.name.name === "value"));
    const values = v3 ? tabs.map(ofTab) : tabs.map((_, i) => i);
    const start = v3 ? (lit("defaultValue") ?? values[0]) : Number(lit("defaultIndex") ?? 0);
    const key = varOf(v3 ? "value" : "index", "tab", start, typeof values[0] === "number" ? "number" : "string");
    const acts = values.map((v) => set(key, v, `tab ${String(v)}:`));
    return { hit: (x) => x.attrs.role === "tab", list: values.map((v) => ({ override: v3 ? { value: v } : { index: v }, cond: { source: `state.${key}`, op: "is", value: String(v) }, click: (i) => acts[i] ?? null })) };
  }
  if (name === "Accordion" && lib === "mui") {
    const key = varOf("expanded", "open", !!lit("defaultExpanded"), "boolean");
    const toggle = mkAct(ctx, `toggle ${key}`, [{ kind: "toggleState", key }]);
    return { hit: (x) => /\bMuiAccordionSummary-root\b/.test(x.attrs.class ?? ""), list: [false, true].map((v) => ({ override: { expanded: v }, cond: { source: `state.${key}`, op: v ? "isTrue" : "isFalse" }, click: () => toggle })) };
  }
  if (name === "Accordion" && lib === "chakra" && (attr("allowMultiple") || attr("multiple"))) {
    // v1.2n: several panels open at once: one yes/no variable per panel, one copy per combination (up to 4 panels).
    const items = kidsNamed(el, /^(AccordionItem|Accordion\.Item)$/);
    if (!items.length) return null;
    if (items.length > 4) throw new NotStatic("an accordion with more than 4 panels that open together");
    if (expr("index") || expr("value")) throw new NotStatic("keeps its open panels in a list while it runs");
    const d = lit("defaultIndex") ?? lit("defaultValue");
    const start = new Set<number>(Array.isArray(d) ? d.filter((x): x is number => typeof x === "number") : typeof d === "number" ? [d] : []);
    const keys = items.map((_, i) => varOf("__none", `open${i + 1}`, start.has(i), "boolean"));
    const toggles = keys.map((k) => mkAct(ctx, `toggle ${k}`, [{ kind: "toggleState", key: k }]));
    const combos = [...Array(1 << items.length).keys()];
    return {
      hit: (x) => /\bchakra-accordion__button\b/.test(x.attrs.class ?? "") || (x.tag === "button" && "aria-expanded" in x.attrs),
      list: combos.map((m) => {
        const open = items.map((_, i) => i).filter((i) => m & (1 << i));
        return { override: { index: open, defaultIndex: undefined }, cond: keys.map((k, i): Condition => ({ source: `state.${k}`, op: m & (1 << i) ? "isTrue" : "isFalse" })), click: (i: number) => toggles[i] ?? null };
      }),
    };
  }
  if (name === "RadioGroup" && /^(mui|chakra)$/.test(lib)) {
    // v1.2n: one copy per option; picking a radio sets the variable to its value.
    const deep = (node: N, re: RegExp): N[] => (node.children as N[] ?? []).flatMap((c) => {
      if (c.type === "JSXFragment") return deep(c, re);
      if (c.type !== "JSXElement") return [];
      const t = tagOf(c.openingElement.name), i = ctx.mod.imports.get(t.split(".")[0]!);
      const nm = i ? (i.name === "default" ? t : [i.name, ...t.split(".").slice(1)].join(".")) : t;
      return re.test(nm) ? [c] : deep(c, re);
    });
    const opts = deep(el, lib === "mui" ? /^(FormControlLabel|Radio)$/ : /^(Radio|RadioGroup\.Item)$/);
    const values = opts.map((c) => { const a = (c.openingElement.attributes as N[]).find((x) => x.type === "JSXAttribute" && x.name.name === "value"); if (!a) return undefined; try { return a.value?.type === "Literal" ? a.value.value : evalLit(a.value.expression, ctx.consts); } catch { return undefined; } });
    if (!values.length || values.some((v) => v === undefined)) throw new NotStatic("has radio options Wren can't read");
    const start = lit("defaultValue") ?? (lib === "chakra" ? "" : "");
    const key = varOf("value", "choice", start, typeof values[0] === "number" ? "number" : "string");
    const acts = values.map((v) => set(key, v, `pick ${String(v)}:`));
    // Nothing-picked copy only when the variable can start outside the options.
    const init = ctx.logic!.init?.has(key) ? ctx.logic!.init.get(key) : ctx.logic!.vars.find((v) => v.key === key)?.initial ?? start;
    const states = [...(values.includes(init as never) ? [] : [init]), ...values];
    return {
      hit: (x) => x.tag === "input" && x.attrs.type === "radio",
      list: states.map((v) => ({ override: { value: v }, cond: { source: `state.${key}`, op: "is", value: String(v) } as Condition, click: (i: number) => acts[i] ?? null })),
    };
  }
  if (name === "Accordion" && lib === "chakra") {
    const items = kidsNamed(el, /^(AccordionItem|Accordion\.Item)$/);
    if (!items.length) return null;
    const toggleable = !!attr("allowToggle") || !!attr("collapsible");
    const d = lit("defaultIndex");
    const key = varOf("index", "open", typeof d === "number" ? d : Array.isArray(d) && typeof d[0] === "number" ? d[0] : -1, "number");
    const acts = items.map((_, i) => toggleable ? mkAct(ctx, `toggle panel ${i + 1} ${key}`, [{ kind: "setState", key, value: `(${key} == ${i} ? -1 : ${i})`, formula: true }]) : set(key, i, `panel ${i + 1}:`));
    return { hit: (x) => /\bchakra-accordion__button\b/.test(x.attrs.class ?? "") || (x.tag === "button" && "aria-expanded" in x.attrs), list: [-1, ...items.map((_, i) => i)].map((v) => ({ override: { index: v }, cond: { source: `state.${key}`, op: "is", value: String(v) }, click: (i) => acts[i] ?? null })) };
  }
  return null;
}
function libSnapshot(el: N, tag: string, ctx: Ctx, placed: Node[]): HtmlTree | null {
  const root = tag.split(".")[0]!;
  const imp = ctx.mod.imports.get(root);
  const libOf = (from: string) => SNAP_LIB(from) ?? (kitPath(ctx.mod.path, from) ? "kit" as const : null);
  const lib = imp ? libOf(imp.from) : null;
  if (!imp || !lib || typeof document === "undefined") return null;
  const name = imp.name === "default" ? (lib === "mui-icons" ? imp.from.split("/")[2] ?? root : root) : imp.name;
  if (!SNAP_OK[lib]!.test(name)) return null;
  // A chart with a tooltip is interactive: it keeps running as code.
  if (lib === "recharts" && some(el, (n) => n.type === "JSXElement" && tagOf(n.openingElement.name) === "Tooltip")) return null;
  const R = ReactNS as unknown as typeof import("react");
  const resolve = (t: string): unknown => {
    const r0 = t.split(".")[0]!, i = ctx.mod.imports.get(r0);
    if (!i || !libOf(i.from)) return null;
    const kp = SNAP_LIB(i.from) ? null : kitPath(ctx.mod.path, i.from);
    const mod = kp ? (() => { const l = loadModuleComponent(KIT_FILES!, kp, i.name === "*" ? "default" : i.name, R); return l.ok ? (i.name === "default" || i.name === "*" ? { default: l.Component, [i.name]: l.Component } : { [i.name]: l.Component }) : null; })() : shimFor(i.from, R) as Record<string, unknown> | null;
    let c: unknown = mod ? (i.name === "default" ? mod.default : mod[i.name]) : null;
    for (const part of t.split(".").slice(1)) c = c ? (c as Record<string, unknown>)[part] : null;
    return c;
  };
  const slots: N[] = [];
  let click: string | null = null;
  let responsive = false;
  const overlays: { cond: Condition | null; close: string | null }[] = [];
  const mark = (child: N) => { slots.push(child); return R.createElement("wren-slot", { key: `s${slots.length}`, "data-k": String(slots.length - 1) }); };
  let local = ctx.consts;
  const kids = (list: N[]): unknown[] => list.flatMap((c: N): unknown[] => {
    if (c.type === "JSXText") { const t = cleanJsxText(c.value); return t ? [t] : []; }
    if (c.type === "JSXFragment") return kids(c.children);
    if (c.type === "JSXExpressionContainer") {
      const e = c.expression;
      if (e.type === "JSXEmptyExpression") return [];
      try { const v = evalLit(e, local); if (typeof v === "string" || typeof v === "number") return [String(v)]; } catch { /* not a fixed value */ }
      // Inside a chart, [..].map(x => <Cell fill={x} />) over fixed data draws as many parts.
      if (lib === "recharts" && e.type === "CallExpression" && e.callee.type === "MemberExpression" && e.callee.property.name === "map" && isFn(e.arguments[0])) {
        let list: unknown; try { list = evalLit(e.callee.object, local); } catch { list = null; }
        const fn = e.arguments[0], body = fn.body.type === "BlockStatement" ? null : (fn.body.type === "ParenthesizedExpression" ? fn.body.expression : fn.body);
        if (Array.isArray(list) && body?.type === "JSXElement") {
          const saved = local;
          const outKids = list.flatMap((item, i) => { local = new Map([...saved, ...(fn.params[0]?.type === "Identifier" ? [[fn.params[0].name, item] as [string, unknown]] : []), ...(fn.params[1]?.type === "Identifier" ? [[fn.params[1].name, i] as [string, unknown]] : [])]); try { return [R.cloneElement(reactOf(body, false) as never, { key: `m${i}` })]; } finally { local = saved; } });
          return outKids;
        }
      }
      return [mark(c)];
    }
    if (c.type === "JSXElement") { const t = tagOf(c.openingElement.name); const i = ctx.mod.imports.get(t.split(".")[0]!); if (i && (t.split(".")[1] ?? "Root") === "Root" && (libOf(i.from) === "kit" ? KIT_WIDGET.test(i.name === "default" ? t : i.name) : WIDGET.test(i.name === "default" ? t : i.name) && /^(mui|chakra)$/.test(libOf(i.from) ?? ""))) return [mark(c)]; if (i && libOf(i.from) && (libOf(i.from) === "recharts" || SNAP_OK[libOf(i.from)!]!.test(i.name === "default" ? t : i.name)) && !(c.openingElement.attributes as N[]).some((a) => a.type === "JSXAttribute" && /^on[A-Z]/.test(String(a.name.name)))) return [reactOf(c, false)]; return [mark(c)]; }
    return [mark(c)];
  });
  const propVal = (v: N | null, pname: string): unknown => {
    if (v === null) return true;
    if (v.type === "Literal") return v.value;
    if (v.type !== "JSXExpressionContainer") throw new NotStatic(`a markup-valued "${pname}"`);
    const e = v.expression;
    if (e.type === "JSXElement") return reactOf(e, false);
    try { return evalLit(e, local); } catch { throw new NotStatic(`works out "${pname}" while it runs`); }
  };
  function reactOf(node: N, top: boolean): unknown {
    const t = tagOf(node.openingElement.name);
    const C = resolve(t);
    if (!C) throw new NotStatic(`uses <${t}>, which Wren can't draw as layers`);
    const props: Record<string, unknown> = {};
    const imp0 = ctx.mod.imports.get(t.split(".")[0]!);
    const cname = imp0 ? (imp0.name === "default" || imp0.name === "*" ? t.split(".").pop()! : [imp0.name, ...t.split(".").slice(1)].join(".")) : t;
    const base = cname.split(".")[0]!, part = cname.split(".")[1] ?? "";
    const isField = FIELD_CHECK.test(base) || FIELD_VALUE.test(base);
    const isOverlay = OVERLAY.test(base) && (!part || part === "Root") && lib !== "kit";
    const attrsOf = node.openingElement.attributes as N[];
    let two: { key: string; checked: boolean } | null = null;
    let ov: { cond: Condition | null; close: string | null } | null = null;
    if (isOverlay) {
      ov = { cond: null, close: null };
      const o = attrsOf.find((a) => a.type === "JSXAttribute" && /^(open|isOpen)$/.test(String(a.name.name)));
      if (o) {
        const e = o.value === null ? null : o.value.type === "JSXExpressionContainer" ? o.value.expression : o.value;
        if (e && !(e.type === "Literal" && e.value === true)) { if (!ctx.logic) throw new NotStatic("opens a dialog from state"); ov.cond = condOf(e, ctx); }
      }
    }
    // v1.2j: a field writing a variable → the inner input/checkbox, bound two-way (its value / checked come from the binding).
    const hand = isField && ctx.logic ? attrsOf.find((a) => a.type === "JSXAttribute" && /^(onChange|onCheckedChange|onValueChange)$/.test(String(a.name.name)) && a.value?.type === "JSXExpressionContainer") : null;
    if (hand) {
      two = twoWayOf(hand.value.expression, ctx, FIELD_CHECK.test(base));
      if (!two) throw new NotStatic(`handles ${String(hand.name.name).slice(2).toLowerCase()} in a way Wren can't read yet`);
      ctx.counts.handlers++;
    }
    for (const a of attrsOf) {
      if (a.type === "JSXSpreadAttribute") throw new NotStatic("spreads props onto a library component");
      const pn = String(a.name.name);
      if (pn === "key") continue;
      if (pn === "ref") throw new NotStatic("uses ref");
      if (a === hand) continue;
      if (ov && /^(onClose|onOpenChange)$/.test(pn) && a.value?.type === "JSXExpressionContainer") {
        ov.close = closeOf(pn, a.value.expression, ctx);
        if (!ov.close) throw new NotStatic("closes a dialog in a way Wren can't read yet");
        ctx.counts.handlers++;
        continue;
      }
      if (ov && /^(open|isOpen)$/.test(pn)) continue;
      if (top && widget && WIDGET_PROPS.test(pn)) continue;
      if (two && /^(value|checked|isChecked|defaultValue|defaultChecked)$/.test(pn)) continue;
      if (/^on[A-Z]/.test(pn)) {
        const act = top && pn === "onClick" && ctx.logic && a.value?.type === "JSXExpressionContainer" ? actionOf(a.value.expression, ctx) : null;
        if (!act) throw new NotStatic(pn === "onClick" ? "has a click handler Wren can't read yet" : `handles ${pn.slice(2).toLowerCase()} events`);
        click = act; ctx.counts.handlers++;
        continue;
      }
      props[pn] = propVal(a.value, pn);
    }
    if (top && widget) Object.assign(props, widget.override);
    // value/checked read before the handler was seen: drop them once the field is bound.
    if (two) { for (const k of ["value", "checked", "isChecked", "defaultValue", "defaultChecked"]) delete props[k]; const m = JSON.stringify(two); if (imp0 && /^@mui|^@material-ui/.test(imp0.from) || FIELD_CHECK.test(base)) props.inputProps = { ...(props.inputProps as object ?? {}), "data-wren-two": m }; else props["data-wren-two"] = m; }
    // v1.2j: a bound switch / checkbox drawn on + off: what changes becomes :checked CSS, so its look follows the variable.
    if (two?.checked) {
      const flag = /^@chakra/.test(imp0?.from ?? "") ? "isChecked" : "checked";
      const draw = (v: boolean): Element | null => { const host = document.createElement("div"); const rr = createRoot(host); try { flushSync(() => rr.render(R.createElement(C as never, { ...props, [flag]: v, onChange: () => {} }))); return host.firstElementChild?.cloneNode(true) as Element ?? null; } catch { return null; } finally { try { rr.unmount(); } catch { /* gone */ } } };
      const off = draw(false), on = draw(true);
      const rules: string[] = [];
      const styleMap = (e: Element) => new Map(((e.getAttribute("style") ?? "").split(";").map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()] as [string, string])));
      const diff = (a: Element, b: Element, sel: string) => {
        const sa = styleMap(a), sb = styleMap(b);
        const decl = [...sb].filter(([k, v]) => sa.get(k) !== v).map(([k, v]) => `${k}: ${v} !important`);
        if (decl.length) rules.push(`${sel}{${decl.join("; ")}}`);
        const ka = Array.from(a.children), kb = Array.from(b.children);
        if (ka.length === kb.length) kb.forEach((k, i) => diff(ka[i]!, k, `${sel} > :nth-child(${i + 1})`));
      };
      if (off && on) diff(off, on, "");
      if (rules.length) {
        const cls = `wsw-${hash36(rules.join("|"))}`;
        props.className = [props.className, cls].filter(Boolean).join(" ");
        LIB_CSS.set(`lib:${cls}`, rules.map((r) => `.${cls}:has(input:checked)${r}`).join("\n"));
      }
    }
    if (ov) { props[/^@chakra/.test(imp0?.from ?? "") ? "isOpen" : "open"] = true; if (/^@chakra/.test(imp0?.from ?? "")) props.onClose = () => {}; }
    const children = kids(node.children);
    if (ov) { overlays.push(ov); return R.createElement("div", { "data-wren-ov": String(overlays.length - 1), style: { display: "contents" } }, R.createElement(C as never, props, ...(children as never[]))); }
    if (t === "ResponsiveContainer") {
      // Drawn at 800 wide, then scaled to its box (the SVG keeps its viewBox).
      responsive = true;
      const chart = children.find((x) => R.isValidElement(x)) as { props: Record<string, unknown> } | undefined;
      if (!chart) throw new NotStatic("a ResponsiveContainer without a chart");
      return R.cloneElement(chart as never, { width: 800, height: typeof props.height === "number" ? props.height : 300 });
    }
    return R.createElement(C as never, props, ...(children as never[]));
  }
  const before = new Set(STYLED_SHEET.keys());
  const states = (tag.split(".")[1] ?? "Root") === "Root" ? widgetStates(el, name, lib, ctx) : null;
  let widget: { override: Record<string, unknown> } | null = null;
  const classes = new Set<string>();
  let out: (HtmlTree | string)[] = [];
  let failed: unknown = null;
  const drawOnce = (): (HtmlTree | string)[] => {
  const tree = reactOf(el, true);
  const host = document.createElement("div");
  const rr = createRoot(host, { onUncaughtError: (e: unknown) => { failed = e; }, onCaughtError: (e: unknown) => { failed = e; } } as never);
  try { flushSync(() => rr.render(tree as never)); } catch (e) { failed = e; }
  const out: (HtmlTree | string)[] = [];
  const conv = (n: ChildNode): (HtmlTree | string)[] => {
    if (n.nodeType === 3) return n.textContent ? [n.textContent] : [];
    if (n.nodeType !== 1) return [];
    const e = n as Element;
    const t = e.localName;
    if (t === "wren-slot") return jsxToTree([slots[Number(e.getAttribute("data-k"))]!], ctx, placed);
    if (t === "style") { LIB_CSS.set(`lib:${hash36(e.textContent ?? "")}`, e.textContent ?? ""); return []; }
    const attrs: Record<string, string> = {};
    for (const a of Array.from(e.attributes)) attrs[a.name] = a.value;
    for (const c of (attrs.class ?? "").split(/\s+/)) if (c) classes.add(c);
    // v1.2j: an overlay: shown by its variable; backdrop + close button run its close action; clicks inside the panel stay inside.
    if (attrs["data-wren-ov"] !== undefined) {
      const o = overlays[Number(attrs["data-wren-ov"])]!;
      delete attrs["data-wren-ov"];
      if (o.cond) attrs["data-wren-if"] = JSON.stringify([o.cond]);
      attrs.class = "wren-overlay";
      attrs.style = "display: contents";
      const close = o.close;
      const walk = (x: HtmlTree | string): HtmlTree | string => {
        if (typeof x === "string") return x;
        const a = { ...x.attrs };
        const cls = a.class ?? "";
        if (close && (OV_BACKDROP.test(cls) || /chakra-modal__close-btn/.test(cls)) && !a["data-wren-click"]) a["data-wren-click"] = close;
        let kids2 = x.children.map(walk);
        if (OV_CONTAINER.test(cls)) {
          a.style = `${a.style ? `${a.style.replace(/;?\s*$/, ";")} ` : ""}pointer-events: none;`;
          kids2 = kids2.map((k) => (typeof k === "string" ? k : { ...k, attrs: { ...k.attrs, style: `${k.attrs.style ? `${k.attrs.style.replace(/;?\s*$/, ";")} ` : ""}pointer-events: auto;` } }));
        }
        return { ...x, attrs: a, children: kids2 };
      };
      return [{ tag: t, attrs, children: Array.from(e.childNodes).flatMap(conv).map(walk) }];
    }
    return [{ tag: t, attrs, children: Array.from(e.childNodes).flatMap(conv) }];
  };
  if (!failed) for (const c of Array.from(host.childNodes)) out.push(...conv(c));
  try { rr.unmount(); } catch { /* gone */ }
  return out;
  };
  if (states) {
    // One copy per state, each shown when the variable is in that state; tab / header clicks change it.
    for (const v of states.list) {
      widget = { override: v.override };
      const copy = drawOnce();
      if (failed) break;
      const hits: HtmlTree[] = [];
      const find = (x: HtmlTree | string) => { if (typeof x === "string") return; if (states.hit(x)) hits.push(x); x.children.forEach(find); };
      copy.forEach(find);
      hits.forEach((x, i) => { const a = v.click(i, x); if (a) x.attrs["data-wren-click"] = a; });
      out.push({ tag: "div", attrs: { class: "wren-state", style: "display: contents", "data-wren-if": JSON.stringify(Array.isArray(v.cond) ? v.cond : [v.cond]) }, children: copy });
    }
  } else out = drawOnce();
  if (failed) throw new NotStatic(`uses <${tag}> in a way Wren can't draw as layers yet`);
  // Its CSS: rules the stand-ins made for the classes it uses (+ keyframes they need).
  for (const k of STYLED_SHEET.keys()) if (classes.has(k) || (!before.has(k) && !/^sc-|^wk-/.test(k)) || (k === "mui-kf" && [...classes].some((c) => /Progress|Skeleton/.test(c)))) LIB_CSS.set(`lib:${k}`, STYLED_SHEET.get(k)!);
  const roots = out.filter((x): x is HtmlTree => typeof x !== "string");
  if (responsive) for (const r of roots) { if (r.attrs.class?.includes("recharts-wrapper")) r.attrs.style = "position: relative; width: 100%;"; for (const svg of r.children) if (typeof svg !== "string" && svg.tag === "svg") { svg.attrs.width = "100%"; delete svg.attrs.height; svg.attrs.preserveAspectRatio = "xMidYMid meet"; } }
  if (click && roots[0]) roots[0].attrs["data-wren-click"] = click;
  SNAPPED.set(lib, (SNAPPED.get(lib) ?? 0) + 1);
  ctx.counts.elements++;
  return out.length === 1 && typeof out[0] !== "string" ? out[0]! : { tag: "#fragment", attrs: {}, children: out };
}
const hash36 = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

/** v1.2h: a?.b / f?.() read as a.b / f() (Wren's formulas + bindings are null-safe already). */
function unchain(root: N): void {
  const visit = (n: N) => {
    for (const k of Object.keys(n)) {
      if (k === "loc" || k === "start" || k === "end") continue;
      const v = (n as Record<string, unknown>)[k];
      if (Array.isArray(v)) v.forEach((x, i) => { if (x && typeof x === "object") { while ((v[i] as N)?.type === "ChainExpression") v[i] = (v[i] as N).expression; visit(v[i] as N); } });
      else if (v && typeof v === "object" && typeof (v as N).type === "string") { let c = v as N; while (c.type === "ChainExpression") c = c.expression; (n as Record<string, unknown>)[k] = c; visit(c); }
    }
  };
  visit(root);
}
/** Replace nodes in place (pre-order; a replaced node isn't walked again). */
function replaceNodes(root: N, pick: (n: N, parent: N | null, key: string) => N | null): void {
  const visit = (n: N, _parent: N | null) => {
    for (const k of Object.keys(n)) {
      if (k === "loc") continue;
      const v = (n as Record<string, unknown>)[k];
      if (Array.isArray(v)) v.forEach((x, i) => { if (x && typeof x === "object" && typeof (x as N).type === "string") { const r = pick(x as N, n, k); if (r) v[i] = r; else visit(x as N, n); } });
      else if (v && typeof v === "object" && typeof (v as N).type === "string") { const r = pick(v as N, n, k); if (r) (n as Record<string, unknown>)[k] = r; else visit(v as N, n); }
    }
  };
  visit(root, null);
}
const isFn = (n: N | null | undefined) => !!n && (n.type === "ArrowFunctionExpression" || n.type === "FunctionExpression" || n.type === "FunctionDeclaration");
/** memo(fn) / forwardRef(fn) unwrap to fn (React.memo too). */
const unwrap = (n: N | null | undefined): N | null => {
  if (!n) return null;
  if (isFn(n)) return n;
  if (n.type === "CallExpression" && /^(memo|forwardRef)$/.test(n.callee.type === "MemberExpression" ? n.callee.property.name : n.callee.name ?? "") && isFn(n.arguments[0])) return n.arguments[0];
  return null;
};

function componentsOf(mod: Mod): Comp[] {
  if (!mod.ast) return [];
  const out: Comp[] = [];
  const exported = new Map<string, string>();
  for (const st of mod.ast.body as N[]) {
    if (st.type === "ExportNamedDeclaration" && !st.source) for (const sp of st.specifiers ?? []) exported.set(sp.local.name, sp.exported.name ?? sp.exported.value);
    if (st.type === "ExportDefaultDeclaration" && st.declaration.type === "Identifier") exported.set(st.declaration.name, "default");
  }
  const add = (name: string, fn: N | null, exp: string | null) => { if (fn && /^[A-Z]/.test(name)) out.push({ key: `${mod.path}#${name}`, name, mod, fn, exportName: exp ?? exported.get(name) ?? null, params: fn.params ?? [] }); };
  for (const st of mod.ast.body as N[]) {
    const d = st.type === "ExportNamedDeclaration" || st.type === "ExportDefaultDeclaration" ? st.declaration : st;
    const exp = st.type === "ExportDefaultDeclaration" ? "default" : st.type === "ExportNamedDeclaration" ? "named" : null;
    if (!d) continue;
    if (d.type === "FunctionDeclaration" && d.id) add(d.id.name, d, exp === "named" ? d.id.name : exp);
    else if (d.type === "FunctionDeclaration" || isFn(d) || unwrap(d)) add(fileName(mod.path), unwrap(d), "default");
    else if (d.type === "VariableDeclaration") for (const v of d.declarations as N[]) if (v.id.type === "Identifier") add(v.id.name, unwrap(v.init), exp === "named" ? v.id.name : null);
  }
  return out;
}
const fileName = (p: string) => { const b = p.split("/").pop()!.replace(/\.[^.]+$/, ""); const n = b === "index" || b === "page" ? p.split("/").slice(-2, -1)[0] ?? "Page" : b; return n.replace(/[^A-Za-z0-9]+(.)?/g, (_m, c: string) => (c ? c.toUpperCase() : "")).replace(/^./, (c) => c.toUpperCase()) || "Page"; };

/** The JSX a component returns, when its body is nothing but that return. */
function returnedJsx(fn: N): { jsx: N | null; why?: string } {
  const isJsx = (n: N | null) => !!n && (n.type === "JSXElement" || n.type === "JSXFragment");
  const strip = (n: N) => (n.type === "ParenthesizedExpression" ? n.expression : n);
  if (fn.body.type !== "BlockStatement") { const b = strip(fn.body); return isJsx(b) ? { jsx: b } : { jsx: null, why: "returns something other than markup" }; }
  const stmts = (fn.body.body as N[]).filter((s) => s.type !== "EmptyStatement");
  if (stmts.length === 1 && stmts[0]!.type === "ReturnStatement" && stmts[0]!.argument && isJsx(strip(stmts[0]!.argument))) return { jsx: strip(stmts[0]!.argument) };
  const hooks = stmts.some((st) => some(st, (n) => n.type === "CallExpression" && /^use[A-Z]/.test(n.callee.type === "MemberExpression" ? n.callee.property.name ?? "" : n.callee.name ?? "")));
  return { jsx: null, why: hooks ? "uses state or hooks" : "runs code before it returns markup" };
}

function countHandlers(fn: N): number {
  let n = 0;
  const walk = (x: N | null | undefined) => { if (!x || typeof x !== "object") return; if (x.type === "JSXAttribute" && /^on[A-Z]/.test(String(x.name?.name ?? ""))) n++; for (const k in x) { if (k === "start" || k === "end") continue; const v = x[k]; if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === "string" && walk(c)); else if (v && typeof v.type === "string") walk(v); } };
  walk(fn);
  return n;
}

function some(n: N | null | undefined, pred: (n: N) => boolean): boolean {
  if (!n || typeof n !== "object" || typeof n.type !== "string") return false;
  if (pred(n)) return true;
  for (const k in n) {
    if (k === "start" || k === "end" || k === "loc") continue;
    const v = n[k];
    if (Array.isArray(v)) { for (const c of v) if (c && typeof c === "object" && some(c, pred)) return true; }
    else if (v && typeof v === "object" && typeof v.type === "string" && some(v, pred)) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ v1.2b logic */
/** Literal data (numbers, text, yes/no, arrays + objects of them) → the value. */
function evalLit(n: N, consts: Map<string, unknown> = new Map()): unknown {
  switch (n.type) {
    case "Literal": return n.value;
    case "TemplateLiteral": if (!n.expressions.length) return n.quasis.map((q: N) => q.value.cooked).join(""); break;
    case "UnaryExpression": if (n.operator === "-" && n.argument.type === "Literal" && typeof n.argument.value === "number") return -n.argument.value; break;
    case "ArrayExpression": return (n.elements as N[]).map((e) => evalLit(e, consts));
    case "ObjectExpression": return Object.fromEntries((n.properties as N[]).map((p) => { if (p.type !== "Property" || p.computed) throw new NotStatic("data with computed keys"); return [p.key.name ?? String(p.key.value), evalLit(p.value, consts)]; }));
    case "Identifier": if (consts.has(n.name)) return consts.get(n.name); if (n.name === "undefined") return null; break;
  }
  throw new NotStatic("data worked out while it runs");
}
/** A variable holding a value (lists say what their items are). */
function varFor(key: string, value: unknown, type?: StateVar["type"]): StateVar {
  const t = type ?? typeOf(value);
  if (t !== "list") return { key, type: t, initial: value ?? (t === "boolean" ? false : t === "number" ? 0 : t === "object" ? {} : "") } as StateVar;
  const init = Array.isArray(value) ? value : [];
  const first = init[0];
  return { key, type: "list", initial: init, ...(first && typeof first === "object" ? { item: "object" as const, fields: Object.entries(first as Record<string, unknown>).map(([k, v]) => ({ key: k, type: typeOf(v) === "number" ? "number" as const : typeOf(v) === "boolean" ? "boolean" as const : "string" as const })) } : first === undefined ? { item: "object" as const, fields: [] } : { item: typeof first === "number" ? "number" as const : typeof first === "boolean" ? "boolean" as const : "string" as const }) } as StateVar;
}
const QUERY_HOOK = /^(useQuery|useSuspenseQuery|useSWR|useSWRImmutable)$/;
const QUERY_FROM = /^(@tanstack\/react-query|react-query|swr|swr\/immutable)$/;
const ARRAY_USE = new Set(["map", "length", "filter", "slice", "find", "findIndex", "some", "every", "forEach", "reduce", "join", "includes", "at", "indexOf", "concat", "sort", "flatMap", "keys", "values", "entries"]);
const typeOf = (v: unknown): StateVar["type"] => (Array.isArray(v) ? "list" : typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : v && typeof v === "object" ? "object" : "string");

const OPS: Record<string, string> = { "===": "==", "==": "==", "!==": "!=", "!=": "!=", ">": ">", "<": "<", ">=": ">=", "<=": "<=", "+": "+", "-": "-", "*": "*", "/": "/", "%": "%", "&&": "&&", "||": "||", "??": "||" };
const STR_FN: Record<string, string> = { toUpperCase: "upper", toLowerCase: "lower", trim: "trim" };
/** A JS expression → a Wren formula (variables by key, the row as item / index), or null. */
function toFormula(n: N, ctx: Ctx): string | null {
  const f = (x: N): string | null => toFormula(x, ctx);
  switch (n.type) {
    case "Literal": return typeof n.value === "string" ? `'${n.value.replace(/'/g, "\\'")}'` : typeof n.value === "number" || typeof n.value === "boolean" ? String(n.value) : n.value === null ? "null" : null;
    case "Identifier":
      if (ctx.state.has(n.name)) return ctx.state.get(n.name)!;
      if (ctx.record && n.name === ctx.record) return "item";
      if (ctx.paramsObj && n.name === ctx.paramsObj) return "item";
      if (ctx.params.has(n.name)) return `item.${ctx.params.get(n.name)}`;
      if (ctx.item?.name === n.name) return "item";
      if (ctx.item?.index === n.name) return "index";
      if (ctx.consts.has(n.name) && ["string", "number", "boolean"].includes(typeof ctx.consts.get(n.name))) return JSON.stringify(ctx.consts.get(n.name)).replace(/^"|"$/g, "'");
      return null;
    case "MemberExpression": {
      if (n.computed) return null;
      if (n.property.name === "length") { const o = f(n.object); return o ? `len(${o})` : null; }
      const o = f(n.object);
      return o && /^(item|[A-Za-z_][\w.]*)$/.test(o) ? `${o}.${n.property.name}` : null;
    }
    case "TemplateLiteral": { const parts: string[] = []; for (let i = 0; i < n.quasis.length; i++) { if (n.quasis[i].value.cooked) parts.push(`'${n.quasis[i].value.cooked.replace(/'/g, "\\'")}'`); if (n.expressions[i]) { const e = f(n.expressions[i]); if (e === null) return null; parts.push(e); } } return `concat(${parts.join(", ")})`; }
    case "BinaryExpression": case "LogicalExpression": { const op = OPS[n.operator]; const a = f(n.left), b = f(n.right); if (!op || a === null || b === null) return null; return op === "+" && (/^'/.test(a) || /^'/.test(b)) ? `concat(${a}, ${b})` : `(${a} ${op} ${b})`; }
    case "UnaryExpression": { const a = f(n.argument); return a !== null && (n.operator === "!" || n.operator === "-") ? `${n.operator}${a}` : null; }
    case "ConditionalExpression": { const c = f(n.test), a = f(n.consequent), b = f(n.alternate); return c && a && b ? `(${c} ? ${a} : ${b})` : null; }
    case "CallExpression": {
      if (n.callee.type === "MemberExpression" && STR_FN[n.callee.property.name] && !n.arguments.length) { const o = f(n.callee.object); return o ? `${STR_FN[n.callee.property.name]}(${o})` : null; }
      if (n.callee.type === "MemberExpression" && n.callee.property.name === "toFixed") { const o = f(n.callee.object), d = n.arguments[0] ? f(n.arguments[0]) : "0"; return o && d ? `format(${o}, ${d})` : null; }
      if (n.callee.type === "Identifier" && (n.callee.name === "String" || n.callee.name === "Number")) { const o = n.arguments[0] ? f(n.arguments[0]) : null; return o ? `${n.callee.name === "String" ? "text" : "number"}(${o})` : null; }
      return null;
    }
  }
  return null;
}
const clean = (f: string) => f.replace(/^\((.*)\)$/, "$1");
function condOf(n: N, ctx: Ctx): Condition {
  if (n.type === "Identifier" && ctx.state.has(n.name)) return { source: `state.${ctx.state.get(n.name)}`, op: "isTrue" };
  if (n.type === "UnaryExpression" && n.operator === "!" && n.argument.type === "Identifier" && ctx.state.has(n.argument.name)) return { source: `state.${ctx.state.get(n.argument.name)}`, op: "isFalse" };
  const f = toFormula(n, ctx);
  if (f === null) throw new NotStatic("shows things on a condition Wren can't read yet");
  return { source: "", op: "formula", value: clean(f) };
}
function negate(c: Condition): Condition {
  if (c.op === "isTrue") return { ...c, op: "isFalse" };
  if (c.op === "isFalse") return { ...c, op: "isTrue" };
  return { source: "", op: "formula", value: `!(${c.value})` };
}
/** Put a Show when rule on every item (text runs + components included). */
function when(items: (HtmlTree | string)[], c: Condition): (HtmlTree | string)[] {
  return items.map((x) => {
    const t: HtmlTree = typeof x === "string" ? { tag: "#text", attrs: {}, children: [x] } : x.tag === "#fragment" ? { tag: "span", attrs: { style: "display: contents" }, children: x.children } : x;
    const had = t.attrs["data-wren-if"] ? JSON.parse(t.attrs["data-wren-if"]) as Condition[] : [];
    return { ...t, attrs: { ...t.attrs, "data-wren-if": JSON.stringify([...had, c]) } };
  });
}

/** A click handler → a Wren action (setters → set / toggle / increment, navigate(), alert()). Its id, or null. */
function actionOf(e: N, ctx: Ctx): string | null {
  if (!ctx.logic) return null;
  // v1.2h: a store action (Zustand) or a query's refetch is already a Wren action.
  if (e.type === "Identifier" && ctx.acts?.has(e.name)) return ctx.acts.get(e.name)!;
  let fn: N | null = isFn(e) ? e : e.type === "Identifier" && ctx.handlers.has(e.name) ? ctx.handlers.get(e.name)! : null;
  if (!fn) return null;
  const stmts: N[] = fn.body.type === "BlockStatement" ? fn.body.body : [{ type: "ExpressionStatement", expression: fn.body }];
  const steps: Step[] = [];
  for (const st of stmts) {
    if (st.type !== "ExpressionStatement" || st.expression.type !== "CallExpression") return null;
    const call = st.expression;
    const callee = call.callee.type === "Identifier" ? call.callee.name : "";
    const arg = call.arguments[0] as N | undefined;
    if (ctx.setters.has(callee) && arg) {
      const key = ctx.setters.get(callee)!;
      let val = arg;
      const local = [...ctx.state].find(([, k]) => k === key)?.[0] ?? key;
      // setX(prev => prev + 1): prev is the variable.
      if (isFn(arg) && arg.params[0]?.type === "Identifier" && arg.body.type !== "BlockStatement") { const prev = arg.params[0].name; val = JSON.parse(JSON.stringify(arg.body).replace(new RegExp(`"name":"${prev}"`, "g"), `"name":"${local}"`)) as N; }
      const isVar = (x: N) => x.type === "Identifier" && x.name === local;
      if (val.type === "BinaryExpression" && (val.operator === "+" || val.operator === "-") && ((isVar(val.left) && val.right.type === "Literal" && typeof val.right.value === "number") || (val.operator === "+" && isVar(val.right) && val.left.type === "Literal" && typeof val.left.value === "number"))) {
        const by = Number((isVar(val.left) ? val.right : val.left).value);
        steps.push({ kind: "increment", key, by: val.operator === "-" ? -by : by });
      } else if (val.type === "UnaryExpression" && val.operator === "!" && isVar(val.argument)) steps.push({ kind: "toggleState", key });
      else { try { steps.push({ kind: "setState", key, value: evalLit(val, ctx.consts) }); } catch { const f = toFormula(val, ctx); if (f === null) return null; steps.push({ kind: "setState", key, value: clean(f), formula: true }); } }
      continue;
    }
    if (ctx.acts?.has(callee) && !call.arguments.length) { steps.push({ kind: "runAction", action: ctx.acts.get(callee)! }); continue; }
    if (ctx.navigators.has(callee) && arg?.type === "Literal" && typeof arg.value === "string") { steps.push({ kind: "navigate", to: arg.value }); continue; }
    if ((callee === "alert" || (call.callee.type === "MemberExpression" && call.callee.object.name === "window" && call.callee.property.name === "alert")) && arg) { const m = arg.type === "Literal" ? String(arg.value) : null; if (m === null) return null; steps.push({ kind: "showToast", message: m }); continue; }
    if (call.callee.type === "MemberExpression" && call.callee.object.name === "console") continue;
    return null;
  }
  if (!steps.length) return null;
  const act: Action = { id: newId("act"), name: `${ctx.comp}: ${e.type === "Identifier" ? e.name : steps.map((s) => s.kind === "navigate" ? `go to ${s.to}` : s.kind === "showToast" ? "message" : `${s.kind === "increment" ? (Number(s.by) < 0 ? "minus" : "plus") : s.kind === "toggleState" ? "toggle" : "set"} ${"key" in s ? s.key : ""}`).join(", ")}`, steps };
  ctx.logic.actions.push(act);
  return act.id;
}

/** list.map((item, i) => <…/>) → a repeater over that list (a list variable for constant data). */
function rowKids(e: N, ctx: Ctx): Node[] {
  const fn = e.arguments[0];
  const body = fn.body.type === "BlockStatement" ? (fn.body.body.length === 1 && fn.body.body[0].type === "ReturnStatement" ? fn.body.body[0].argument : null) : fn.body;
  const b = body?.type === "ParenthesizedExpression" ? body.expression : body;
  if (!b || (b.type !== "JSXElement" && b.type !== "JSXFragment")) throw new NotStatic("a list row that runs code");
  const p0 = fn.params[0], p1 = fn.params[1];
  if (p0 && p0.type !== "Identifier") throw new NotStatic("a list row that destructures its item");
  const inner: Ctx = { ...ctx, item: { name: p0?.name ?? "_", index: p1?.type === "Identifier" ? p1.name : null } };
  const kidPlaced: Node[] = [];
  return treeToNodes(jsxToTree([b], inner, kidPlaced), kidPlaced);
}
function repeater(e: N, ctx: Ctx, placed: Node[]): HtmlTree {
  const list = e.callee.object;
  // v1.2c: a list that's also a CMS collection (its items have their own pages) → a collection list.
  const col = list.type === "Identifier" ? ctx.collOf(ctx.consts.get(list.name)) : null;
  if (col) {
    const node = createNode("layout.collectionList", { props: { collection: col, emptyText: "" }, style: { css: "display: contents" }, children: rowKids(e, ctx) });
    placed.push(node);
    return { tag: "#node", attrs: { i: String(placed.length - 1) }, children: [] };
  }
  let key: string | null = null;
  if (list.type === "Identifier" && ctx.state.has(list.name)) key = ctx.state.get(list.name)!;
  else if (list.type === "Identifier" && Array.isArray(ctx.consts.get(list.name))) {
    const init = ctx.consts.get(list.name) as unknown[];
    key = ctx.logic!.taken.has(list.name) ? `${ctx.comp.charAt(0).toLowerCase()}${ctx.comp.slice(1)}${list.name.charAt(0).toUpperCase()}${list.name.slice(1)}` : list.name;
    if (!ctx.logic!.vars.some((v) => v.key === key)) {
      ctx.logic!.taken.add(key!);
      const first = init[0];
      ctx.logic!.vars.push({ key, type: "list", initial: init, ...(first && typeof first === "object" ? { item: "object" as const, fields: Object.entries(first as Record<string, unknown>).map(([k, v]) => ({ key: k, type: typeOf(v) === "number" ? "number" as const : typeOf(v) === "boolean" ? "boolean" as const : "string" as const })) } : { item: typeof first === "number" ? "number" as const : typeof first === "boolean" ? "boolean" as const : "string" as const }) } as StateVar);
    }
  }
  if (!key) throw new NotStatic("renders a list from data Wren can't see yet");
  const kids = rowKids(e, ctx);
  const node = createNode("layout.repeat", { props: { emptyText: "" }, bind: { source: `state.${key}` }, style: { css: "display: contents" }, children: kids });
  placed.push(node);
  return { tag: "#node", attrs: { i: String(placed.length - 1) }, children: [] };
}

/** v1.2c: onChange={e => setX(e.target.value)} (or .checked, Number(...)) → the variable the field writes. */
function twoWayOf(e: N, ctx: Ctx, checkKind = false): { key: string; checked: boolean } | null {
  const fn: N | null = isFn(e) ? e : e.type === "Identifier" && ctx.handlers.has(e.name) ? ctx.handlers.get(e.name)! : null;
  if (!fn) return null;
  const ev = fn.params[0]?.type === "Identifier" ? fn.params[0].name : null;
  const body = fn.body.type === "BlockStatement" ? (fn.body.body.length === 1 && fn.body.body[0].type === "ExpressionStatement" ? fn.body.body[0].expression : null) : fn.body;
  if (!ev || !body || body.type !== "CallExpression" || body.callee.type !== "Identifier" || !ctx.setters.has(body.callee.name)) return null;
  let a: N | undefined = body.arguments[0];
  if (a?.type === "CallExpression" && a.callee.type === "Identifier" && /^(Number|parseInt|parseFloat)$/.test(a.callee.name)) a = a.arguments[0];
  const target = (x: N | undefined, prop: string) => x?.type === "MemberExpression" && !x.computed && x.property.name === prop && (x.object.type === "MemberExpression" && !x.object.computed && /^(target|currentTarget)$/.test(x.object.property.name) && x.object.object.type === "Identifier" && x.object.object.name === ev);
  // v1.2j: MUI's (event, value) / (event, checked) and Chakra v3's { checked } / { value } details.
  const second = fn.params[1]?.type === "Identifier" ? fn.params[1].name : null;
  if (a?.type === "UnaryExpression" && a.operator === "!" && a.argument.type === "UnaryExpression" && a.argument.operator === "!") a = a.argument.argument;
  if (second && a?.type === "Identifier" && a.name === second) return { key: ctx.setters.get(body.callee.name)!, checked: checkKind };
  if (a?.type === "MemberExpression" && !a.computed && a.object.type === "Identifier" && a.object.name === ev && /^(checked|value)$/.test(a.property.name)) return { key: ctx.setters.get(body.callee.name)!, checked: a.property.name === "checked" };
  if (target(a, "value")) return { key: ctx.setters.get(body.callee.name)!, checked: false };
  if (target(a, "checked")) return { key: ctx.setters.get(body.callee.name)!, checked: true };
  return null;
}

/** v1.2c: a CMS page's item: which constant list, which field matches which address parameter. */
interface RecordHit { rows: unknown[]; list: string; field: string; param: string }
/** (p) => p.slug === slug (either side, String()/Number() around either) → { field: "slug", param: "slug" }. */
function findHit(fn: N | undefined, params: Map<string, string>, paramsObj: string | null): { field: string; param: string } | null {
  if (!fn || !isFn(fn) || fn.params[0]?.type !== "Identifier") return null;
  const p = fn.params[0].name;
  const ret = fn.body.type === "BlockStatement" ? (fn.body.body.length === 1 && fn.body.body[0].type === "ReturnStatement" ? fn.body.body[0].argument : null) : fn.body;
  if (!ret || ret.type !== "BinaryExpression" || !/^={2,3}$/.test(ret.operator)) return null;
  const bare = (x: N): N => (x.type === "CallExpression" && x.callee.type === "Identifier" && /^(String|Number|parseInt|parseFloat)$/.test(x.callee.name) && x.arguments.length >= 1 ? bare(x.arguments[0]) : x.type === "ParenthesizedExpression" ? bare(x.expression) : x);
  const side = (x: N): { field?: string; param?: string } => {
    const b = bare(x);
    if (b.type === "MemberExpression" && !b.computed && b.object.type === "Identifier" && b.object.name === p) return { field: b.property.name };
    if (b.type === "Identifier" && params.has(b.name)) return { param: params.get(b.name)! };
    if (b.type === "MemberExpression" && !b.computed && b.object.type === "Identifier" && b.object.name === paramsObj) return { param: b.property.name };
    return {};
  };
  const a = side(ret.left), b = side(ret.right);
  const field = a.field ?? b.field, param = a.param ?? b.param;
  return field && param ? { field, param } : null;
}

type Req = Extract<Step, { kind: "apiRequest" }>;
/**
 * v1.2c: a page-load effect (useEffect(..., [])) → the steps of a Wren action: fetch() → API request, the JSON (or a
 * field of it) → variables via the request's response map, setters with values → set variable, catch → on error.
 */
function effectSteps(fn: N, ctx: Ctx): Step[] | null {
  const locals = new Map<string, N>();
  const resp = new Map<string, Req>();
  const data = new Map<string, { req: Req; path: string }>();
  const lets = new Set<string>();
  const unAwait = (n: N): N => (n?.type === "AwaitExpression" ? unAwait(n.argument) : n?.type === "ParenthesizedExpression" ? unAwait(n.expression) : n);
  const urlOf = (n: N | undefined): string | null => {
    if (!n) return null;
    if (n.type === "Literal" && typeof n.value === "string") return n.value;
    if (n.type === "Identifier" && typeof ctx.consts.get(n.name) === "string") return String(ctx.consts.get(n.name));
    if (n.type === "TemplateLiteral") { let out = ""; for (let i = 0; i < n.quasis.length; i++) { out += n.quasis[i].value.cooked; if (n.expressions[i]) { const e = n.expressions[i]; const c = e.type === "Identifier" && typeof ctx.consts.get(e.name) === "string" ? String(ctx.consts.get(e.name)) : null; if (c !== null) { out += c; continue; } const f = toFormula(e, ctx); if (f === null) return null; out += `{${clean(f)}}`; } } return out; }
    return null;
  };
  const fetchOf = (raw: N): Req | null => {
    const n = unAwait(raw);
    if (n?.type !== "CallExpression" || n.callee.type !== "Identifier" || n.callee.name !== "fetch") return null;
    const url = urlOf(n.arguments[0]);
    if (url === null) return null;
    let method = "GET";
    const o = n.arguments[1];
    if (o) {
      if (o.type !== "ObjectExpression") return null;
      for (const p of o.properties as N[]) { const k = p.key?.name ?? p.key?.value; if (k === "method" && p.value.type === "Literal") method = String(p.value.value).toUpperCase(); else if (k !== "signal" && k !== "cache" && k !== "credentials") return null; }
    }
    return { kind: "apiRequest", method: method as Req["method"], url, map: [] };
  };
  const pathOf = (n: N): { req: Req; path: string } | null => {
    if (n.type === "Identifier") return data.get(n.name) ?? null;
    if (n.type === "MemberExpression" && !n.computed) { const o = pathOf(n.object); return o ? { req: o.req, path: [o.path, n.property.name].filter(Boolean).join(".") } : null; }
    return null;
  };
  const isJson = (n: N): string | null => { const c = unAwait(n); return c?.type === "CallExpression" && c.callee.type === "MemberExpression" && c.callee.property.name === "json" && !c.arguments.length && c.callee.object.type === "Identifier" ? c.callee.object.name : null; };
  const setter = (call: N, into: Step[]): boolean => {
    const key = ctx.setters.get(call.callee.name)!;
    const arg = call.arguments[0];
    if (!arg) return false;
    const hit = pathOf(arg);
    if (hit) { hit.req.map!.push({ path: hit.path, key }); return true; }
    try { into.push({ kind: "setState", key, value: evalLit(arg, ctx.consts) }); return true; } catch { /* a formula */ }
    const f = toFormula(arg, ctx);
    if (f === null) return false;
    into.push({ kind: "setState", key, value: clean(f), formula: true });
    return true;
  };
  const chain = (expr: N, into: Step[]): boolean => {
    const calls: { kind: string; fn: N }[] = [];
    let cur = expr;
    while (cur.type === "CallExpression" && cur.callee.type === "MemberExpression" && /^(then|catch|finally)$/.test(cur.callee.property.name)) { calls.unshift({ kind: cur.callee.property.name, fn: cur.arguments[0] }); cur = cur.callee.object; }
    const req = fetchOf(cur);
    if (!req) return false;
    into.push(req);
    let stage: "response" | "data" = "response";
    for (const c of calls) {
      if (c.kind === "then") {
        if (c.fn?.type === "Identifier" && ctx.setters.has(c.fn.name) && stage === "data") { req.map!.push({ path: "", key: ctx.setters.get(c.fn.name)! }); continue; }
        if (!isFn(c.fn)) return false;
        const p = c.fn.params[0]?.type === "Identifier" ? c.fn.params[0].name : null;
        const ret = c.fn.body.type === "BlockStatement" ? (c.fn.body.body.length === 1 && c.fn.body.body[0].type === "ReturnStatement" ? c.fn.body.body[0].argument : null) : c.fn.body;
        if (stage === "response" && p && ret && isJson(ret) === p) { stage = "data"; continue; }
        if (stage !== "data" || !p) return false;
        data.set(p, { req, path: "" });
        if (!body(c.fn.body.type === "BlockStatement" ? c.fn.body.body : [{ type: "ExpressionStatement", expression: c.fn.body }], into)) return false;
      } else if (c.kind === "catch") {
        if (!isFn(c.fn)) return false;
        const err: Step[] = [];
        if (!body(c.fn.body.type === "BlockStatement" ? c.fn.body.body : [{ type: "ExpressionStatement", expression: c.fn.body }], err)) return false;
        req.onError = err;
      } else if (isFn(c.fn) && !body(c.fn.body.type === "BlockStatement" ? c.fn.body.body : [{ type: "ExpressionStatement", expression: c.fn.body }], into)) return false;
    }
    return true;
  };
  const body = (stmts: N[], into: Step[]): boolean => {
    for (const st of stmts) {
      if (st.type === "EmptyStatement") continue;
      if (st.type === "FunctionDeclaration" && st.id) { locals.set(st.id.name, st); continue; }
      if (st.type === "ReturnStatement") { if (!st.argument || isFn(st.argument)) continue; return false; }
      if (st.type === "IfStatement") {
        // if (!res.ok) throw …, if (cancelled) return: guards Wren's requests already have.
        const names: string[] = []; some(st.test, (x) => { if (x.type === "Identifier") names.push(x.name); return false; });
        const guard = names.length && names.every((x) => resp.has(x) || lets.has(x) || data.has(x) || x === "ok" || x === "Error");
        const exits = (x: N): boolean => x.type === "ThrowStatement" || x.type === "ReturnStatement" || (x.type === "BlockStatement" && x.body.every(exits));
        if (guard && exits(st.consequent) && !st.alternate) continue;
        if (guard && names.every((x) => lets.has(x))) { if (!body(st.consequent.type === "BlockStatement" ? st.consequent.body : [st.consequent], into)) return false; continue; }
        return false;
      }
      if (st.type === "TryStatement") {
        const inner: Step[] = [];
        if (!body(st.block.body, inner)) return false;
        if (st.handler) { const err: Step[] = []; if (!body(st.handler.body.body, err)) return false; for (const x of inner) if (x.kind === "apiRequest") x.onError = err; }
        into.push(...inner);
        if (st.finalizer && !body(st.finalizer.body, into)) return false;
        continue;
      }
      if (st.type === "VariableDeclaration") {
        for (const d of st.declarations as N[]) {
          const init = d.init ? unAwait(d.init) : null;
          if (st.kind === "let" && d.id.type === "Identifier" && (!init || init.type === "Literal")) { lets.add(d.id.name); continue; }
          if (d.id.type === "Identifier" && init && isFn(init)) { locals.set(d.id.name, init); continue; }
          if (d.id.type === "Identifier" && init?.type === "NewExpression" && init.callee.name === "AbortController") { lets.add(d.id.name); continue; }
          if (!init) return false;
          const req = fetchOf(init);
          if (req && d.id.type === "Identifier") { into.push(req); resp.set(d.id.name, req); continue; }
          const j = isJson(init);
          let src: { req: Req; path: string } | null = j && resp.has(j) ? { req: resp.get(j)!, path: "" } : null;
          if (!src && init.type === "CallExpression" && init.callee.type === "MemberExpression" && init.callee.property.name === "json") { const r2 = fetchOf(init.callee.object); if (r2) { into.push(r2); src = { req: r2, path: "" }; } }
          if (!src) src = pathOf(init);
          if (!src) return false;
          if (d.id.type === "Identifier") { data.set(d.id.name, src); continue; }
          if (d.id.type === "ObjectPattern") { for (const pr of d.id.properties as N[]) { if (pr.type !== "Property" || pr.value.type !== "Identifier") return false; data.set(pr.value.name, { req: src.req, path: [src.path, pr.key.name ?? pr.key.value].filter(Boolean).join(".") }); } continue; }
          return false;
        }
        continue;
      }
      if (st.type !== "ExpressionStatement") return false;
      const ex = unAwait(st.expression);
      if (ex.type === "CallExpression") {
        if (ex.callee.type === "Identifier" && ctx.setters.has(ex.callee.name)) { if (!setter(ex, into)) return false; continue; }
        if (ex.callee.type === "Identifier" && locals.has(ex.callee.name) && !ex.arguments.length) { const f = locals.get(ex.callee.name)!; if (!body(f.body.type === "BlockStatement" ? f.body.body : [{ type: "ExpressionStatement", expression: f.body }], into)) return false; continue; }
        if (isFn(unAwait(ex.callee)) && !ex.arguments.length) { const f = unAwait(ex.callee); if (!body(f.body.type === "BlockStatement" ? f.body.body : [{ type: "ExpressionStatement", expression: f.body }], into)) return false; continue; }
        if (ex.callee.type === "MemberExpression" && ex.callee.object.type === "Identifier" && ex.callee.object.name === "console") continue;
        if (ex.callee.type === "MemberExpression" && ex.callee.property.name === "abort") continue;
        if (chain(ex, into)) continue;
      }
      if (ex.type === "AssignmentExpression" && ex.left.type === "Identifier" && lets.has(ex.left.name)) continue;
      return false;
    }
    return true;
  };
  const steps: Step[] = [];
  if (!body(fn.body.type === "BlockStatement" ? fn.body.body : [{ type: "ExpressionStatement", expression: fn.body }], steps)) return null;
  return steps.some((x) => x.kind === "apiRequest" || x.kind === "setState") ? steps : null;
}

/* ------------------------------------------------------------------ JSX → layers */
class NotStatic extends Error {}
const TOK = (k: string) => `\u0001${k}\u0001`;
const TOK_RE = /\u0001([^\u0001]+)\u0001/;

const REACT_TO_HTML: Record<string, string> = { className: "class", htmlFor: "for", tabIndex: "tabindex", readOnly: "readonly", maxLength: "maxlength", minLength: "minlength", colSpan: "colspan", rowSpan: "rowspan", contentEditable: "contenteditable", crossOrigin: "crossorigin", autoComplete: "autocomplete", autoFocus: "autofocus", autoPlay: "autoplay", srcSet: "srcset", dateTime: "datetime", frameBorder: "frameborder", allowFullScreen: "allowfullscreen", playsInline: "playsinline", noValidate: "novalidate", encType: "enctype", hrefLang: "hreflang", referrerPolicy: "referrerpolicy", spellCheck: "spellcheck", inputMode: "inputmode", enterKeyHint: "enterkeyhint", accessKey: "accesskey", charSet: "charset", defaultValue: "value", defaultChecked: "checked" };
const UNITLESS = new Set(["opacity", "zIndex", "fontWeight", "lineHeight", "flex", "flexGrow", "flexShrink", "order", "zoom", "gridRow", "gridColumn", "gridArea", "aspectRatio", "columnCount", "scale", "animationIterationCount", "fillOpacity", "strokeOpacity", "strokeWidth", "orphans", "widows", "tabSize"]);
const SVG_KEBAB = /^(stroke|fill|font|text|stop|clip|marker|color|flood|lighting|dominant|alignment|baseline|glyph|image|letter|word|writing|pointer|shape|vector|paint|overline|underline|strikethrough|unicode|units|horiz|vert|enable|glyph)[A-Z]/;
/** React prop name → the HTML / SVG attribute. */
function htmlName(name: string): string {
  if (REACT_TO_HTML[name]) return REACT_TO_HTML[name]!;
  if (name === "xlinkHref") return "xlink:href";
  if (/^xml[A-Z]/.test(name)) return `xml:${name.slice(3).toLowerCase()}`;
  if (SVG_KEBAB.test(name)) return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  return name;
}
const kebab = (k: string) => (k.startsWith("--") ? k : k.replace(/^(Webkit|Moz|ms)/, (m) => `-${m.toLowerCase()}`).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));

/** v1.2b: what a page's own logic became (variables + actions), shared across the import. */
interface Logic { vars: StateVar[]; actions: Action[]; taken: Set<string>; init?: Map<string, unknown> }
const BIND = (f: string) => `\u0003${f}\u0003`;
const BIND_RE = /^\u0003([\s\S]*)\u0003$/;

interface Ctx {
  mod: Mod;
  /** v1.2b: useState values (local name → variable key) + their setters, consts, handlers, the list row in scope. */
  state: Map<string, string>;
  setters: Map<string, string>;
  consts: Map<string, unknown>;
  handlers: Map<string, N>;
  navigators: Set<string>;
  item: { name: string; index: string | null } | null;
  /** CSS module imports: local name → class map. */
  cssMods: Map<string, Record<string, string>>;
  logic: Logic | null;
  comp: string;
  /** v1.2c: CMS pages: the local holding this page's item (const post = posts.find(...)) + address params (local → item field). */
  record: string | null;
  params: Map<string, string>;
  paramsObj: string | null;
  /** A constant list that became a CMS collection → its id. */
  collOf: (rows: unknown) => string | null;
  slot: boolean;
  /** Props of the component being converted: name → default (string). */
  props: Map<string, string> | null;
  propsObj: string | null;
  /** Identifiers bound to imported images in this module → asset paths. */
  assetIds: Map<string, string>;
  use(name: string, attrs: Record<string, string>, childCount: number, elem: N): Node;
  /** v1.2g: static styled-components / Emotion styled tags this module can use (local or imported): name → tag + class. */
  styledTag?: (name: string) => { tag: string; cls: string } | null;
  /** v1.2h: locals that are Wren actions already (store actions, a query's refetch). */
  acts?: Map<string, string>;
  counts: { elements: number; handlers: number };
}

function literal(v: N, ctx: Ctx): string | null {
  if (v.type === "Literal" && (typeof v.value === "string" || typeof v.value === "number")) return String(v.value);
  // CSS modules: styles.card → the scoped class.
  if (v.type === "MemberExpression" && v.object.type === "Identifier" && ctx.cssMods.has(v.object.name)) { const k = v.computed ? (v.property.type === "Literal" ? String(v.property.value) : null) : v.property.name; const c = k ? ctx.cssMods.get(v.object.name)![k] : undefined; if (c) return c; }
  if (v.type === "TemplateLiteral" && v.expressions.length && v.expressions.every((e: N) => e.type === "MemberExpression" && e.object.type === "Identifier" && ctx.cssMods.has(e.object.name))) return v.quasis.map((q: N, i: number) => q.value.cooked + (v.expressions[i] ? literal(v.expressions[i], ctx) ?? "" : "")).join("");
  if (v.type === "Identifier" && ctx.consts.has(v.name) && ["string", "number"].includes(typeof ctx.consts.get(v.name))) return String(ctx.consts.get(v.name));
  if (v.type === "TemplateLiteral" && v.expressions.length === 0) return v.quasis.map((q: N) => q.value.cooked).join("");
  if (v.type === "Identifier" && ctx.assetIds.has(v.name)) return `\u0002${ctx.assetIds.get(v.name)}`;
  if (v.type === "Identifier" && ctx.props?.has(v.name)) return TOK(v.name);
  if (v.type === "MemberExpression" && !v.computed && v.object.type === "Identifier" && v.object.name === ctx.propsObj) { ctx.props?.set(v.property.name, ctx.props.get(v.property.name) ?? ""); return TOK(v.property.name); }
  // A value that changes: bound to a formula over variables / the list row.
  if (ctx.logic || ctx.item || ctx.record) { const f = toFormula(v, ctx); if (f !== null && /[A-Za-z_]/.test(f) && !/^'[^']*'$|^-?\d/.test(f)) return BIND(f); }
  return null;
}

function styleString(obj: N, ctx: Ctx): string {
  if (obj.type !== "ObjectExpression") throw new NotStatic("a computed style");
  return (obj.properties as N[]).map((p) => {
    if (p.type !== "Property" || p.computed) throw new NotStatic("a computed style");
    const key = p.key.type === "Identifier" ? p.key.name : String(p.key.value);
    const v = p.value;
    const val = v.type === "Literal" && typeof v.value === "number" ? (v.value === 0 || UNITLESS.has(key) ? String(v.value) : `${v.value}px`) : literal(v, ctx);
    if (val === null || TOK_RE.test(val)) throw new NotStatic("a style from a value");
    return `${kebab(key)}: ${val}`;
  }).join("; ");
}

function tagOf(n: N): string {
  if (n.type === "JSXIdentifier") return n.name;
  if (n.type === "JSXMemberExpression") return `${tagOf(n.object)}.${n.property.name}`;
  if (n.type === "JSXNamespacedName") return `${n.namespace.name}:${n.name.name}`;
  return "";
}

/** One JSX child list → HtmlTree items (strings, elements, placeholders for components). */
function jsxToTree(list: N[], ctx: Ctx, placed: Node[]): (HtmlTree | string)[] {
  const out: (HtmlTree | string)[] = [];
  for (const c of list) {
    if (c.type === "JSXText") { const t = cleanJsxText(c.value); if (t) out.push(t); continue; }
    if (c.type === "JSXExpressionContainer") {
      const e = c.expression;
      if (e.type === "JSXEmptyExpression" || (e.type === "Literal" && (e.value === null || e.value === false || e.value === true)) || (e.type === "Identifier" && e.name === "undefined")) continue;
      if (e.type === "JSXElement" || e.type === "JSXFragment") { out.push(...jsxToTree([e], ctx, placed)); continue; }
      if (ctx.slot && e.type === "Identifier" && e.name === "children") { out.push({ tag: "#slot", attrs: {}, children: [] }); continue; }
      // v1.2b: {cond && <A />}, {cond ? <A /> : <B />} → Show when rules on the layers.
      const jsxy = (x: N | null | undefined) => !!x && (x.type === "JSXElement" || x.type === "JSXFragment" || (x.type === "Literal" && x.value === null));
      if ((ctx.logic || ctx.item || ctx.record) && e.type === "LogicalExpression" && e.operator === "&&" && jsxy(e.right)) { out.push(...when(jsxToTree([e.right], ctx, placed), condOf(e.left, ctx))); continue; }
      if ((ctx.logic || ctx.item || ctx.record) && e.type === "ConditionalExpression" && jsxy(e.consequent) && jsxy(e.alternate)) {
        const c = condOf(e.test, ctx);
        if (e.consequent.type !== "Literal") out.push(...when(jsxToTree([e.consequent], ctx, placed), c));
        if (e.alternate.type !== "Literal") out.push(...when(jsxToTree([e.alternate], ctx, placed), negate(c)));
        continue;
      }
      // v1.2b: {list.map((item, i) => <li>…</li>)} → a repeater over a list variable.
      if (!ctx.item && e.type === "CallExpression" && e.callee.type === "MemberExpression" && e.callee.property.name === "map" && isFn(e.arguments[0]) && (ctx.logic || (e.callee.object.type === "Identifier" && ctx.collOf(ctx.consts.get(e.callee.object.name))))) {
        out.push(repeater(e, ctx, placed));
        continue;
      }
      const v = literal(e, ctx);
      if (v === null) throw new NotStatic(e.type === "CallExpression" && e.callee.type === "MemberExpression" && e.callee.property.name === "map" ? "renders a list from data" : e.type === "ConditionalExpression" || e.type === "LogicalExpression" ? "shows things conditionally" : "shows a computed value");
      out.push(TOK_RE.test(v) || BIND_RE.test(v) ? { tag: "#text", attrs: {}, children: [v] } : v);
      continue;
    }
    if (c.type === "JSXFragment") { out.push(...jsxToTree(c.children, ctx, placed)); continue; }
    if (c.type !== "JSXElement") throw new NotStatic(`a ${c.type}`);
    out.push(element(c, ctx, placed));
  }
  return out;
}

function element(el: N, ctx: Ctx, placed: Node[]): HtmlTree {
  ctx.counts.elements++;
  let tag = tagOf(el.openingElement.name);
  const attrs: Record<string, string> = {};
  let attrList = el.openingElement.attributes as N[];
  // Wrappers that only provide context (QueryClientProvider client={qc}, ThemeProvider theme={…}): their props aren't markup.
  if (passThrough(ctx.mod, tag) || noMarkup(ctx.mod, tag)) attrList = [];
  // v1.2g: Framer Motion: <motion.div initial={…} animate={…}> → a plain <div> with Wren's appear effect.
  const mimp = ctx.mod.imports.get(tag.split(".")[0]!);
  if (/^(motion|m)\.[a-z]/.test(tag) && mimp && /^(framer-motion|motion\/react|motion|motion\/react-client)$/.test(mimp.from)) {
    tag = tag.split(".")[1]!;
    const get = (n: string) => attrList.find((a) => a.type === "JSXAttribute" && a.name.name === n)?.value?.expression as N | undefined;
    try {
      const ini = get("initial") ? evalLit(get("initial")!, ctx.consts) as Record<string, number> : null;
      const tr = (get("transition") ? evalLit(get("transition")!, ctx.consts) : null) as Record<string, number> | null;
      if (ini && typeof ini === "object") {
        const y = Number(ini.y ?? 0), x = Number(ini.x ?? 0);
        const preset = y > 0 ? "slideUp" : y < 0 ? "slideDown" : x > 0 ? "slideLeft" : x < 0 ? "slideRight" : ini.scale !== undefined && Number(ini.scale) < 1 ? "scale" : typeof ini.filter === "string" && /blur/.test(String(ini.filter)) ? "blur" : "fade";
        const dist = Math.abs(y || x);
        attrs["data-wren-appear"] = JSON.stringify({ preset, duration: Math.round(Number(tr?.duration ?? 0.4) * 1000), delay: Math.round(Number(tr?.delay ?? 0) * 1000), ...(dist ? { distance: dist } : {}) });
      }
    } catch { /* a computed animation: no appear effect, the layer still comes in */ }
    attrList = attrList.filter((a) => !(a.type === "JSXAttribute" && MOTION_ATTRS.has(String(a.name.name))));
  }
  // v1.2i: presentational MUI / Chakra / Recharts components → the HTML + CSS they draw, as layers.
  const snap = libSnapshot(el, tag, ctx, placed);
  if (snap) return snap;
  for (const a of attrList) {
    if (a.type === "JSXSpreadAttribute") throw new NotStatic("spreads props onto an element");
    const name = a.name.type === "JSXNamespacedName" ? `${a.name.namespace.name}:${a.name.name.name}` : String(a.name.name);
    if (/^on[A-Z]/.test(name)) {
      ctx.counts.handlers++;
      // v1.2c: onChange={e => setX(e.target.value)} on a field → the field saves to the variable (two-way).
      if ((name === "onChange" || name === "onInput") && /^(input|textarea|select)$/.test(tag) && ctx.logic && a.value?.type === "JSXExpressionContainer") {
        const two = twoWayOf(a.value.expression, ctx);
        if (two) { attrs["data-wren-two"] = JSON.stringify(two); continue; }
      }
      // v1.2b: clicks that set state / navigate / alert → a Wren action.
      const act = name === "onClick" && ctx.logic && a.value?.type === "JSXExpressionContainer" ? actionOf(a.value.expression, ctx) : null;
      if (!act) throw new NotStatic(name === "onClick" ? "has a click handler Wren can't read yet" : `handles ${name.slice(2).toLowerCase()} events`);
      attrs["data-wren-click"] = act;
      continue;
    }
    if (name === "key") continue;
    if (name === "ref" || name === "dangerouslySetInnerHTML") throw new NotStatic(`uses ${name}`);
    let value: string | null;
    if (a.value === null) value = "";
    else if (a.value.type === "Literal") value = String(a.value.value);
    else if (a.value.type === "JSXExpressionContainer") {
      const e = a.value.expression;
      if (name === "style") value = styleString(e, ctx);
      else if (e.type === "Literal" && typeof e.value === "boolean") { if (!e.value) continue; value = ""; }
      else value = literal(e, ctx);
      if (value === null) throw new NotStatic(`works out "${name}" while it runs`);
    } else throw new NotStatic(`a markup-valued "${name}"`);
    attrs[/^[A-Z]/.test(tag) || tag.includes(".") ? name : htmlName(name)] = value;
  }
  if (attrs["data-wren-two"]) { delete attrs.value; delete attrs.checked; }
  // Library components with a plain HTML meaning.
  const imp = ctx.mod.imports.get(tag.split(".")[0]!);
  if ((tag === "Link" || tag === "NavLink") && imp && /react-router|next\/link|@tanstack\/react-router|wouter/.test(imp.from)) { tag = "a"; attrs.href = attrs.to ?? attrs.href ?? "/"; delete attrs.to; delete attrs.end; delete attrs.replace; delete attrs.prefetch; if (attrs.className !== undefined) { attrs.class = attrs.className; delete attrs.className; } }
  if (tag === "Image" && imp && /next\/image/.test(imp.from)) { tag = "img"; for (const k of ["priority", "fill", "quality", "placeholder", "blurDataURL", "loader", "unoptimized"]) delete attrs[k]; if (attrs.className !== undefined) { attrs.class = attrs.className; delete attrs.className; } }
  // v1.2g: Lucide icons → the same SVG Lucide draws (an editable SVG layer).
  if (imp && imp.from === "lucide-react" && !tag.includes(".")) {
    const id = lucideName(imp.name === "default" ? tag : imp.name);
    if (id) return lucideSvg(id, attrs);
  }
  // v1.2g: styled-components / Emotion with fixed CSS → the plain tag with its class (the CSS is in the site stylesheet).
  const sty = /^[A-Z]/.test(tag) && ctx.styledTag ? ctx.styledTag(tag) : null;
  if (sty) {
    if (sty.tag === "#global") return { tag: "#fragment", attrs: {}, children: [] };
    for (const k of Object.keys(attrs)) if (k.startsWith("$") || k === "theme") delete attrs[k];
    const own = attrs.className ?? attrs.class;
    delete attrs.className;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(attrs)) out[k === "as" ? "data-wren-as" : htmlName(k)] = v;
    const t = out["data-wren-as"] && /^[a-z][\w-]*$/.test(out["data-wren-as"]) ? out["data-wren-as"] : sty.tag;
    delete out["data-wren-as"];
    out.class = [sty.cls, own].filter(Boolean).join(" ");
    let kids2 = jsxToTree(el.children, ctx, placed);
    const only2 = kids2.length === 1 && typeof kids2[0] !== "string" && kids2[0]!.tag === "#text" && !kids2[0]!.attrs["data-wren-if"] ? kids2[0]!.children : kids2;
    kids2 = only2;
    return { tag: t, attrs: out, children: kids2 };
  }
  if (tag === "Fragment" || tag === "React.Fragment") return { tag: "#fragment", attrs: {}, children: jsxToTree(el.children, ctx, placed) };
  if (/^[A-Z]/.test(tag) || tag.includes(".")) {
    // A component: a Wren component copy / code component in its place.
    const kids = el.children.filter((c: N) => !(c.type === "JSXText" && !c.value.trim()));
    const node = ctx.use(tag, attrs, kids.length, el);
    placed.push(node);
    return { tag: "#node", attrs: { i: String(placed.length - 1) }, children: [] };
  }
  let kids = jsxToTree(el.children, ctx, placed);
  // {children}: this element is the component's slot.
  if (kids.some((k) => typeof k !== "string" && k.tag === "#slot")) {
    if (kids.filter((k) => !(typeof k === "string" && !k.trim())).length !== 1) throw new NotStatic("puts its children between other things");
    attrs["data-wren-slot"] = "children"; kids = [];
  }
  // A lone prop value is the element's own text (one layer, not a text run inside it).
  const only = kids.length === 1 && typeof kids[0] !== "string" && kids[0]!.tag === "#text" && !kids[0]!.attrs["data-wren-if"] ? kids[0]!.children : kids;
  return { tag, attrs, children: only };
}

const MOTION_ATTRS = new Set(["initial", "animate", "exit", "transition", "variants", "whileHover", "whileTap", "whileFocus", "whileInView", "whileDrag", "viewport", "layout", "layoutId", "drag", "dragConstraints", "dragElastic", "custom", "onAnimationComplete", "onAnimationStart", "onHoverStart", "onHoverEnd", "onViewportEnter", "onViewportLeave"]);
/** v1.2g: a Lucide icon as the SVG Lucide renders (size, color, strokeWidth, className kept). */
function lucideSvg(id: string, attrs: Record<string, string>): HtmlTree {
  const size = attrs.size ?? "24";
  const kids: HtmlTree[] = [...ICON_PATHS[id]!.matchAll(/<(\w+)\s([^>]*?)\/>/g)].map((m) => ({ tag: m[1]!, attrs: Object.fromEntries([...m[2]!.matchAll(/([\w-]+)='([^']*)'/g)].map((a) => [a[1]!, a[2]!])), children: [] }));
  const out: Record<string, string> = { xmlns: "http://www.w3.org/2000/svg", width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: attrs.color ?? "currentColor", "stroke-width": attrs.strokeWidth ?? attrs["stroke-width"] ?? "2", "stroke-linecap": "round", "stroke-linejoin": "round", class: [`lucide lucide-${id}`, attrs.className ?? attrs.class].filter(Boolean).join(" "), "aria-hidden": "true" };
  for (const [k, v] of Object.entries(attrs)) if (!["size", "color", "strokeWidth", "className", "class", "absoluteStrokeWidth"].includes(k)) out[htmlName(k)] = v;
  return { tag: "svg", attrs: out, children: kids };
}

/** v1.2g: module-level styled tags with fixed CSS (const Card = styled.div`…`, styled("a")`…`, createGlobalStyle`…`). */
const STYLED_FROM = /^(styled-components|@emotion\/styled|@emotion\/react)$/;
function styledDecls(mod: Mod, consts: Map<string, unknown>): { tags: Map<string, { tag: string; cls: string; css: string; exportName: string | null }>; why: Map<string, string> } {
  const tags = new Map<string, { tag: string; cls: string; css: string; exportName: string | null }>();
  const why = new Map<string, string>();
  const styledLocal = [...mod.imports].filter(([, i]) => STYLED_FROM.test(i.from) && (i.name === "default" || i.name === "styled")).map(([l]) => l);
  const globalLocal = [...mod.imports].filter(([, i]) => i.from === "styled-components" && i.name === "createGlobalStyle").map(([l]) => l);
  if (!styledLocal.length && !globalLocal.length) return { tags, why };
  for (const st of (mod.ast?.body ?? []) as N[]) {
    const exp = st.type === "ExportNamedDeclaration";
    const d = exp ? st.declaration : st;
    if (d?.type !== "VariableDeclaration") continue;
    for (const v of d.declarations as N[]) {
      if (v.id.type !== "Identifier" || v.init?.type !== "TaggedTemplateExpression") continue;
      const t = v.init.tag;
      let tag: string | null = null;
      if (t.type === "MemberExpression" && t.object.type === "Identifier" && styledLocal.includes(t.object.name) && !t.computed) tag = t.property.name;
      else if (t.type === "CallExpression" && t.callee.type === "Identifier" && styledLocal.includes(t.callee.name) && t.arguments[0]?.type === "Literal" && typeof t.arguments[0].value === "string") tag = t.arguments[0].value;
      else if (t.type === "Identifier" && globalLocal.includes(t.name)) tag = "#global";
      if (!tag) { if (t.type !== "Identifier") why.set(v.id.name, "styles another component or uses .attrs()"); continue; }
      const q = v.init.quasi;
      let text = "";
      let ok = true;
      for (let i = 0; i < q.quasis.length; i++) {
        text += q.quasis[i].value.cooked ?? "";
        const e = q.expressions[i];
        if (!e) continue;
        try { const x = evalLit(e, consts); if (typeof x === "string" || typeof x === "number") text += String(x); else ok = false; } catch { ok = false; }
      }
      if (!ok) { why.set(v.id.name, "its CSS changes with props"); continue; }
      const exportName = exp ? v.id.name : null;
      const cls = `sc-${v.id.name}-${Math.abs([...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36)}`;
      tags.set(v.id.name, { tag, cls, css: tag === "#global" ? text.trim() : scopeCss(cls, text), exportName });
    }
  }
  for (const st of (mod.ast?.body ?? []) as N[]) if (st.type === "ExportDefaultDeclaration" && st.declaration.type === "Identifier" && tags.has(st.declaration.name)) tags.get(st.declaration.name)!.exportName ??= "default";
  return { tags, why };
}

/** JSX text whitespace, the way React's compilers trim it. */
function cleanJsxText(raw: string): string {
  const lines = raw.split(/\r\n|\n|\r/);
  let last = 0;
  lines.forEach((l, i) => { if (/[^ \t]/.test(l)) last = i; });
  let out = "";
  lines.forEach((line, i) => {
    let l = line.replace(/\t/g, " ");
    if (i !== 0) l = l.replace(/^[ ]+/, "");
    if (i !== lines.length - 1) l = l.replace(/[ ]+$/, "");
    if (l) { if (i !== last) l += " "; out += l; }
  });
  return out;
}

/** Markers riding on attributes → the layer's own fields (bound text, Show when, click action). */
function markers(n: Node, at: Record<string, string>): Node {
  const attrs = { ...(n.props.attrs as Record<string, string> | undefined ?? {}) };
  let out: Node = n;
  const text = typeof n.props.text === "string" ? BIND_RE.exec(n.props.text) : null;
  if (text) out = { ...out, props: { ...out.props, text: "" }, bind: { ...(out.bind ?? {}), text: text[1]!.startsWith("item") || text[1]!.startsWith("state.") ? text[1]! : `=${text[1]}` } };
  if (at["data-wren-if"]) { out = { ...out, visibleIf: JSON.parse(at["data-wren-if"]) as Condition[] }; delete attrs["data-wren-if"]; }
  if (at["data-wren-click"]) { out = { ...out, props: { ...out.props, onClick: at["data-wren-click"] } }; delete attrs["data-wren-click"]; }
  if (at["data-wren-appear"]) { out = { ...out, effects: { ...(out.effects ?? {}), appear: JSON.parse(at["data-wren-appear"]) } }; delete attrs["data-wren-appear"]; }
  if (attrs["data-wren-two"]) { const t = JSON.parse(attrs["data-wren-two"]) as { key: string; checked: boolean }; out = { ...out, bind: { ...(out.bind ?? {}), [t.checked ? "checked" : "value"]: `state.${t.key}` } }; delete attrs["data-wren-two"]; }
  // v1.2c: attributes worked out from variables / the row → attribute bindings (href, src, class, disabled…).
  for (const [k, v] of Object.entries(attrs)) {
    const b = BIND_RE.exec(v);
    if (!b) continue;
    if (k === "style" || !(n.type === "html.element" || n.type === "html.svg")) throw new NotStatic(`works out "${k}" while it runs`);
    delete attrs[k];
    out = { ...out, bind: { ...(out.bind ?? {}), [`attr.${k}`]: /^(item|state)(\.[\w.]+)?$/.test(b[1]!) ? b[1]! : `=${b[1]}` } };
  }
  return n.type === "html.element" || n.type === "html.svg" ? { ...out, props: { ...out.props, attrs } } : out;
}

/** HtmlTree (with fragments + component placeholders) → layers. */
function treeToNodes(items: (HtmlTree | string)[], placed: Node[]): Node[] {
  const flat = (list: (HtmlTree | string)[]): (HtmlTree | string)[] => list.flatMap((x) => (typeof x !== "string" && x.tag === "#fragment" ? flat(x.children) : [typeof x === "string" ? x : { ...x, children: flat(x.children) }]));
  // Component placeholders ride through htmlTreeToNodes as <wren-node> custom elements, then get swapped in.
  const mark = (list: (HtmlTree | string)[]): (HtmlTree | string)[] => list.map((x) => (typeof x === "string" ? x : x.tag === "#node" ? { tag: "wren-node", attrs: { ...x.attrs, "data-i": x.attrs.i! }, children: [] } : x.tag === "#text" ? { tag: "wren-text", attrs: x.attrs, children: x.children } : { ...x, children: mark(x.children) }));
  const res = htmlTreeToNodes(mark(flat(items)), (type, props, children) => createNode(type, { props, children }));
  const swap = (n: Node): Node => {
    const at = (n.props.attrs ?? {}) as Record<string, string>;
    let out: Node;
    if (n.type === "html.element" && n.props.tag === "wren-node") { out = placed[Number(at["data-i"])]!; if (at["data-wren-if"]) out = { ...out, visibleIf: JSON.parse(at["data-wren-if"]) as Condition[] }; return out; }
    out = n.type === "html.element" && n.props.tag === "wren-text" ? { ...n, props: { ...n.props, tag: "#text", attrs: {} } } : n.children ? { ...n, children: n.children.map(swap) } : n;
    return markers(out, at);
  };
  return res.nodes.map(swap);
}

/* ------------------------------------------------------------------ the import */
/** Wren's base stylesheet sets a font, colours, margins + border-box; an imported app starts from the browser's own. */
const IMPORT_BASE = `/* Wren import: the browser's own defaults under the app's CSS (Wren's base styles step back) */
*, *::before, *::after { box-sizing: revert; }
html, body { margin: revert; min-height: revert; }
body { font-family: revert; background: revert; color: revert; font-size: revert; -webkit-font-smoothing: revert; }
h1, h2, h3, h4 { font-family: revert; letter-spacing: revert; }
img { max-width: revert; }`;
/**
 * The app's own class names that Wren's stylesheet also styles (.btn, .cols-3…): what Wren's rule sets goes back to the
 * browser's default first, so only the app's CSS for that class applies. Same specificity, later in the cascade.
 */
function clashes(source: string): string[] {
  const rules = new Map<string, Set<string>>();
  for (const m of WREN_BASE_CSS.replace(/@media[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, "").matchAll(/(?<=(?:^|[}/])\s*)\.([a-z][\w-]*)\s*\{([^}]*)\}/g)) {
    const cls = m[1]!;
    if (/^(b|l|el|nb|field|auth|cp|fx|wren)(-|_|$)/.test(cls) || /__|--/.test(cls)) continue;
    const props = rules.get(cls) ?? new Set<string>();
    for (const d of m[2]!.split(";")) { const k = d.split(":")[0]!.trim(); if (/^[a-z-]+$/.test(k)) props.add(k); }
    rules.set(cls, props);
  }
  const used = new Set(source.match(/[A-Za-z][\w-]*/g) ?? []);
  const out: string[] = [];
  for (const [cls, props] of rules) if (used.has(cls) && new RegExp(`["'\`\\s.]${cls}(["'\`\\s{:,]|$)`).test(source)) out.push(`.${cls} { ${[...props].map((k) => `${k}: revert`).join("; ")}; }`);
  return out.length ? [`/* Wren import: classes your app shares with Wren's stylesheet start from the browser's defaults */\n${out.join("\n")}`] : [];
}
/** v1.2h: a library's provider (react-redux Provider, ChakraProvider, MUI ThemeProvider, TooltipProvider…) only gives context. */
const PROVIDER_FROM = /^(react-redux|@reduxjs\/toolkit|@chakra-ui\/|@mui\/|@material-ui\/|@emotion\/|styled-components|@tanstack\/|react-query|swr|react-hook-form|@radix-ui\/|radix-ui|next-themes|@mantine\/|react-helmet-async|jotai|recoil|@apollo\/client|urql)/;
/** v1.2h: elements that draw nothing (their effect is global styles or scripts). */
const NO_MARKUP = /^(CssBaseline|ScopedCssBaseline|ColorModeScript|Toaster|CSSReset|CSSPolyfill|ReactQueryDevtools|Analytics|SpeedInsights)$/;
export const LIB_CSS = new Map<string, string>();
const MUI_BASELINE = `/* MUI CssBaseline */\nhtml { -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; box-sizing: border-box; -webkit-text-size-adjust: 100%; }\n*, *::before, *::after { box-sizing: inherit; }\nstrong, b { font-weight: 700; }\nbody { margin: 0; color: rgba(0, 0, 0, 0.87); font-family: "Roboto", "Helvetica", "Arial", sans-serif; font-weight: 400; font-size: 1rem; line-height: 1.5; letter-spacing: 0.00938em; background-color: #fff; }`;
function passThrough(mod: Mod, tag: string): boolean {
  if (TRANSPARENT.test(tag)) return true;
  const imp = mod.imports.get(tag.split(".")[0]!);
  return !!imp && PROVIDER_FROM.test(imp.from) && (/Provider$/.test(tag) || /^(Provider|ChakraProvider)$/.test(imp.name));
}
function noMarkup(mod: Mod, tag: string): boolean {
  const imp = mod.imports.get(tag.split(".")[0]!);
  if (!imp || !NO_MARKUP.test(imp.name === "default" ? tag : imp.name)) return false;
  if (/CssBaseline/.test(tag) && /^@mui\/|^@material-ui\//.test(imp.from)) LIB_CSS.set("mui-baseline", MUI_BASELINE);
  return true;
}
const TRANSPARENT = /^(BrowserRouter|HashRouter|MemoryRouter|Router|StrictMode|React\.StrictMode|Fragment|React\.Fragment|Suspense|React\.Suspense|QueryClientProvider|ThemeProvider|SWRConfig|MotionConfig|LazyMotion|AnimatePresence|LayoutGroup|StyleSheetManager)$/;
const OUTLET = /^(Routes|Switch|Outlet|RouterProvider)$/;

function codeProps(params: N[]): CodeProp[] {
  const p = params[0];
  if (!p || p.type !== "ObjectPattern") return [];
  const out: CodeProp[] = [];
  for (const prop of p.properties as N[]) {
    if (prop.type !== "Property" || prop.key.type !== "Identifier" || prop.key.name === "children" || prop.key.name === "className") continue;
    const def = prop.value.type === "AssignmentPattern" ? prop.value.right : null;
    const lit = def?.type === "Literal" ? def.value : undefined;
    out.push({ key: prop.key.name, type: typeof lit === "number" ? "number" : typeof lit === "boolean" ? "boolean" : "string", ...(lit !== undefined && lit !== null ? { default: lit } : {}) });
  }
  return out;
}

export function importReact(input: ImportInput): ImportResult {
  const files = normalizeFiles(input.files);
  LIB_CSS.clear(); SNAPPED.clear();
  const at = new Date().toISOString();
  const items: ImportReport["items"] = [];
  const counts: ImportReport["counts"] = { elements: 0, components: 0, code: 0, pages: 0, styles: 0, assets: 0, handlers: 0, state: 0 };
  const assets: ImportAsset[] = [];

  // A Wren export comes back exactly: its project file + its uploaded files under their own ids.
  const wrenFile = ["wren.project.json", "builder.project.json", "web/builder.project.json"].find((k) => files[k]);
  if (wrenFile) {
    const raw = JSON.parse(dec.decode(files[wrenFile])) as { wren?: number; project?: Project } & Project;
    const p0 = (raw.wren && raw.project ? raw.project : raw) as Project;
    const { git: _g, importReport: _r, ...rest } = p0;
    const web = wrenFile.startsWith("web/") ? "web/" : "";
    for (const a of p0.assets ?? []) {
      const backupPath = `${web}public/.jxcode-backup/${encodeURIComponent(a.id)}`;
      const hit = files[backupPath] ? backupPath : Object.keys(files).find((k) => k.startsWith(`${web}public/`) && k.endsWith(`/${a.name}`)) ?? Object.keys(files).find((k) => k.includes(`/${a.id}`));
      if (hit) assets.push({ path: hit, bytes: files[hit]!, mime: a.mime, ref: `asset:${a.id}` });
    }
    const project: Project = { ...(rest as Project), id: newId("prj"), version: (p0.version ?? 1) + 1 };
    items.push({ path: wrenFile, outcome: "layers", note: "A Wren export: the project comes back exactly as it was exported" });
    for (const a of p0.assets ?? []) if (!assets.some((x) => x.ref === `asset:${a.id}`)) items.push({ path: a.name, outcome: "skipped", note: "This file wasn't in the export" });
    counts.pages = project.pages.length; counts.components = project.components?.length ?? 0; counts.code = project.codeComponents?.length ?? 0; counts.assets = assets.length;
    const report: ImportReport = { source: input.source, at, kind: "wren", items, counts };
    return { project: { ...project, importReport: report }, report, assets };
  }

  const text: Record<string, string> = {};
  const binary: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(files)) {
    if (SOURCE.test(k) || isStyleFile(k) || /\.(json|html|md|txt|svg)$/i.test(k)) text[k] = dec.decode(v);
    if (isAssetFile(k)) binary[k] = v;
  }
  KIT_FILES = text;
  let pkg: { name?: string; dependencies?: Record<string, string> } = {};
  try { if (text["package.json"]) pkg = JSON.parse(text["package.json"]!) as typeof pkg; } catch { items.push({ path: "package.json", outcome: "skipped", note: "Not valid JSON" }); }
  const packages = Object.fromEntries(Object.entries(pkg.dependencies ?? {}).filter(([k]) => k !== "react" && k !== "react-dom"));

  // Files: public/ + imported images become Assets.
  const refOf = new Map<string, string>();
  for (const [k, v] of Object.entries(binary)) {
    if (k.endsWith(".svg") && !/^public\/|\/assets?\//.test(k) && !k.startsWith("src/")) continue;
    const ref = `asset:${newId("ast")}`;
    assets.push({ path: k, bytes: v, mime: mimeOf(k), ref });
    refOf.set(k, ref);
    if (k.startsWith("public/")) refOf.set(k.slice(6), ref);
    items.push({ path: k, outcome: "asset", note: "Into Assets" });
  }
  counts.assets = assets.length;

  // Modules.
  const mods = new Map<string, Mod>();
  for (const [k, v] of Object.entries(text)) {
    if (!SOURCE.test(k) || CONFIG.test(k) || /^(scripts|server|api|functions)\//.test(k)) continue;
    const m = parseModule(k, v);
    mods.set(k, m);
    if (m.error) items.push({ path: k, outcome: "kept", note: `Couldn't read it (${m.error}): kept as written` });
  }
  const comps = [...mods.values()].flatMap(componentsOf);
  const compOf = (mod: Mod, tag: string): Comp | null => {
    const local = comps.find((c) => c.mod === mod && c.name === tag);
    if (local) return local;
    const imp = mod.imports.get(tag);
    if (!imp) return null;
    const path = resolveModule(text, mod.path, imp.from);
    const target = path ? mods.get(path) : undefined;
    if (!target) return null;
    return comps.find((c) => c.mod === target && (imp.name === "default" ? c.exportName === "default" : c.exportName === imp.name || c.name === imp.name)) ?? null;
  };
  // v1.2g: styled-components / Emotion tags with fixed CSS, per module (resolved through imports too).
  const styledCache = new Map<Mod, ReturnType<typeof styledDecls>>();
  const styledOf = (mod: Mod) => { let x = styledCache.get(mod); if (!x) { x = styledDecls(mod, modConstsEarly(mod)); styledCache.set(mod, x); } return x; };
  const styledLookup = (mod: Mod, name: string): { tag: string; cls: string } | null => {
    const own = styledOf(mod).tags.get(name);
    if (own) return own;
    const imp = mod.imports.get(name);
    if (!imp) return null;
    const path = resolveModule(text, mod.path, imp.from);
    const target = path ? mods.get(path) : undefined;
    if (!target) return null;
    for (const t of styledOf(target).tags.values()) if (t.exportName === (imp.name === "default" ? "default" : imp.name)) return t;
    return null;
  };
  const modConstsEarly = (mod: Mod): Map<string, unknown> => {
    const m = new Map<string, unknown>();
    for (const st of (mod.ast?.body ?? []) as N[]) {
      const d = st.type === "ExportNamedDeclaration" ? st.declaration : st;
      if (d?.type !== "VariableDeclaration" || d.kind !== "const") continue;
      for (const v of d.declarations as N[]) if (v.id.type === "Identifier" && v.init && !isFn(v.init)) { try { m.set(v.id.name, evalLit(v.init, m)); } catch { /* not data */ } }
    }
    return m;
  };
  const assetIdsOf = (mod: Mod) => {
    const m = new Map<string, string>();
    for (const [local, imp] of mod.imports) { const path = resolveModule(text, mod.path, imp.from, Object.fromEntries(Object.keys(binary).map((k) => [k, ""]))); if (path && refOf.has(path)) m.set(local, refOf.get(path)!); }
    return m;
  };

  const logic: Logic = { vars: [], actions: [], taken: new Set() };
  /** Top-level constant data of a module (const plans = [...]). */
  const constCache = new Map<string, Map<string, unknown>>();
  const colls = new Map<unknown, Collection>();
  const modConsts = (mod: Mod): Map<string, unknown> => {
    const hit = constCache.get(mod.path);
    if (hit) return hit;
    const m = new Map<string, unknown>();
    constCache.set(mod.path, m);
    // v1.2c: data imported from other files (import { posts } from "./data", import posts from "./posts.json").
    for (const [local, imp] of mod.imports) {
      const path = resolveModule(text, mod.path, imp.from);
      if (!path) continue;
      if (/\.json$/.test(path) && text[path] !== undefined) { try { const j = JSON.parse(text[path]!) as Record<string, unknown>; m.set(local, imp.name === "default" ? j : j?.[imp.name]); } catch { /* not JSON */ } continue; }
      const target = mods.get(path);
      if (!target || target === mod) continue;
      const v = modConsts(target).get(imp.name === "default" ? " default" : imp.name);
      if (v !== undefined) m.set(local, v);
    }
    for (const st of (mod.ast?.body ?? []) as N[]) {
      const d = st.type === "ExportNamedDeclaration" ? st.declaration : st;
      if (d?.type !== "VariableDeclaration" || d.kind !== "const") continue;
      for (const v of d.declarations as N[]) if (v.id.type === "Identifier" && v.init && !isFn(v.init)) { try { m.set(v.id.name, evalLit(v.init, m)); } catch { /* not data */ } }
    }
    for (const st of (mod.ast?.body ?? []) as N[]) if (st.type === "ExportDefaultDeclaration" && /^(ArrayExpression|ObjectExpression|Identifier)$/.test(st.declaration.type)) { try { m.set(" default", evalLit(st.declaration, m)); } catch { /* not data */ } }
    return m;
  };
  /* ---------------------------------------------------------------- v1.2h stores + queries */
  const topDecl = (mod: Mod, name: string): N | null => {
    for (const st of (mod.ast?.body ?? []) as N[]) {
      const d = st.type === "ExportNamedDeclaration" ? st.declaration : st.type === "ExportDefaultDeclaration" ? null : st;
      if (d?.type === "VariableDeclaration") for (const v of d.declarations as N[]) if (v.id.type === "Identifier" && v.id.name === name) return v.init;
      if (d?.type === "FunctionDeclaration" && d.id?.name === name) return d;
    }
    return null;
  };
  /** A top-level binding, followed through imports + re-exports. */
  const bindingOf = (mod: Mod, name: string, depth = 0): { init: N; mod: Mod; name: string } | null => {
    const own = topDecl(mod, name);
    if (own) return { init: own, mod, name };
    const imp = mod.imports.get(name);
    if (!imp || depth > 4) return null;
    const path = resolveModule(text, mod.path, imp.from);
    const target = path ? mods.get(path) : undefined;
    if (!target) return null;
    if (imp.name === "default") {
      for (const st of (target.ast?.body ?? []) as N[]) if (st.type === "ExportDefaultDeclaration") { const d = st.declaration; return d.type === "Identifier" ? bindingOf(target, d.name, depth + 1) : { init: d, mod: target, name }; }
      return null;
    }
    if (topDecl(target, imp.name)) return bindingOf(target, imp.name, depth + 1);
    for (const st of (target.ast?.body ?? []) as N[]) if (st.type === "ExportNamedDeclaration" && !st.declaration && !st.source) for (const sp of st.specifiers as N[]) if ((sp.exported.name ?? sp.exported.value) === imp.name) return bindingOf(target, sp.local.name, depth + 1);
    return null;
  };
  const bareCtx = (mod: Mod, consts: Map<string, unknown>, comp: string): Ctx => ({ mod, state: new Map(), setters: new Map(), consts, handlers: new Map(), navigators: new Set(), item: null, cssMods: new Map(), logic, comp, record: null, params: new Map(), paramsObj: null, collOf: () => null, slot: false, props: null, propsObj: null, assetIds: new Map(), use: () => { throw new NotStatic("uses a component"); }, counts });
  const unparen = (x: N | null | undefined): N | null => { let y = x ?? null; while (y?.type === "ParenthesizedExpression") y = y.expression; return y; };
  const returned = (body: N): N | null => { if (body.type !== "BlockStatement") return unparen(body); const r = (body.body as N[]).find((st) => st.type === "ReturnStatement"); return unparen(r?.argument); };
  const deep = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
  const ident = (name: string): N => ({ type: "Identifier", name }) as unknown as N;
  const callOf = (callee: N, args: N[]): N => ({ type: "CallExpression", callee, arguments: args, optional: false }) as unknown as N;
  const exprSt = (e: N): N => ({ type: "ExpressionStatement", expression: e }) as unknown as N;
  /** A store made with Zustand's create(): one variable per value, one action per value-setting function. */
  interface StoreInfo { name: string; fields: Map<string, string>; acts: Map<string, string | null>; why: Map<string, string>; vars: string[]; actIds: string[] }
  const stores = new Map<string, StoreInfo | string>();
  const storeOf = (mod: Mod, hook: string): StoreInfo | string | null => {
    const b = bindingOf(mod, hook);
    if (!b || b.init?.type !== "CallExpression") return null;
    const fromZ = (local: string) => { const i = b.mod.imports.get(local); return !!i && /^zustand(\/|$)/.test(i.from) && /^(create|default)$/.test(i.name); };
    const call = b.init;
    let initFn: N | null;
    if (call.callee.type === "CallExpression" && call.callee.callee.type === "Identifier" && fromZ(call.callee.callee.name) && !call.callee.arguments.length) initFn = call.arguments[0];
    else if (call.callee.type === "Identifier" && fromZ(call.callee.name)) initFn = call.arguments[0];
    else return null;
    const id = `${b.mod.path}#${b.name}`;
    const hit = stores.get(id);
    if (hit && (typeof hit === "string" || (hit.vars.every((k) => logic.vars.some((v) => v.key === k)) && hit.actIds.every((a) => logic.actions.some((x) => x.id === a))))) return hit;
    const fail = (why: string) => { stores.set(id, why); return why; };
    let extra: N | null = null;
    while (initFn?.type === "CallExpression" && initFn.callee.type === "Identifier") {
      const w = initFn.callee.name;
      if (w === "combine") { extra = initFn.arguments[0]; initFn = initFn.arguments[1]; continue; }
      if (/^(persist|devtools|subscribeWithSelector|immer)$/.test(w)) { initFn = initFn.arguments[0]; continue; }
      break;
    }
    if (!initFn || !isFn(initFn)) return fail(`its ${b.name} store is set up in a way Wren can't read yet`);
    const setName = initFn.params[0]?.type === "Identifier" ? initFn.params[0].name : "set";
    const getName = initFn.params[1]?.type === "Identifier" ? initFn.params[1].name : "get";
    const obj = returned(initFn.body);
    if (obj?.type !== "ObjectExpression") return fail(`its ${b.name} store is set up in a way Wren can't read yet`);
    const props = [...(extra?.type === "ObjectExpression" ? extra.properties : []), ...obj.properties] as N[];
    const consts = modConsts(b.mod);
    const info: StoreInfo = { name: b.name, fields: new Map(), acts: new Map(), why: new Map(), vars: [], actIds: [] };
    const fns: [string, N][] = [];
    const made: StateVar[] = [];
    for (const pr of props) {
      if (pr.type !== "Property" || pr.computed) return fail(`its ${b.name} store has computed keys`);
      const k = pr.key.name ?? String(pr.key.value);
      if (isFn(pr.value)) { fns.push([k, pr.value]); continue; }
      let value: unknown;
      try { value = evalLit(pr.value, consts); } catch { return fail(`its ${b.name} store works out ${k} while it runs`); }
      let key = k, n = 2;
      while (logic.taken.has(key)) key = `${k}${n++}`;
      logic.taken.add(key);
      info.fields.set(k, key); info.vars.push(key);
      made.push(varFor(key, value));
    }
    logic.vars.push(...made);
    const sctx = bareCtx(b.mod, consts, b.name);
    for (const [f, key] of info.fields) { sctx.state.set(`__st_${f}`, key); sctx.setters.set(`__set_${f}`, key); }
    for (const [k, fn] of fns) {
      const no = (why: string) => { info.acts.set(k, null); info.why.set(k, why); };
      if (fn.params.length) { no(`calls ${b.name}.${k}, which takes arguments`); continue; }
      const stmts: N[] = fn.body.type === "BlockStatement" ? fn.body.body : [exprSt(fn.body)];
      const out: N[] = [];
      let ok = true;
      for (const st of stmts) {
        const ex = st.type === "ExpressionStatement" ? st.expression : null;
        if (ex?.type !== "CallExpression" || ex.callee.type !== "Identifier" || ex.callee.name !== setName || !ex.arguments[0]) { ok = false; break; }
        let a: N | null = ex.arguments[0];
        let sp: string | null = null;
        if (isFn(a)) { sp = a!.params[0]?.type === "Identifier" ? a!.params[0].name : null; a = returned(a!.body); }
        if (a?.type !== "ObjectExpression") { ok = false; break; }
        for (const pr of a.properties as N[]) {
          const f = pr.type === "Property" && !pr.computed ? pr.key.name ?? String(pr.key.value) : null;
          if (!f || !info.fields.has(f)) { ok = false; break; }
          const holder = { type: "Holder", v: deep(pr.value) } as unknown as N;
          replaceNodes(holder, (x) => x.type === "MemberExpression" && !x.computed && info.fields.has(x.property.name) && ((sp && x.object.type === "Identifier" && x.object.name === sp) || (x.object.type === "CallExpression" && x.object.callee.type === "Identifier" && x.object.callee.name === getName && !x.object.arguments.length)) ? ident(`__st_${x.property.name}`) : null);
          out.push(exprSt(callOf(ident(`__set_${f}`), [holder.v])));
        }
        if (!ok) break;
      }
      if (!ok || !out.length) { no(`calls ${b.name}.${k}, which does more than set values`); continue; }
      const aid = actionOf({ type: "ArrowFunctionExpression", params: [], body: { type: "BlockStatement", body: out } } as unknown as N, sctx);
      if (!aid) { no(`calls ${b.name}.${k}, which sets values Wren can't work out yet`); continue; }
      logic.actions.find((x) => x.id === aid)!.name = `${b.name}: ${k}`;
      info.acts.set(k, aid); info.actIds.push(aid);
    }
    stores.set(id, info);
    counts.state++;
    items.push({ path: b.mod.path, name: b.name, outcome: "layers", note: `Zustand store → ${info.fields.size} variable${info.fields.size === 1 ? "" : "s"} (${[...info.fields.values()].join(", ")})${info.actIds.length ? ` + ${info.actIds.length} action${info.actIds.length === 1 ? "" : "s"}` : ""}, shared by every page` });
    return info;
  };
  /** A page reading a store: its locals → the store's variables + actions. */
  const bindStore = (store: StoreInfo, pat: N, args: N[], state: Map<string, string>, acts: Map<string, string>) => {
    const pairs: [string, string][] = [];
    const sel0 = args[0];
    const sel = sel0?.type === "CallExpression" && sel0.callee.type === "Identifier" && sel0.callee.name === "useShallow" ? sel0.arguments[0] : sel0;
    const keyName = (pr: N) => pr.key.name ?? String(pr.key.value);
    if (!sel) {
      if (pat.type !== "ObjectPattern") throw new NotStatic(`reads the whole ${store.name} store as one value`);
      for (const pr of pat.properties as N[]) { if (pr.type !== "Property" || pr.value.type !== "Identifier") throw new NotStatic(`reads the ${store.name} store in an unusual shape`); pairs.push([pr.value.name, keyName(pr)]); }
    } else {
      if (!isFn(sel)) throw new NotStatic(`reads the ${store.name} store through a selector Wren can't read yet`);
      const sp = sel.params[0]?.type === "Identifier" ? sel.params[0].name : null;
      const body = returned(sel.body);
      const field = (x: N | null | undefined) => (x?.type === "MemberExpression" && !x.computed && x.object.type === "Identifier" && x.object.name === sp ? String(x.property.name) : null);
      if (pat.type === "Identifier") { const f = field(body); if (!f) throw new NotStatic(`works out a value from the ${store.name} store`); pairs.push([pat.name, f]); }
      else if (pat.type === "ArrayPattern" && body?.type === "ArrayExpression") (pat.elements as (N | null)[]).forEach((el, i) => { if (!el) return; const f = field(body.elements[i]); if (el.type !== "Identifier" || !f) throw new NotStatic(`works out a value from the ${store.name} store`); pairs.push([el.name, f]); });
      else if (pat.type === "ObjectPattern" && body?.type === "ObjectExpression") { const m = new Map<string, string>(); for (const pr of body.properties as N[]) { const f = pr.type === "Property" ? field(pr.value) : null; if (!f) throw new NotStatic(`works out a value from the ${store.name} store`); m.set(keyName(pr), f); } for (const pr of pat.properties as N[]) { if (pr.type !== "Property" || pr.value.type !== "Identifier" || !m.has(keyName(pr))) throw new NotStatic(`reads the ${store.name} store in an unusual shape`); pairs.push([pr.value.name, m.get(keyName(pr))!]); } }
      else throw new NotStatic(`reads the ${store.name} store in an unusual shape`);
    }
    for (const [local, f] of pairs) {
      if (store.fields.has(f)) state.set(local, store.fields.get(f)!);
      else if (store.acts.has(f)) { const a = store.acts.get(f); if (!a) throw new NotStatic(store.why.get(f)!); acts.set(local, a); }
      else throw new NotStatic(`reads ${f} from the ${store.name} store, which Wren can't see`);
    }
  };
  interface Query { pat: N; call: N; hook: string }
  /** useQuery / useSWR → variables for its result + flags, and a page-load action that runs the request. */
  const loadQuery = (q: Query, ctx: Ctx, root: N, compName: string): string => {
    const swr = /SWR/.test(q.hook);
    const args = q.call.arguments as N[];
    let keyNode: N | undefined, fnNode: N | undefined, opts: N | undefined;
    if (swr) [keyNode, fnNode, opts] = args;
    else if (args[0]?.type === "ObjectExpression") { opts = args[0]; for (const pr of opts.properties as N[]) { const k = pr.key?.name ?? pr.key?.value; if (k === "queryKey") keyNode = pr.value; if (k === "queryFn") fnNode = pr.value; } }
    else [keyNode, fnNode, opts] = args;
    const opt = new Map<string, N>();
    if (opts?.type === "ObjectExpression") for (const pr of opts.properties as N[]) if (pr.type === "Property") opt.set(pr.key?.name ?? String(pr.key?.value), pr.value);
    const en = opt.get("enabled");
    if (en && !(en.type === "Literal" && en.value === true)) throw new NotStatic("fetches only once something is set");
    let keyVal: unknown; try { keyVal = keyNode ? evalLit(keyNode, ctx.consts) : undefined; } catch { /* has values in it */ }
    const firstKey = Array.isArray(keyVal) ? keyVal[0] : keyVal;
    const fromKey = typeof firstKey === "string" && /^[A-Za-z_][\w-]*$/.test(firstKey) ? firstKey.replace(/-(\w)/g, (_m, c: string) => c.toUpperCase()) : null;
    // The fetching function, inlined (named functions from this file or others, SWR's fetcher(key)).
    let fx: N | null = null, fxMod = ctx.mod;
    const inline = (fn: N, callArgs: N[]): N => { const body = deep(fn.body); const subs = new Map<string, N>(); (fn.params as N[]).forEach((p, i) => { if (p.type === "Identifier" && callArgs[i]) subs.set(p.name, callArgs[i]!); }); const holder = { type: "Holder", v: body } as unknown as N; if (subs.size) replaceNodes(holder, (x) => (x.type === "Identifier" && subs.has(x.name) ? deep(subs.get(x.name)!) : null)); return { type: "ArrowFunctionExpression", params: [], async: !!fn.async, body: holder.v } as unknown as N; };
    const named = (name: string): N | null => { const b = bindingOf(ctx.mod, name); if (!b) return null; const f = b.init && isFn(b.init) ? b.init : null; if (f) fxMod = b.mod; return f; };
    if (swr) {
      if (!keyNode || keyNode.type === "ArrayExpression") throw new NotStatic("fetches with a key Wren can't read yet");
      const fetcher = !fnNode ? (JSXParser.parse("(u) => fetch(u).then((r) => r.json())", { ecmaVersion: "latest" }) as N).body[0].expression : isFn(fnNode) ? fnNode : fnNode.type === "Identifier" ? named(fnNode.name) : null;
      if (!fetcher) throw new NotStatic("fetches with a function Wren can't see");
      fx = inline(fetcher, [keyNode]);
    } else {
      const base = fnNode ? (isFn(fnNode) ? fnNode : fnNode.type === "Identifier" ? named(fnNode.name) : null) : null;
      if (!base) throw new NotStatic("fetches with a function Wren can't see");
      const only = returned(base.body);
      const call0 = only?.type === "AwaitExpression" ? only.argument : only;
      if (call0?.type === "CallExpression" && call0.callee.type === "Identifier" && call0.callee.name !== "fetch" && !(base.body.type === "BlockStatement" && base.body.body.length > 1)) { const inner = named(call0.callee.name); if (!inner) throw new NotStatic(`fetches with ${call0.callee.name}(), which Wren can't see`); fx = inline(inner, call0.arguments); }
      else fx = inline(base, []);
    }
    // return X → the result goes to the query's variables.
    const SET = "__wrenq";
    const asSet = (e: N): N[] => { const x = unparen(e?.type === "AwaitExpression" ? e.argument : e); if (x?.type === "CallExpression" && x.callee.type === "MemberExpression" && x.callee.property.name === "then") return [exprSt(callOf({ type: "MemberExpression", object: x, property: ident("then"), computed: false } as unknown as N, [ident(SET)]))]; return [{ type: "VariableDeclaration", kind: "const", declarations: [{ type: "VariableDeclarator", id: ident("__wq"), init: e }] } as unknown as N, exprSt(callOf(ident(SET), [ident("__wq")]))]; };
    const rewrite = (stmts: N[]): N[] => stmts.flatMap((st) => { if (st.type === "ReturnStatement" && st.argument && !isFn(st.argument)) return asSet(st.argument); if (st.type === "TryStatement") { st.block.body = rewrite(st.block.body); if (st.handler) st.handler.body.body = rewrite(st.handler.body.body); return [st]; } return [st]; });
    const body = fx.body.type === "BlockStatement" ? { type: "BlockStatement", body: rewrite(fx.body.body) } : { type: "BlockStatement", body: asSet(fx.body) };
    const effect = { type: "ArrowFunctionExpression", params: [], async: true, body } as unknown as N;
    // What the page reads: the result (as one variable, or one per field it uses) + loading / error flags.
    const sel = opt.get("select");
    const selBody = sel && isFn(sel) ? returned(sel.body) : null;
    const selPath: string[] = [];
    if (sel) { let x = selBody; while (x?.type === "MemberExpression" && !x.computed) { selPath.unshift(String(x.property.name)); x = x.object; } if (!(x?.type === "Identifier" && sel.params[0]?.name === x.name)) throw new NotStatic("picks from its data in a way Wren can't read yet"); }
    const names: Record<string, string> = {};
    const defaults: Record<string, N> = {};
    if (q.pat.type === "Identifier") throw new NotStatic(`reads its ${swr ? "SWR" : "query"} result as one object`);
    if (q.pat.type !== "ObjectPattern") throw new NotStatic("reads its data in an unusual shape");
    for (const pr of q.pat.properties as N[]) {
      if (pr.type !== "Property") throw new NotStatic("reads its data in an unusual shape");
      const k = pr.key.name ?? String(pr.key.value);
      const v = pr.value.type === "AssignmentPattern" ? pr.value.left : pr.value;
      if (v.type !== "Identifier") throw new NotStatic("reads its data in an unusual shape");
      if (pr.value.type === "AssignmentPattern") defaults[k] = pr.value.right;
      names[k] = v.name;
    }
    for (const k of Object.keys(names)) if (!/^(data|isLoading|isPending|isFetching|isValidating|isInitialLoading|error|isError|isSuccess|refetch|mutate)$/.test(k)) throw new NotStatic(`reads ${k} from its ${swr ? "SWR" : "query"} result`);
    const uniq2 = (k: string) => { let key = k, n = 2; while (logic.taken.has(key)) key = `${k}${n++}`; logic.taken.add(key); return key; };
    const base = fromKey ?? (names.data && names.data !== "data" ? names.data : "data");
    const map: { path: string; key: string }[] = [];
    const join = (...p: string[]) => [...selPath, ...p].filter(Boolean).join(".");
    if (names.data) {
      const local = names.data;
      // How the page uses it: only as local.field (→ a variable per field) or as a whole.
      const fields = new Set<string>(), listy = new Set<string>();
      let whole = false, wholeList = false;
      const walk = (n: N, parent: N | null, grand: N | null) => {
        if (n.type === "VariableDeclarator" && n.init === q.call) return;
        if (n.type === "Identifier" && n.name === local) {
          const isProp = parent?.type === "MemberExpression" && parent.property === n && !parent.computed;
          const isKey = parent?.type === "Property" && parent.key === n && !parent.shorthand;
          if (isProp || isKey) return;
          if (parent?.type === "MemberExpression" && parent.object === n && !parent.computed) { const f = String(parent.property.name); if (ARRAY_USE.has(f)) { whole = true; if (f === "map" || f === "length") wholeList = true; } else { fields.add(f); if (grand?.type === "MemberExpression" && grand.object === parent && ARRAY_USE.has(String(grand.property.name))) listy.add(f); } }
          else whole = true;
          return;
        }
        for (const k of Object.keys(n)) { if (k === "loc") continue; const v = (n as Record<string, unknown>)[k]; if (Array.isArray(v)) v.forEach((x) => { if (x && typeof x === "object" && typeof (x as N).type === "string") walk(x as N, n, parent); }); else if (v && typeof v === "object" && typeof (v as N).type === "string") walk(v as N, n, parent); }
      };
      walk(root, null, null);
      let init: unknown;
      if (defaults.data) { try { init = evalLit(defaults.data, ctx.consts); } catch { /* not data */ } }
      if (!whole && fields.size) {
        for (const f of fields) { const key = uniq2(f); ctx.state.set(`__wq_${local}_${f}`, key); logic.vars.push(varFor(key, listy.has(f) ? [] : "", listy.has(f) ? "list" : "string")); map.push({ path: join(f), key }); }
        replaceNodes(root, (x) => (x.type === "MemberExpression" && !x.computed && x.object.type === "Identifier" && x.object.name === local && fields.has(String(x.property.name)) ? ident(`__wq_${local}_${x.property.name}`) : null));
      } else {
        const key = uniq2(local !== "data" ? local : base);
        ctx.state.set(local, key);
        logic.vars.push(varFor(key, init ?? (wholeList ? [] : ""), wholeList || Array.isArray(init) ? "list" : undefined));
        map.push({ path: join(), key });
      }
    }
    const flag = (k: string, suffix: string, initial: unknown): string | null => { const local = names[k]; if (!local) return null; const key = uniq2(`${base}${suffix}`); ctx.state.set(local, key); logic.vars.push(varFor(key, initial)); return key; };
    const loading = ["isLoading", "isPending", "isFetching", "isValidating", "isInitialLoading"].map((k) => flag(k, "Loading", true)).filter(Boolean) as string[];
    const failed = flag("isError", "Failed", false), ok = flag("isSuccess", "Loaded", false), errKey = flag("error", "Error", "");
    if (names.error) replaceNodes(root, (x) => (x.type === "MemberExpression" && !x.computed && x.object.type === "Identifier" && x.object.name === names.error && x.property.name === "message" ? ident(names.error) : null));
    // The request itself (fetch → API request; JSON → the variables above).
    const qctx: Ctx = { ...ctx, consts: fxMod === ctx.mod ? ctx.consts : new Map([...modConsts(fxMod), ...ctx.consts]), setters: new Map([...ctx.setters, [SET, "\u0004q"]]) };
    const steps = effectSteps(effect, qctx);
    if (!steps || !steps.some((x) => x.kind === "apiRequest")) throw new NotStatic(`fetches its data in a way Wren can't read yet`);
    const expand = (list: Step[]) => { for (const st of list) if (st.kind === "apiRequest") { st.map = (st.map ?? []).flatMap((m) => (m.key === "\u0004q" ? map.map((x) => ({ path: [m.path, x.path].filter(Boolean).join("."), key: x.key })) : [m])); expand(st.onError ?? []); } };
    expand(steps);
    const after: Step[] = [...loading.map((k) => ({ kind: "setState" as const, key: k, value: false })), ...(ok ? [{ kind: "setState" as const, key: ok, value: true }] : [])];
    const onErr: Step[] = [...loading.map((k) => ({ kind: "setState" as const, key: k, value: false })), ...(failed ? [{ kind: "setState" as const, key: failed, value: true }] : []), ...(errKey ? [{ kind: "setState" as const, key: errKey, value: "Couldn't load this" }] : [])];
    for (const st of steps) if (st.kind === "apiRequest") st.onError = [...(st.onError ?? []), ...onErr];
    steps.push(...after);
    const act: Action = { id: newId("act"), name: `${compName}: load ${base}`, steps };
    logic.actions.push(act);
    if (names.refetch) ctx.acts!.set(names.refetch, act.id);
    if (names.mutate) ctx.acts!.set(names.mutate, act.id);
    counts.state++;
    return act.id;
  };
  /** The canonical hook (useQuery, useSWR…) a local name is, or null. */
  const queryHookOf = (mod: Mod, hook: string): string | null => { const i = mod.imports.get(hook); if (!i || !QUERY_FROM.test(i.from)) return null; const name = i.name === "default" ? (/^swr/.test(i.from) ? "useSWR" : "") : i.name; return QUERY_HOOK.test(name) ? name : null; };
  const cssModsOf = (mod: Mod): Map<string, Record<string, string>> => {
    const m = new Map<string, Record<string, string>>();
    for (const [local, imp] of mod.imports) { const path = resolveModule(text, mod.path, imp.from); if (path && /\.module\.(css|scss|sass|less)$/.test(path) && text[path] !== undefined && imp.name === "default") m.set(local, cssModuleMap(path, text[path]!)); }
    return m;
  };
  const components: ComponentDef[] = [];
  const codeComponents: CodeComponent[] = [];
  const taken = new Set<string>();
  const uniq = (n: string) => { let x = n, i = 2; while (taken.has(x)) x = `${n}${i++}`; taken.add(x); return x; };
  type Done = { kind: "component"; def: ComponentDef } | { kind: "code"; code: CodeComponent | null; why: string };
  const done = new Map<string, Done>();
  const busy = new Set<string>();

  const toCode = (c: Comp, why: string): Done => {
    if (!c.exportName) { items.push({ path: c.mod.path, name: c.name, outcome: "kept", note: `Runs code (${why}) and isn't exported, so it stays inside its file` }); return { kind: "code", code: null, why }; }
    const code: CodeComponent = { id: newId("code"), name: uniq(c.name), source: c.mod.text, props: codeProps(c.params), module: c.mod.path, exportName: c.exportName };
    codeComponents.push(code);
    counts.code++;
    counts.handlers += countHandlers(c.fn);
    if (some(c.fn, (n) => n.type === "CallExpression" && /^use(State|Reducer)$/.test(n.callee.name ?? n.callee.property?.name ?? ""))) counts.state++;
    items.push({ path: c.mod.path, name: c.name, outcome: "code", note: `Code component: ${why}. Runs as written` });
    return { kind: "code", code, why };
  };

  /** A component as layers (throws NotStatic), with its props as tokens. */
  function layersOf(c: Comp, outlet?: (tag: string) => Node, withLogic = false, cms = false): { nodes: Node[]; props: Map<string, string>; load: string[]; record: RecordHit | null } {
    const effects: N[] = [];
    const params = new Map<string, string>();
    let paramsObj: string | null = null, record: RecordHit | null = null, recordLocal: string | null = null;
    // v1.2b: a page's own state, constants + click handlers come along as variables + actions.
    const state = new Map<string, string>(), setters = new Map<string, string>(), handlers = new Map<string, N>(), navigators = new Set<string>();
    const consts = new Map<string, unknown>(modConsts(c.mod));
    let jsxNode: N | null = null;
    const pendingVars: StateVar[] = [];
    // v1.2h: query results get rewritten (data.items → its own variable), so work on a copy of the body.
    const fnBody: N = withLogic && c.fn.body.type === "BlockStatement" && some(c.fn.body, (n) => n.type === "CallExpression" && n.callee.type === "Identifier" && !!queryHookOf(c.mod, n.callee.name)) ? JSON.parse(JSON.stringify(c.fn.body)) as N : c.fn.body;
    const queries: Query[] = [];
    const acts = new Map<string, string>();
    if (fnBody.type === "BlockStatement") {
      for (const st of fnBody.body as N[]) {
        if (st.type === "ReturnStatement") { const a = st.argument?.type === "ParenthesizedExpression" ? st.argument.expression : st.argument; if (a && (a.type === "JSXElement" || a.type === "JSXFragment")) { jsxNode = a; break; } throw new NotStatic("returns something other than markup"); }
        if (st.type === "FunctionDeclaration" && st.id) { handlers.set(st.id.name, st); continue; }
        // v1.2c: useEffect(() => { fetch… }, []) → a page-load action.
        if (st.type === "ExpressionStatement" && st.expression.type === "CallExpression" && /^(useEffect|useLayoutEffect)$/.test(st.expression.callee.type === "MemberExpression" ? st.expression.callee.property.name : st.expression.callee.name ?? "")) {
          const [fx, deps] = st.expression.arguments as N[];
          if (withLogic && isFn(fx) && deps?.type === "ArrayExpression" && !deps.elements.length) { effects.push(fx!); continue; }
          throw new NotStatic(withLogic ? "runs an effect whenever values change" : "uses state or hooks");
        }
        // if (!post) return <NotFound />: a CMS page only opens for its items.
        if (cms && recordLocal && st.type === "IfStatement" && !st.alternate && (st.consequent.type === "ReturnStatement" || (st.consequent.type === "BlockStatement" && st.consequent.body.length === 1 && st.consequent.body[0].type === "ReturnStatement")) && some(st.test, (x) => x.type === "Identifier" && x.name === recordLocal)) continue;
        if (st.type !== "VariableDeclaration") throw new NotStatic(withLogic ? "runs code before it returns markup" : "runs code before it returns markup");
        for (const d of st.declarations as N[]) {
          const init = d.init;
          const hook = init?.type === "CallExpression" ? (init.callee.type === "MemberExpression" ? init.callee.property.name : init.callee.name) : "";
          if (hook === "useState" && withLogic && d.id.type === "ArrayPattern" && d.id.elements[0]?.type === "Identifier") {
            const local = d.id.elements[0].name;
            const value = init.arguments[0] ? evalLit(init.arguments[0], consts) : null;
            let key = local, n = 2;
            while (logic.taken.has(key)) key = `${local}${n++}`;
            logic.taken.add(key);
            state.set(local, key);
            if (d.id.elements[1]?.type === "Identifier") setters.set(d.id.elements[1].name, key);
            pendingVars.push({ key, type: typeOf(value), initial: value ?? "" } as StateVar);
            (logic.init ??= new Map()).set(key, value ?? "");
            counts.state++;
            continue;
          }
          if (hook === "useNavigate" && d.id.type === "Identifier") { navigators.add(d.id.name); continue; }
          // v1.2j: Chakra's useDisclosure() → a yes/no variable + open / close / toggle actions.
          if (hook === "useDisclosure" && withLogic && d.id.type === "ObjectPattern" && /^@chakra-ui/.test(c.mod.imports.get(init.callee.name)?.from ?? "")) {
            const names = new Map<string, string>();
            for (const pr of d.id.properties as N[]) { if (pr.type !== "Property" || pr.value.type !== "Identifier") throw new NotStatic("reads useDisclosure in an unusual shape"); names.set(String(pr.key.name ?? pr.key.value), pr.value.name); }
            let start = false;
            try { const o = init.arguments[0] ? evalLit(init.arguments[0], consts) as Record<string, unknown> : null; start = !!(o?.defaultIsOpen ?? o?.defaultOpen); } catch { /* computed: starts closed */ }
            const local = names.get("isOpen") ?? names.get("open") ?? "isOpen";
            let key = local, n = 2;
            while (logic.taken.has(key)) key = `${local}${n++}`;
            logic.taken.add(key);
            pendingVars.push({ key, type: "boolean", initial: start } as StateVar);
            counts.state++;
            for (const field of ["isOpen", "open"]) if (names.has(field)) state.set(names.get(field)!, key);
            const mk = (verb: string, step: Step) => { const act: Action = { id: newId("act"), name: `${c.name}: ${verb} ${key}`, steps: [step] }; logic.actions.push(act); return act.id; };
            for (const [field, verb, step] of [["onOpen", "open", { kind: "setState", key, value: true }], ["onClose", "close", { kind: "setState", key, value: false }], ["onToggle", "toggle", { kind: "toggleState", key }], ["setOpen", "set", null]] as [string, string, Step | null][]) {
              const nm = names.get(field);
              if (!nm) continue;
              if (step) acts.set(nm, mk(verb, step)); else setters.set(nm, key);
            }
            continue;
          }
          // v1.2c: const { slug } = useParams() → the CMS item's field.
          if (hook === "useParams" && cms) {
            if (d.id.type === "ObjectPattern") { for (const pr of d.id.properties as N[]) { if (pr.type !== "Property" || pr.value.type !== "Identifier") throw new NotStatic("reads its address in an unusual shape"); params.set(pr.value.name, pr.key.name ?? String(pr.key.value)); } continue; }
            if (d.id.type === "Identifier") { paramsObj = d.id.name; continue; }
          }
          // const post = posts.find((p) => p.slug === slug) → this page is a CMS page over posts.
          if (cms && d.id.type === "Identifier" && init?.type === "CallExpression" && init.callee.type === "MemberExpression" && init.callee.property.name === "find" && init.callee.object.type === "Identifier" && Array.isArray(consts.get(init.callee.object.name))) {
            const hit = findHit(init.arguments[0], params, paramsObj);
            if (!hit) throw new NotStatic("finds its item in a way Wren can't read yet");
            record = { rows: consts.get(init.callee.object.name) as unknown[], list: init.callee.object.name, field: hit.field, param: hit.param };
            recordLocal = d.id.name;
            continue;
          }
          // v1.2h: a Zustand store → its variables + actions; useQuery / useSWR → a page-load request.
          if (withLogic && init?.type === "CallExpression" && init.callee.type === "Identifier" && /^use[A-Z]/.test(hook)) {
            const qh = queryHookOf(c.mod, hook);
            if (qh) { queries.push({ pat: d.id, call: init, hook: qh }); continue; }
            const store = storeOf(c.mod, hook);
            if (typeof store === "string") throw new NotStatic(store);
            if (store) { bindStore(store, d.id, init.arguments, state, acts); continue; }
          }
          if (/^use[A-Z]/.test(hook)) throw new NotStatic(withLogic ? `uses ${hook}` : "uses state or hooks");
          if (d.id.type === "Identifier" && isFn(init)) { handlers.set(d.id.name, init); continue; }
          if (d.id.type === "Identifier" && init) { try { consts.set(d.id.name, evalLit(init, consts)); continue; } catch { /* not data */ } }
          throw new NotStatic("works out values before it returns markup");
        }
      }
      if (!jsxNode) throw new NotStatic("returns something other than markup");
    }
    const r = jsxNode ? { jsx: jsxNode } : returnedJsx(c.fn);
    if (!r.jsx) throw new NotStatic(r.why ?? "runs code");
    if (state.size && !withLogic) throw new NotStatic("keeps its own state per copy");
    const p0 = c.params[0];
    let props: Map<string, string> | null = null, propsObj: string | null = null;
    if (p0?.type === "Identifier") { props = new Map(); propsObj = p0.name; }
    else if (p0?.type === "ObjectPattern") {
      props = new Map();
      for (const pr of p0.properties as N[]) {
        if (pr.type !== "Property" || pr.key.type !== "Identifier") throw new NotStatic("takes the rest of its props");
        if (pr.key.name === "children") continue;
        const v = pr.value;
        const def = v.type === "AssignmentPattern" ? (v.right.type === "Literal" ? String(v.right.value ?? "") : null) : "";
        if (def === null) throw new NotStatic("has a computed default");
        if ((v.type === "AssignmentPattern" ? v.left : v).type !== "Identifier") throw new NotStatic("destructures deeply");
        props.set((v.type === "AssignmentPattern" ? v.left : v).name, def);
      }
    } else if (p0) throw new NotStatic("takes its props in an unusual shape");
    const placed: Node[] = [];
    const takesChildren = p0?.type === "ObjectPattern" && (p0.properties as N[]).some((pr) => pr.type === "Property" && pr.key.name === "children");
    const ctx: Ctx = {
      mod: c.mod, props, propsObj, assetIds: assetIdsOf(c.mod), counts, styledTag: (name: string) => styledLookup(c.mod, name),
      state, setters, consts, handlers, navigators, item: null, cssMods: cssModsOf(c.mod), logic: withLogic ? logic : null, comp: c.name, slot: takesChildren, acts,
      record: recordLocal, paramsObj, params: new Map([...params].map(([local, key]) => [local, record && key === record.param ? record.field : key])), collOf: (rows) => (rows ? colls.get(rows)?.id ?? null : null),
      use: (tag, attrs, childCount, el) => {
        if (outlet && OUTLET.test(tag)) return outlet(tag);
        if (passThrough(c.mod, tag) || noMarkup(c.mod, tag)) { const inner: Node[] = treeToNodes(jsxToTree(el.children, ctx, placed), placed); return inner.length === 1 ? inner[0]! : createNode("html.element", { props: { tag: "div", attrs: { style: "display: contents" }, text: "" }, children: inner }); }
        const target = compOf(c.mod, tag);
        if (!target) { const imp = c.mod.imports.get(tag.split(".")[0]!); throw new NotStatic(`uses <${tag}>${imp ? ` from ${imp.from}` : ""}`); }
        if (Object.values(attrs).some((v) => TOK_RE.test(v) || BIND_RE.test(v))) throw new NotStatic(`passes its own props on to <${tag}>`);
        const d = convert(target);
        const values = Object.fromEntries(Object.entries(attrs).filter(([k]) => k !== "key").map(([k, v]) => [k, v.startsWith("\u0002") ? v.slice(1) : v]));
        if (d.kind === "component") {
          const slot = d.def.props.find((x) => x.type === "slot");
          if (childCount && !slot) throw new NotStatic(`passes children to <${tag}>`);
          // Children → the component's slot (the copy's own layers).
          const fill = childCount ? treeToNodes(jsxToTree(el.children, ctx, placed), placed) : [];
          const inst = createNode("component.instance", { props: { component: d.def.id, values } });
          return slot ? { ...inst, children: [{ ...createNode("component.slot", { props: { slot: slot.key } }), children: fill }] } : inst;
        }
        if (childCount) throw new NotStatic(`passes children to <${tag}>`);
        if (!d.code) throw new NotStatic(`uses <${tag}>, which runs code inside its file`);
        const typed = Object.fromEntries(Object.entries(values).map(([k, v]) => { const t = d.code!.props.find((x) => x.key === k)?.type; return [k, t === "number" ? Number(v) : t === "boolean" ? v !== "false" : v]; }));
        return createNode("code.component", { props: { component: d.code.id, values: typed } });
      },
    };
    if (cms && !record) throw new NotStatic("its address has a parameter but it doesn't read an item from a list Wren can see");
    // Page-load effects → actions (checked before the markup, so a page that can't come in leaves nothing behind).
    const load: string[] = [];
    for (const q of queries) load.push(loadQuery(q, ctx, fnBody, c.name));
    for (const fx of effects) {
      const steps = effectSteps(fx, ctx);
      if (!steps) throw new NotStatic("runs an effect Wren can't read yet");
      const act: Action = { id: newId("act"), name: `${c.name}: on load${steps.some((x) => x.kind === "apiRequest") ? " (fetch data)" : ""}`, steps };
      logic.actions.push(act);
      load.push(act.id);
    }
    const nodes = treeToNodes(jsxToTree([r.jsx], ctx, placed), placed);
    logic.vars.push(...pendingVars);
    return { nodes: nodes.map((n) => fixAssets(n, refOf)), props: props ?? new Map(), load, record };
  }

  function convert(c: Comp): Done {
    const hit = done.get(c.key);
    if (hit) return hit;
    if (busy.has(c.key)) return toCode(c, "uses itself");
    busy.add(c.key);
    let out: Done;
    try {
      const { nodes, props } = layersOf(c);
      const root = nodes.length === 1 && nodes[0]!.type !== "component.instance" && nodes[0]!.type !== "code.component" ? nodes[0]! : createNode("html.element", { props: { tag: "div", attrs: { style: "display: contents" }, text: "" }, children: nodes });
      const def: ComponentDef = { id: newId("cmp"), name: uniq(c.name), root, props: [], variants: [] };
      def.props = propsFrom(def.root, props);
      components.push(def);
      counts.components++;
      items.push({ path: c.mod.path, name: c.name, outcome: "component", note: `Wren component${def.props.length ? ` with ${def.props.length} prop${def.props.length === 1 ? "" : "s"} (${def.props.map((p) => p.key).join(", ")})` : ""}: every layer editable` });
      out = { kind: "component", def };
    } catch (e) {
      if (!(e instanceof NotStatic)) throw e;
      out = toCode(c, e.message);
    }
    busy.delete(c.key);
    done.set(c.key, out);
    return out;
  }

  /** A page's own content: layers when its markup is static, else its code component (null: a CMS page that can't come in). */
  function pageNodes(c: Comp, cms = false): { nodes: Node[]; load: string[]; record: RecordHit | null } | null {
    const mark = logic.actions.length, vmark = logic.vars.length;
    try {
      const { nodes, load, record } = layersOf(c, undefined, true, cms);
      const a = logic.actions.length - mark, v = logic.vars.length - vmark;
      items.push({ path: c.mod.path, name: c.name, outcome: "layers", note: `${record ? `CMS page over ${record.list} (one page per item, by ${record.field})` : "Page layers"}: every element editable${v ? `; ${v} variable${v === 1 ? "" : "s"}` : ""}${a ? `, ${a} action${a === 1 ? "" : "s"}` : ""}${load.length ? " (runs on load)" : ""}` });
      return { nodes, load, record };
    } catch (e) {
      if (!(e instanceof NotStatic)) throw e;
      logic.actions.length = mark; logic.vars.length = vmark;
      // v1.2h: stores made for this page went with it (the next page that reads them makes them again).
      for (const [k, st] of stores) if (typeof st !== "string" && !st.vars.every((v) => logic.vars.some((x) => x.key === v))) { stores.delete(k); for (const v of st.vars) logic.taken.delete(v); }
      // A :param route showing a component another page already shows as layers: nothing new to make.
      if (cms && routes.pages.some((r) => r.comp === c && !r.param)) return null;
      const d = done.get(c.key) ?? toCode(c, e.message);
      done.set(c.key, d);
      if (cms) return null;
      if (d.kind === "component") return { nodes: [createNode("component.instance", { props: { component: d.def.id, values: {} } })], load: [], record: null };
      return { nodes: d.code ? [createNode("code.component", { props: { component: d.code.id, values: {} } })] : [], load: [], record: null };
    }
  }

  // Routes → pages.
  const routes = findRoutes(mods, text, compOf, comps, !!(pkg as { dependencies?: Record<string, string> }).dependencies?.next);
  const shell = routes.shell;
  const project = createProject(input.name || pkg.name || "Imported app", "typescript");
  const OUT = "wren-outlet";
  let shellNodes: Node[] | null = null;
  if (shell) {
    try { shellNodes = layersOf(shell, () => createNode("html.element", { props: { tag: OUT, attrs: {}, text: "" } })).nodes; items.push({ path: shell.mod.path, name: shell.name, outcome: "layers", note: "The app's frame (around every page): layers on every page" }); }
    catch (e) { if (!(e instanceof NotStatic)) throw e; const d = toCode(shell, e.message); done.set(shell.key, d); items.push({ path: shell.mod.path, name: shell.name, outcome: "kept", note: `The app's frame runs code (${e.message}): pages came in on their own, the frame is a code component you can place` }); }
  }
  const wrap = (content: Node[]): Node[] => {
    if (!shellNodes) return content;
    const sub = (n: Node): Node[] => (n.type === "html.element" && n.props.tag === OUT ? content : [{ ...n, ...(n.children ? { children: n.children.flatMap(sub) } : {}) }]);
    const fresh = (n: Node): Node => ({ ...n, id: newId(n.type.split(".")[1] ?? "n"), ...(n.children ? { children: n.children.map(fresh) } : {}) });
    return structuredClone(shellNodes).map(fresh).flatMap(sub);
  };
  const pages = routes.pages.length ? routes.pages : [];
  // v1.2c: CMS pages first, so lists over the same data (on any page) become collection lists.
  const built = new Map<RouteHit, ReturnType<typeof pageNodes>>();
  const collections: Collection[] = [];
  const collectionFor = (hit: RecordHit): Collection => {
    const had = colls.get(hit.rows);
    if (had) return had;
    const rows = hit.rows.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x));
    const keys = [...new Set(rows.flatMap((x) => Object.keys(x)))];
    const fieldOf = (k: string): Field => {
      const vals = rows.map((x) => x[k]).filter((v) => v !== undefined && v !== null);
      const type: Field["type"] = vals.every((v) => typeof v === "number") ? "number" : vals.every((v) => typeof v === "boolean") ? "boolean"
        : vals.every((v) => typeof v === "string" && /^(https?:)?\/?[^\s]*\.(png|jpe?g|gif|webp|avif|svg)(\?.*)?$/i.test(v)) ? "image"
        : vals.every((v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) ? "date"
        : vals.some((v) => typeof v === "string" && v.length > 140) ? "longText" : "text";
      return { key: k, label: k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase()), type, ...(k === hit.field ? { required: true } : {}) };
    };
    const col: Collection = { id: newId("col"), name: hit.list.replace(/^./, (c) => c.toUpperCase()), fields: keys.map(fieldOf), seed: rows.map((x) => structuredClone(x)) };
    colls.set(hit.rows, col);
    collections.push(col);
    return col;
  };
  for (const r of [...pages].sort((a, b) => Number(!!b.param) - Number(!!a.param))) {
    const b = r.comp ? pageNodes(r.comp, !!r.param) : { nodes: [], load: [], record: null };
    if (b?.record) collectionFor(b.record);
    built.set(r, b);
  }
  project.pages = pages.flatMap((r, i) => {
    const b = built.get(r);
    if (!b) { routes.skipped.push({ path: r.comp?.mod.path ?? r.path, note: `Route ${r.path} reads its data in code: the page stays a code component you can place` }); return []; }
    const col = b.record ? collectionFor(b.record) : null;
    const route = col && b.record ? r.path.replace(`:${r.param}`, `:${b.record.field}`) : r.path;
    const root = createNode("layout.stack", { style: { gap: 0, css: "display: block" }, children: wrap(b.nodes) });
    const titleField = col?.fields.find((f) => /^(title|name|heading)$/i.test(f.key));
    return [{ id: newId("pg"), name: r.name, route, root, ...(col ? { collection: col.id } : {}), ...(b.load.length ? { triggers: b.load.map((a) => ({ id: newId("trg"), kind: "load" as const, action: a })) } : {}), meta: { title: titleField ? `{${titleField.key}} | ${project.name}` : i === 0 ? project.name : `${r.name} | ${project.name}` } }];
  });
  if (!project.pages.length) project.pages = [{ id: newId("pg"), name: "Home", route: "/", root: createNode("layout.stack", { style: { gap: 0, css: "display: block" }, children: shellNodes ? wrap([]) : [] }), meta: { title: project.name } }];
  counts.pages = project.pages.length;
  for (const r of routes.skipped) items.push({ path: r.path, outcome: "skipped", note: r.note });

  // Everything else that's a component gets an answer too (so nothing goes unreported).
  for (const c of comps) if (!done.has(c.key) && c !== shell && !routes.pages.some((r) => r.comp === c)) { if (c.exportName) convert(c); else items.push({ path: c.mod.path, name: c.name, outcome: "kept", note: "Used only inside its own file: kept as written" }); }

  // Styles: global CSS in the order the app loads it → the site stylesheet; CSS modules stay with their code.
  const cssOrder: string[] = [];
  const seen = new Set<string>();
  const entries = [...mods.keys()].filter((k) => /(^|\/)(main|index)\.(tsx|jsx|ts|js)$|(^|\/)pages\/_app\.|(^|\/)app\/layout\./.test(k)).sort((a, b) => a.length - b.length);
  const visit = (path: string) => {
    if (seen.has(path)) return; seen.add(path);
    const m = mods.get(path);
    if (!m?.ast) return;
    for (const st of m.ast.body as N[]) {
      if (st.type !== "ImportDeclaration") continue;
      const to = resolveModule(text, path, String(st.source.value));
      if (!to) continue;
      if (isStyleFile(to)) { if (!cssOrder.includes(to)) cssOrder.push(to); } else if (mods.has(to)) visit(to);
    }
  };
  for (const e of entries.length ? entries : [...mods.keys()]) visit(e);
  for (const k of Object.keys(text)) if (isStyleFile(k) && !cssOrder.includes(k)) cssOrder.push(k);
  const css: string[] = [];
  for (const k of cssOrder) {
    if (/\.module\.css$/.test(k)) { css.push(`/* ${k} (CSS module: classes scoped as m_${k.split("/").pop()!.replace(/\.module\.css$/, "")}_*) */\n${scopeCssModule(k, text[k]!).trim()}`); counts.styles++; items.push({ path: k, outcome: "style", note: "CSS module: into the site stylesheet with its classes scoped; layers + code use the scoped names" }); continue; }
    if (!/\.css$/.test(k)) { items.push({ path: k, outcome: "kept", note: "Sass / Less: kept as written; it needs compiling (a Sass adapter comes later)" }); continue; }
    let body = text[k]!;
    // v1.2c: Tailwind → the CSS for the utility classes the app uses (classes stay on every layer as written).
    if (/@tailwind|@import\s+["']tailwindcss|@apply\s/.test(body)) {
      const cfgPath = Object.keys(text).find((x) => /(^|\/)tailwind\.config\.(js|cjs|mjs|ts)$/.test(x));
      const cand = tailwindCandidates(Object.entries(text).filter(([x]) => SOURCE.test(x) && !CONFIG.test(x) || /\.html$/.test(x)).map(([, v]) => v));
      const tw = compileTailwind(body, cand, tailwindTheme(cfgPath ? text[cfgPath] : undefined));
      body = tw.css;
      items.push({ path: k, outcome: "style", note: `Tailwind: ${tw.used} utility class${tw.used === 1 ? "" : "es"} generated into the site stylesheet${cfgPath ? ` (with ${cfgPath}'s theme)` : ""}` });
      if (cfgPath) items.push({ path: cfgPath, outcome: "kept", note: "Tailwind config: its colours, fonts, screens + spacing went into the generated CSS" });
    }
    css.push(`/* ${k} */\n${body.trim()}`);
    counts.styles++;
    items.push({ path: k, outcome: "style", note: "Into the site stylesheet" });
  }
  // v1.2g: styled-components / Emotion with fixed CSS: real classes in the stylesheet (what the library injects at runtime).
  const styledCss: string[] = [];
  for (const m of mods.values()) {
    const sd = styledOf(m);
    if (!sd.tags.size && !sd.why.size) continue;
    for (const [name, t] of sd.tags) { styledCss.push(`/* ${m.path}: ${name} (${t.tag === "#global" ? "createGlobalStyle" : `styled.${t.tag}`}) */\n${t.css}`); items.push({ path: m.path, name, outcome: "style", note: t.tag === "#global" ? "Global styles (createGlobalStyle): into the site stylesheet" : `styled.${t.tag}: a plain <${t.tag}> with the class ${t.cls}, its CSS in the site stylesheet` }); }
    for (const [name, w] of sd.why) items.push({ path: m.path, name, outcome: "kept", note: `Styled component that ${w}: kept as code (it runs through Wren's styled-components stand-in on the canvas)` });
  }
  if (styledCss.length) { css.push(styledCss.join("\n\n")); counts.styles++; }
  const libRules = [...LIB_CSS].filter(([k]) => k.startsWith("lib:")).map(([, v]) => v);
  for (const [k, v] of LIB_CSS) if (!k.startsWith("lib:")) { css.push(v); items.push({ path: k, outcome: "style", note: k === "mui-baseline" ? "MUI CssBaseline: its base styles into the site stylesheet" : "Library base styles: into the site stylesheet" }); }
  if (libRules.length) { css.push(`/* Wren import: CSS the library components draw with (MUI / Chakra / Recharts → layers) */\n${libRules.join("\n")}`); counts.styles++; }
  for (const [lib, n] of SNAPPED) items.push({ path: lib, name: LIB_LABEL[lib] ?? lib, outcome: "layers", note: `${n} ${LIB_LABEL[lib] ?? lib} component${n === 1 ? "" : "s"} → the HTML + CSS they draw, as editable layers (on iOS + Android through the stylesheet)` });
  // index.html: the head's fonts + meta (not scripts) into head code.
  const html = text["index.html"] ?? text["public/index.html"];
  const head = html ? [...(/<head[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? "").matchAll(/<link\b[^>]*>|<meta\b(?![^>]*(charset|viewport))[^>]*>/gi)].map((m) => m[0]).filter((t) => !/rel=["']?(icon|manifest|apple-touch-icon)|%PUBLIC_URL%|\/src\//i.test(t)) : [];
  const title = html ? /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() : "";

  // The source itself, kept as written (code components run from it; the export ships it under src/imported/).
  const codeFiles: Record<string, string> = {};
  for (const [k, v] of Object.entries(text)) if ((SOURCE.test(k) && !CONFIG.test(k) && !/^(scripts|server)\//.test(k)) || isStyleFile(k) || (/\.json$/.test(k) && !/(^|\/)(package(-lock)?|tsconfig[^/]*|jsconfig|components)\.json$/.test(k) && k.startsWith("src/"))) codeFiles[k] = v;
  const codeAssets: Record<string, string> = {};
  for (const [k, ref] of refOf) if (k.startsWith("src/")) codeAssets[k] = ref.slice(6);
  for (const k of Object.keys(text)) if (SOURCE.test(k) && !items.some((x) => x.path === k)) items.push({ path: k, outcome: "kept", note: CONFIG.test(k) ? "Tooling config: Wren's export brings its own" : "No components: kept as written (code components import it)" });

  // v1.2o: UI-kit components drawn as layers everywhere they're used don't need a code copy in the library too.
  {
    const used = JSON.stringify([project.pages, components]);
    const isKit = (path: string) => /(^|\/)components\/ui\//.test(path) || KIT_SRC.test(text[path] ?? "");
    for (let i = codeComponents.length - 1; i >= 0; i--) {
      const cc = codeComponents[i]!;
      if (!cc.module || !isKit(cc.module) || used.includes(`"${cc.id}"`)) continue;
      codeComponents.splice(i, 1); counts.code = Math.max(0, counts.code - 1);
      const it = items.find((x) => x.path === cc.module && x.name === cc.name && x.outcome === "code");
      if (it) { it.outcome = "kept"; it.note = "UI kit: drawn as layers wherever the app uses it (the file stays in your export)"; }
    }
  }
  const report: ImportReport = { source: input.source, at, kind: "react", items, counts };
  const out: Project = {
    ...project,
    ...(title ? { name: input.name || title } : {}),
    components, codeComponents,
    ...(collections.length ? { data: { ...project.data, collections: [...project.data.collections, ...collections] } } : {}),
    logic: { ...project.logic, state: [...project.logic.state, ...logic.vars], actions: [...project.logic.actions, ...logic.actions] },
    ...(Object.keys(codeFiles).length ? { codeFiles } : {}),
    ...(Object.keys(codeAssets).length ? { codeAssets } : {}),
    ...(Object.keys(packages).length ? { codePackages: packages } : {}),
    // v1.2d: Wren's own base styles (font, colours, margins, box sizing) step back, so the app looks as it did.
    site: { ...(project.site ?? {}), css: [IMPORT_BASE, ...clashes(Object.values(codeFiles).join("\n")), ...css].join("\n\n"), ...(head.length ? { headCode: head.join("\n") } : {}) } as Project["site"],
    importReport: report,
  };
  return { project: out, report, assets };
}

/** Props found as tokens in the layers → component props (text / image / link), defaults put back in place. */
function propsFrom(root: Node, defaults: Map<string, string>): ComponentProp[] {
  const props = new Map<string, ComponentProp>();
  const walk = (n: Node) => {
    const p = n.props as Record<string, unknown>;
    if (typeof p.text === "string" && TOK_RE.test(p.text)) {
      const key = TOK_RE.exec(p.text)![1]!;
      (props.get(key) ?? props.set(key, { key, label: key, type: "text", targets: [] }).get(key)!).targets.push({ nodeId: n.id, kind: "prop", path: "text" });
      p.text = p.text.replace(TOK_RE, defaults.get(key) ?? "");
    }
    const attrs = p.attrs as Record<string, string> | undefined;
    if (attrs?.["data-wren-slot"]) { const key = attrs["data-wren-slot"]; delete attrs["data-wren-slot"]; props.set(key, { key, label: "Content", type: "slot", targets: [{ nodeId: n.id, kind: "slot", path: "" }] }); }
    for (const [a, v] of Object.entries(attrs ?? {})) {
      const m = TOK_RE.exec(v);
      if (!m) continue;
      const key = m[1]!;
      const type = a === "src" || a === "poster" ? "image" : a === "href" ? "link" : "text";
      const prop = props.get(key) ?? props.set(key, { key, label: key, type, targets: [] }).get(key)!;
      prop.targets.push({ nodeId: n.id, kind: "prop", path: `attrs.${a}` });
      attrs![a] = v.replace(TOK_RE, defaults.get(key) ?? "");
    }
    (n.children ?? []).forEach(walk);
  };
  walk(root);
  return [...props.values()];
}

/** Image paths ("/logo.png" in public/, imported images) → the uploaded files. */
function fixAssets(n: Node, refOf: Map<string, string>): Node {
  const attrs = n.props.attrs as Record<string, string> | undefined;
  if (attrs) for (const k of ["src", "href", "poster", "srcset", "data-src"]) {
    const v = attrs[k];
    if (!v) continue;
    if (v.startsWith("\u0002")) attrs[k] = v.slice(1);
    else if (refOf.has(v)) attrs[k] = refOf.get(v)!;
  }
  if (n.children) n.children = n.children.map((c) => fixAssets(c, refOf));
  return n;
}

/* ------------------------------------------------------------------ routes */
interface RouteHit { path: string; name: string; comp: Comp | null; param?: string }
function findRoutes(mods: Map<string, Mod>, text: Record<string, string>, compOf: (m: Mod, tag: string) => Comp | null, comps: Comp[], next: boolean): { pages: RouteHit[]; shell: Comp | null; skipped: { path: string; note: string }[] } {
  const pages: RouteHit[] = [];
  const skipped: { path: string; note: string }[] = [];
  const add = (path: string, comp: Comp | null, where: string) => {
    // v1.2c: one parameter (/blog/:slug, Next's blog/[slug]) → a CMS page; catch-alls stay code.
    const norm = path.replace(/\[\[?\.\.\.[^\]]+\]\]?/g, "*").replace(/\[([^\]]+)\]/g, ":$1");
    if (norm.includes("*")) { skipped.push({ path: where, note: `Route ${path} catches every address below it: it stays code` }); return; }
    const ps = [...norm.matchAll(/:([A-Za-z_][\w]*)/g)].map((m) => m[1]!);
    if (ps.length > 1) { skipped.push({ path: where, note: `Route ${path} has ${ps.length} parameters: CMS pages take one, so it stays code` }); return; }
    const clean = (`/${norm}`).replace(/\/+/g, "/").replace(/(.)\/$/, "$1");
    if (pages.some((p) => p.path === clean)) return;
    const lastStatic = clean.split("/").filter((x) => x && !x.startsWith(":")).pop();
    const title = (x: string) => x.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());
    const name = clean === "/" ? "Home" : ps.length ? `${lastStatic ? title(lastStatic) : "Item"} item` : title(clean.split("/").filter(Boolean).pop()!);
    pages.push({ path: clean, name, comp, ...(ps.length ? { param: ps[0] } : {}) });
  };
  // Next.js: pages/ and app/ folders (only in a Next app: elsewhere src/pages is just a folder name).
  for (const c of next ? comps : []) {
    const m = /^(?:src\/)?pages\/(.+)\.(tsx|jsx|ts|js)$/.exec(c.mod.path);
    if (m && c.exportName === "default" && !/^(_app|_document|_error|api\/)/.test(m[1]!)) add(m[1]!.replace(/(^|\/)index$/, ""), c, c.mod.path);
    const a = /^(?:src\/)?app\/(?:(.*)\/)?page\.(tsx|jsx|ts|js)$/.exec(c.mod.path);
    if (a && c.exportName === "default") add((a[1] ?? "").split("/").filter((s) => !/^\(.*\)$/.test(s)).join("/"), c, c.mod.path);
  }
  // React Router: <Route path element={<X />}> (nested paths joined) and { path, element } route objects.
  let shell: Comp | null = null;
  for (const mod of mods.values()) {
    if (!mod.ast) continue;
    const routeJsx = (n: N, base: string) => {
      if (n.type === "JSXElement" && tagOf(n.openingElement.name) === "Route") {
        const at = (name: string) => (n.openingElement.attributes as N[]).find((a) => a.type === "JSXAttribute" && a.name.name === name);
        const p = at("path")?.value; const idx = !!at("index");
        const path = idx ? base : p?.type === "Literal" ? (String(p.value).startsWith("/") ? String(p.value) : `${base}/${p.value}`) : base;
        const el = at("element")?.value?.expression ?? null;
        const compAttr = at("component")?.value?.expression ?? null;
        const tag = el?.type === "JSXElement" ? tagOf(el.openingElement.name) : compAttr?.type === "Identifier" ? compAttr.name : "";
        const kids = (n.children as N[]).filter((c) => c.type === "JSXElement");
        if (tag && (!kids.length || idx || p)) { const comp = compOf(mod, tag); if (!kids.length || el) { if (comp) add(path, comp, mod.path); else if (tag !== "Navigate") skipped.push({ path: mod.path, note: `Route ${path} shows <${tag}>, which Wren can't see` }); } }
        for (const k of kids) routeJsx(k, path);
        return;
      }
      for (const key in n) { if (key === "start" || key === "end") continue; const v = n[key]; if (Array.isArray(v)) v.forEach((x) => x && typeof x.type === "string" && routeJsx(x, base)); else if (v && typeof v.type === "string") routeJsx(v, base); }
    };
    routeJsx(mod.ast, "");
    const objs = (n: N, base: string) => {
      if (n.type === "ObjectExpression") {
        const prop = (k: string) => (n.properties as N[]).find((p) => p.type === "Property" && (p.key.name ?? p.key.value) === k)?.value;
        const p = prop("path"), el = prop("element"), kids = prop("children");
        if ((p?.type === "Literal" || prop("index")) && el?.type === "JSXElement") {
          const path = p?.type === "Literal" ? (String(p.value).startsWith("/") ? String(p.value) : `${base}/${p.value}`) : base;
          const comp = compOf(mod, tagOf(el.openingElement.name));
          if (comp && !kids) add(path, comp, mod.path);
          if (kids?.type === "ArrayExpression") (kids.elements as N[]).forEach((k) => k && objs(k, path));
          return;
        }
      }
      for (const key in n) { if (key === "start" || key === "end") continue; const v = n[key]; if (Array.isArray(v)) v.forEach((x) => x && typeof x.type === "string" && objs(x, base)); else if (v && typeof v.type === "string") objs(v, base); }
    };
    objs(mod.ast, "");
  }
  // The frame around the routes: the component that renders <Routes>.
  shell = comps.find((c) => some(c.fn, (n) => n.type === "JSXElement" && OUTLET.test(tagOf(n.openingElement.name)) && tagOf(n.openingElement.name) !== "RouterProvider")) ?? null;
  if (shell && pages.some((p) => p.comp === shell)) shell = null;
  // No router: the app's main component is the home page.
  if (!pages.length) {
    const app = comps.find((c) => /(^|\/)App\.(tsx|jsx|ts|js)$/.test(c.mod.path) && c.exportName === "default") ?? comps.find((c) => c.exportName === "default" && /(^|\/)(main|index)\./.test(c.mod.path)) ?? comps.find((c) => c.exportName === "default") ?? comps[0] ?? null;
    if (app) add("/", app, app.mod.path);
  }
  pages.sort((a, b) => (a.path === "/" ? -1 : b.path === "/" ? 1 : 0));
  return { pages, shell, skipped };
}
