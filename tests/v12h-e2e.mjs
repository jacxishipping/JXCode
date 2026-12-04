// v1.2h: library adapters round two. shadcn/ui + Radix, MUI, Chakra, React Hook Form + zod, Redux Toolkit, Recharts
// run on the canvas through stand-ins; Zustand stores → variables + actions shared by pages; useQuery / useSWR →
// page-load requests (named fetchers in other files, select, loading / error flags, refetch); library providers pass
// through the app frame; CssBaseline → site stylesheet; live text runs update on the HTML site.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4404;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 400) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 4).join(" / ")); } };
const studioSrv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await sctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
let postCalls = 0;
const json = (body) => ({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
await sctx.route(/api\.example\.test\/posts/, (r) => { postCalls++; r.fulfill(json({ posts: [{ id: 1, title: "First post" }, { id: 2, title: "Second post" }, ...(postCalls > 1 ? [{ id: 3, title: "Third post" }] : [])] })); });
await sctx.route(/api\.example\.test\/users/, (r) => r.fulfill(json([{ id: 1, name: "Ada" }, { id: 2, name: "Linus" }])));
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(1400);

const deps = { react: "^19.0.0", "react-dom": "^19.0.0", "react-router-dom": "^7.0.0", "@radix-ui/react-dialog": "^1.1.0", "@radix-ui/react-slot": "^1.1.0", "@radix-ui/react-tabs": "^1.1.0", "@radix-ui/react-checkbox": "^1.1.0", "@radix-ui/react-select": "^2.1.0", "class-variance-authority": "^0.7.0", clsx: "^2.1.0", "tailwind-merge": "^2.5.0", "@mui/material": "^6.1.0", "@mui/icons-material": "^6.1.0", "@emotion/react": "^11.13.0", "@emotion/styled": "^11.13.0", "@chakra-ui/react": "^2.10.0", "react-hook-form": "^7.53.0", zod: "^3.23.0", "@hookform/resolvers": "^3.9.0", "@reduxjs/toolkit": "^2.3.0", "react-redux": "^9.1.0", recharts: "^2.13.0", zustand: "^5.0.0", "@tanstack/react-query": "^5.59.0", swr: "^2.2.0" };
const page = (name, body) => [`kit/src/pages/${name}.tsx`, body];
const APP = Object.fromEntries([
  ["kit/package.json", JSON.stringify({ name: "kit", dependencies: deps })],
  ["kit/index.html", `<!doctype html><html><head><title>Kit</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`],
  ["kit/src/main.tsx", `import { createRoot } from "react-dom/client";\nimport App from "./App";\ncreateRoot(document.getElementById("root")!).render(<App />);\n`],
  ["kit/src/index.css", `.nav { display: flex; gap: 10px; padding: 10px; flex-wrap: wrap; }`],
  ["kit/src/store.ts", `import { configureStore } from "@reduxjs/toolkit";\nimport counterReducer from "./features/counterSlice";\nexport const store = configureStore({ reducer: { counter: counterReducer } });\n`],
  ["kit/src/features/counterSlice.ts", `import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";\nexport const fetchUsers = createAsyncThunk("counter/fetchUsers", async () => { const r = await fetch("https://api.example.test/users"); return r.json(); });\nconst slice = createSlice({\n  name: "counter",\n  initialState: { value: 0, users: [] as { id: number; name: string }[], status: "idle" },\n  reducers: { increment: (s) => { s.value += 1; }, addBy: (s, a) => { s.value += a.payload; } },\n  extraReducers: (b) => { b.addCase(fetchUsers.pending, (s) => { s.status = "loading"; }).addCase(fetchUsers.fulfilled, (s, a) => { s.status = "done"; s.users = a.payload; }); },\n});\nexport const { increment, addBy } = slice.actions;\nexport default slice.reducer;\n`],
  ["kit/src/stores/cart.ts", `import { create } from "zustand";\nimport { persist } from "zustand/middleware";\ntype Cart = { count: number; open: boolean; label: string; inc: () => void; toggle: () => void; reset: () => void; add: (n: number) => void };\nexport const useCart = create<Cart>()(persist((set, get) => ({\n  count: 0, open: false, label: "Cart",\n  inc: () => set((s) => ({ count: s.count + 1 })),\n  toggle: () => set((s) => ({ open: !s.open })),\n  reset: () => set({ count: 0, open: false }),\n  add: (n) => set({ count: get().count + n }),\n}), { name: "cart" }));\n`],
  ["kit/src/lib/utils.ts", `import { clsx, type ClassValue } from "clsx";\nimport { twMerge } from "tailwind-merge";\nexport function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)); }\n`],
  ["kit/src/lib/api.ts", "const API = \"https://api.example.test\";\nexport async function getPosts() {\n  const r = await fetch(`${API}/posts`);\n  if (!r.ok) throw new Error(\"Request failed\");\n  return r.json();\n}\n"],
  ["kit/src/lib/fetcher.ts", `export const fetcher = (url: string) => fetch(url).then((r) => r.json());\n`],
  ["kit/src/components/ui/button.tsx", `import * as React from "react";\nimport { Slot } from "@radix-ui/react-slot";\nimport { cva, type VariantProps } from "class-variance-authority";\nimport { cn } from "@/lib/utils";\nconst buttonVariants = cva("inline-flex items-center justify-center rounded-md text-sm font-medium", { variants: { variant: { default: "bg-slate-900 text-white", outline: "border border-slate-200 bg-white" }, size: { default: "h-10 px-4 py-2", sm: "h-9 px-3" } }, defaultVariants: { variant: "default", size: "default" } });\nexport interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> { asChild?: boolean }\nconst Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, ...props }, ref) => {\n  const Comp = asChild ? Slot : "button";\n  return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;\n});\nButton.displayName = "Button";\nexport { Button, buttonVariants };\n`],
  ["kit/src/components/ui/dialog.tsx", `import * as React from "react";\nimport * as DialogPrimitive from "@radix-ui/react-dialog";\nimport { cn } from "@/lib/utils";\nconst Dialog = DialogPrimitive.Root;\nconst DialogTrigger = DialogPrimitive.Trigger;\nconst DialogContent = React.forwardRef<any, any>(({ className, children, ...props }, ref) => (\n  <DialogPrimitive.Portal>\n    <DialogPrimitive.Overlay className="fixed inset-0 bg-black/80" />\n    <DialogPrimitive.Content ref={ref} className={cn("fixed left-[50%] top-[50%] z-50 bg-white p-6", className)} {...props}>{children}<DialogPrimitive.Close className="dlg-x absolute right-4 top-4">×</DialogPrimitive.Close></DialogPrimitive.Content>\n  </DialogPrimitive.Portal>\n));\nconst DialogTitle = React.forwardRef<any, any>(({ className, ...props }, ref) => <DialogPrimitive.Title ref={ref} className={cn("text-lg font-semibold", className)} {...props} />);\nexport { Dialog, DialogTrigger, DialogContent, DialogTitle };\n`],
  ["kit/src/App.tsx", `import { BrowserRouter, Routes, Route, Link } from "react-router-dom";\nimport { Provider } from "react-redux";\nimport { ChakraProvider } from "@chakra-ui/react";\nimport { CssBaseline } from "@mui/material";\nimport { QueryClient, QueryClientProvider } from "@tanstack/react-query";\nimport { store } from "./store";\nimport "./index.css";\n${["Home", "Ui", "Mui", "Chakra", "Form", "Redux", "Charts", "Cart", "Summary", "Bulk", "Posts", "Users"].map((n) => `import ${n} from "./pages/${n}";`).join("\n")}\nconst qc = new QueryClient();\nexport default function App() {\n  return (\n    <Provider store={store}>\n      <QueryClientProvider client={qc}>\n        <ChakraProvider>\n          <CssBaseline />\n          <BrowserRouter>\n            <nav className="nav">${["Ui", "Mui", "Chakra", "Form", "Redux", "Charts", "Cart", "Summary", "Bulk", "Posts", "Users"].map((n) => `<Link to="/${n.toLowerCase()}">${n}</Link>`).join("")}</nav>\n            <Routes>\n              <Route path="/" element={<Home />} />\n${["Ui", "Mui", "Chakra", "Form", "Redux", "Charts", "Cart", "Summary", "Bulk", "Posts", "Users"].map((n) => `              <Route path="/${n.toLowerCase()}" element={<${n} />} />`).join("\n")}\n            </Routes>\n          </BrowserRouter>\n        </ChakraProvider>\n      </QueryClientProvider>\n    </Provider>\n  );\n}\n`],
  page("Home", `export default function Home() { return <main className="home"><h1>Kit</h1></main>; }\n`),
  page("Ui", `import { useState } from "react";\nimport * as Tabs from "@radix-ui/react-tabs";\nimport * as Checkbox from "@radix-ui/react-checkbox";\nimport * as Select from "@radix-ui/react-select";\nimport { Button } from "@/components/ui/button";\nimport { Dialog, DialogTrigger, DialogContent, DialogTitle } from "@/components/ui/dialog";\nexport default function Ui() {\n  const [plan, setPlan] = useState("pro");\n  return (\n    <main className="ui">\n      <Dialog><DialogTrigger asChild><Button variant="outline" className="open px-8">Open</Button></DialogTrigger><DialogContent><DialogTitle>Hello dialog</DialogTitle><p>Body</p></DialogContent></Dialog>\n      <Tabs.Root defaultValue="a" className="tabs"><Tabs.List><Tabs.Trigger value="a" className="ta">A</Tabs.Trigger><Tabs.Trigger value="b" className="tb">B</Tabs.Trigger></Tabs.List><Tabs.Content value="a">Panel A</Tabs.Content><Tabs.Content value="b">Panel B</Tabs.Content></Tabs.Root>\n      <Checkbox.Root className="cb"><Checkbox.Indicator className="tick">✓</Checkbox.Indicator></Checkbox.Root>\n      <Select.Root value={plan} onValueChange={setPlan}><Select.Trigger className="sel"><Select.Value placeholder="Pick" /></Select.Trigger><Select.Portal><Select.Content><Select.Viewport><Select.Item value="free" className="opt-free"><Select.ItemText>Free plan</Select.ItemText></Select.Item><Select.Item value="pro"><Select.ItemText>Pro plan</Select.ItemText></Select.Item></Select.Viewport></Select.Content></Select.Portal></Select.Root>\n      <p className="plan">{plan}</p>\n    </main>\n  );\n}\n`),
  page("Mui", `import { useState } from "react";\nimport { AppBar, Toolbar, Typography, Button, Card, CardContent, TextField, Grid, Chip, Stack, Box } from "@mui/material";\nimport SearchIcon from "@mui/icons-material/Search";\nimport { Delete } from "@mui/icons-material";\nexport default function Mui() {\n  const [q, setQ] = useState("");\n  return (\n    <Box sx={{ p: 2, bgcolor: "grey.100" }} className="mui">\n      <AppBar position="static"><Toolbar><Typography variant="h6">Shop</Typography></Toolbar></AppBar>\n      <Typography variant="h4" className="title" gutterBottom>Products</Typography>\n      <Stack direction="row" spacing={2} className="row"><Button variant="contained" className="buy" startIcon={<SearchIcon />}>Buy</Button><Button variant="outlined" color="error" startIcon={<Delete />}>Remove</Button><Chip label="New" color="primary" /></Stack>\n      <TextField label="Search" className="tf" value={q} onChange={(e) => setQ(e.target.value)} />\n      <Typography className="echo">{q}</Typography>\n      <Grid container spacing={2}>{[1, 2, 3].map((n) => <Grid item xs={12} md={4} key={n} className="gi"><Card className="card"><CardContent>Item {n}</CardContent></Card></Grid>)}</Grid>\n    </Box>\n  );\n}\n`),
  page("Chakra", `import { Box, Heading, Text, Button, SimpleGrid, Stack, Badge, useDisclosure, Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalCloseButton } from "@chakra-ui/react";\nexport default function Chakra() {\n  const { isOpen, onOpen, onClose } = useDisclosure();\n  return (\n    <Box p={4} bg="teal.500" color="white" className="hero" borderRadius="lg">\n      <Heading size="lg" className="h">Chakra</Heading>\n      <Text fontSize="sm" className="t">Hello <Badge colorScheme="purple">beta</Badge></Text>\n      <Stack direction="row" spacing={3} className="st"><Button colorScheme="orange" className="cbtn" onClick={onOpen}>Open</Button><Button variant="outline">Two</Button></Stack>\n      <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4} className="sg">{["a", "b", "c"].map((x) => <Box key={x} bg="white" color="gray.800" p={2}>{x}</Box>)}</SimpleGrid>\n      <Modal isOpen={isOpen} onClose={onClose}><ModalOverlay /><ModalContent><ModalHeader>Chakra modal</ModalHeader><ModalCloseButton /><ModalBody>Body</ModalBody></ModalContent></Modal>\n    </Box>\n  );\n}\n`),
  page("Form", `import { useState } from "react";\nimport { useForm } from "react-hook-form";\nimport { z } from "zod";\nimport { zodResolver } from "@hookform/resolvers/zod";\nconst schema = z.object({ name: z.string().min(1, "Name is required"), email: z.string().email("Bad email") });\nexport default function Form() {\n  const [done, setDone] = useState("");\n  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema), defaultValues: { name: "", email: "" } });\n  return (\n    <form className="f" onSubmit={handleSubmit((v) => setDone(\`Thanks, \${v.name}\`))}>\n      <input className="name" {...register("name")} />{errors.name && <p className="e-name">{errors.name.message}</p>}\n      <input className="email" {...register("email")} />{errors.email && <p className="e-email">{errors.email.message}</p>}\n      <button type="submit" className="go">Send</button>\n      <p className="done">{done}</p>\n    </form>\n  );\n}\n`),
  page("Redux", `import { useEffect } from "react";\nimport { useSelector, useDispatch } from "react-redux";\nimport { increment, addBy, fetchUsers } from "../features/counterSlice";\nexport default function Redux() {\n  const value = useSelector((s: any) => s.counter.value);\n  const users = useSelector((s: any) => s.counter.users);\n  const status = useSelector((s: any) => s.counter.status);\n  const dispatch = useDispatch();\n  useEffect(() => { dispatch(fetchUsers() as any); }, [dispatch]);\n  return (\n    <section className="rx"><p className="val">Count: {value}</p><button className="inc" onClick={() => dispatch(increment())}>+1</button><button className="add5" onClick={() => dispatch(addBy(5))}>+5</button><p className="status">{status}</p><ul>{users.map((u: any) => <li key={u.id}>{u.name}</li>)}</ul></section>\n  );\n}\n`),
  page("Charts", `import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, PieChart, Pie, Cell } from "recharts";\nconst data = [{ m: "Jan", sales: 30, cost: 20 }, { m: "Feb", sales: 45, cost: 25 }, { m: "Mar", sales: 28, cost: 30 }, { m: "Apr", sales: 60, cost: 35 }];\nexport default function Charts() {\n  return (\n    <div className="charts">\n      <div style={{ width: "100%", height: 260 }} className="lc"><ResponsiveContainer><LineChart data={data}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="m" /><YAxis /><Tooltip /><Legend /><Line type="monotone" dataKey="sales" stroke="#8884d8" /><Line dataKey="cost" stroke="#82ca9d" /></LineChart></ResponsiveContainer></div>\n      <div className="bc"><BarChart width={400} height={240} data={data}><XAxis dataKey="m" /><YAxis /><Bar dataKey="sales" fill="#ff7300" /></BarChart></div>\n      <div className="pc"><PieChart width={300} height={240}><Pie data={[{ name: "A", value: 40 }, { name: "B", value: 60 }]} dataKey="value" outerRadius={80} label>{["#0088FE", "#00C49F"].map((c) => <Cell key={c} fill={c} />)}</Pie></PieChart></div>\n    </div>\n  );\n}\n`),
  page("Cart", `import { useCart } from "../stores/cart";\nexport default function Cart() {\n  const { count, inc, label } = useCart();\n  const open = useCart((s) => s.open);\n  const toggle = useCart((s) => s.toggle);\n  return (\n    <section className="cart"><h2>{label}</h2><button className="inc" onClick={inc}>Add one</button><p className="count">Items: {count}</p><button className="tog" onClick={() => toggle()}>Toggle</button>{open && <p className="open">Open now</p>}</section>\n  );\n}\n`),
  page("Summary", `import { useShallow } from "zustand/react/shallow";\nimport { useCart } from "../stores/cart";\nexport default function Summary() {\n  const [count, reset] = useCart(useShallow((s) => [s.count, s.reset]));\n  return <section className="summary"><p className="sum">Total {count}</p><button className="rs" onClick={reset}>Reset</button></section>;\n}\n`),
  page("Bulk", `import { useCart } from "../stores/cart";\nexport default function Bulk() {\n  const add = useCart((s) => s.add);\n  return <section className="bulk"><button className="add" onClick={() => add(5)}>Add 5</button></section>;\n}\n`),
  page("Posts", `import { useQuery } from "@tanstack/react-query";\nimport { getPosts } from "../lib/api";\nexport default function Posts() {\n  const { data: posts = [], isLoading, isError, refetch } = useQuery({ queryKey: ["posts"], queryFn: getPosts, select: (d: any) => d.posts });\n  return (\n    <section className="posts">{isLoading && <p className="ld">Loading posts</p>}{isError && <p className="err">Failed</p>}<ul className="pl">{posts.map((p: any) => <li key={p.id}>{p.title}</li>)}</ul><button className="re" onClick={() => refetch()}>Reload</button></section>\n  );\n}\n`),
  page("Users", `import useSWR from "swr";\nimport { fetcher } from "../lib/fetcher";\nexport default function Users() {\n  const { data, error, isLoading } = useSWR("https://api.example.test/users", fetcher);\n  return (\n    <section className="users">{isLoading && <p className="uld">Loading users</p>}{error && <p className="uerr">{error.message}</p>}<ol className="ul">{data?.map((u: any) => <li key={u.id}>{u.name}</li>)}</ol></section>\n  );\n}\n`),
]);
const st = (fn, arg) => studio.evaluate(fn, arg);
const find = (n, pred) => { if (pred(n)) return n; for (const c of n.children ?? []) { const x = find(c, pred); if (x) return x; } return null; };
let project, rep;
await step("import", async () => {
  await st((files) => window.__wrenImport(files, ""), APP); await studio.waitForTimeout(1800);
  project = await st(() => window.__nbStudio.getState().project);
  rep = project.importReport.items.map((i) => `${i.name ?? i.path} [${i.outcome}] ${i.note}`).join("\n");
  console.log(rep);
  check("the app frame came in as layers (Redux Provider, QueryClientProvider, ChakraProvider pass through; CssBaseline draws nothing)", /App \[layers\]/.test(rep), rep.split("\n").find((l) => /^App /.test(l)));
  check("CssBaseline's base styles → the site stylesheet", /MUI CssBaseline/.test(project.site.css) && /mui-baseline \[style\]/.test(rep));
  check("library pages run as code components (they use the libraries' components)", ["Ui", "Mui", "Chakra", "Form", "Redux", "Charts"].every((n) => new RegExp(`^${n} \\[code\\]`, "m").test(rep)), rep.split("\n").filter((l) => /^(Ui|Mui|Chakra|Form|Redux|Charts) /.test(l)).join(" | "));
  check("Zustand store → variables + actions (reported once)", /useCart \[layers\] Zustand store → 3 variables \(count, open, label\) \+ 3 actions/.test(rep), rep.split("\n").find((l) => /useCart/.test(l)));
  check("Cart + Summary come in as layers", /^Cart \[layers\]/m.test(rep) && /^Summary \[layers\]/m.test(rep), rep.split("\n").filter((l) => /^(Cart|Summary) /.test(l)).join(" | "));
  check("a store action with arguments keeps the page as code, and says why", /^Bulk \[code\][^\n]*useCart\.add, which takes arguments/m.test(rep), rep.split("\n").find((l) => /^Bulk/.test(l)));
  const vars = project.logic.state.map((v) => v.key);
  check("store variables exist once (shared, not per page)", ["count", "open", "label"].every((k) => vars.filter((x) => x === k).length === 1) && !vars.includes("count2"), vars.join(","));
  const acts = project.logic.actions;
  const inc = acts.find((a) => a.name === "useCart: inc"), tog = acts.find((a) => a.name === "useCart: toggle"), reset = acts.find((a) => a.name === "useCart: reset");
  check("store actions: increment / toggle / set both", inc?.steps[0]?.kind === "increment" && tog?.steps[0]?.kind === "toggleState" && reset?.steps.length === 2 && reset.steps.every((x) => x.kind === "setState"), JSON.stringify([inc?.steps, tog?.steps, reset?.steps]));
  const cart = project.pages.find((p) => p.route === "/cart");
  const tbtn = find(cart.root, (n) => n.props?.attrs?.class === "tog");
  const tact = acts.find((a) => a.id === tbtn?.props.onClick);
  check("() => toggle() → an action that runs the store's toggle", tact?.steps[0]?.kind === "runAction" && tact.steps[0].action === tog?.id, JSON.stringify(tact));
  check("Posts + Users come in as layers", /^Posts \[layers\][^\n]*runs on load/m.test(rep) && /^Users \[layers\][^\n]*runs on load/m.test(rep), rep.split("\n").filter((l) => /^(Posts|Users) /.test(l)).join(" | "));
  const load = acts.find((a) => a.name === "Posts: load posts");
  const req = load?.steps.find((x) => x.kind === "apiRequest");
  check("useQuery(getPosts from lib/api) → GET with the file's API constant, select → the posts list", req?.url === "https://api.example.test/posts" && req.map?.[0]?.path === "posts" && req.map[0].key === "posts" && project.logic.state.find((v) => v.key === "posts")?.type === "list", JSON.stringify(load));
  check("…loading off after it, loading off + failed flag on error", load?.steps.at(-1)?.kind === "setState" && load.steps.at(-1).key === "postsLoading" && req?.onError?.some((x) => x.key === "postsFailed" && x.value === true), JSON.stringify(load?.steps.slice(-1)) + JSON.stringify(req?.onError));
  const posts = project.pages.find((p) => p.route === "/posts");
  const re = find(posts.root, (n) => n.props?.attrs?.class === "re");
  const ract = acts.find((a) => a.id === re?.props.onClick);
  check("refetch() → runs the load action again", ract?.steps[0]?.kind === "runAction" && ract.steps[0].action === load?.id, JSON.stringify(ract));
  const uload = acts.find((a) => a.name === "Users: load data");
  const ureq = uload?.steps.find((x) => x.kind === "apiRequest");
  check("useSWR(url, fetcher from lib/) → GET that url into a list variable", ureq?.url === "https://api.example.test/users" && project.logic.state.find((v) => v.key === ureq?.map?.[0]?.key)?.type === "list", JSON.stringify(uload));
});
const frame = () => studio.frameLocator("iframe[title=Canvas]").first();
const go = async (label) => { await frame().locator("nav a", { hasText: label }).first().click(); await studio.waitForTimeout(900); };
const css = (loc, prop) => loc.evaluate((el, p) => getComputedStyle(el)[p], prop);
await step("preview", async () => {
  await st(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(300);
  await studio.locator("button", { hasText: "Preview" }).first().click(); await studio.waitForTimeout(900);
});
await step("shadcn + Radix", async () => {
  await go("Ui");
  const f = frame();
  const open = f.locator("button.open");
  await open.waitFor({ timeout: 8000 });
  const cls = await open.getAttribute("class");
  check("shadcn Button: cva variant classes + twMerge (px-8 wins over px-4)", /border-slate-200/.test(cls) && /\bpx-8\b/.test(cls) && !/\bpx-4\b/.test(cls) && /\bh-10\b/.test(cls), cls);
  check("asChild trigger (Slot) keeps the Button and adds the dialog trigger attributes", (await open.getAttribute("aria-haspopup")) === "dialog" && (await open.getAttribute("data-state")) === "closed");
  await open.click(); await studio.waitForTimeout(300);
  const dlg = f.locator("[role=dialog]");
  check("the dialog opens with its title (aria-labelledby → the title)", await dlg.count() === 1 && /Hello dialog/.test(await dlg.innerText()) && (await f.locator(`#${await dlg.getAttribute("aria-labelledby")}`).innerText()) === "Hello dialog");
  await studio.keyboard.press("Escape"); await studio.waitForTimeout(300);
  check("Escape closes it", await f.locator("[role=dialog]").count() === 0);
  await f.locator("button.tb").click(); await studio.waitForTimeout(200);
  check("Radix Tabs switch (data-state active, the other panel unmounts)", (await f.locator("button.tb").getAttribute("data-state")) === "active" && /Panel B/.test(await f.locator(".tabs").innerText()) && !/Panel A/.test(await f.locator(".tabs").innerText()));
  await f.locator("button.cb").click(); await studio.waitForTimeout(200);
  check("Radix Checkbox checks (role, aria-checked, indicator)", (await f.locator("button.cb").getAttribute("aria-checked")) === "true" && await f.locator(".tick").count() === 1);
  check("Radix Select shows the chosen item's text", (await f.locator("button.sel").innerText()).includes("Pro plan"), await f.locator("button.sel").innerText());
  await f.locator("button.sel").click(); await studio.waitForTimeout(200);
  await f.locator(".opt-free").click(); await studio.waitForTimeout(300);
  check("…picking another item updates the trigger + the app's state", (await f.locator("button.sel").innerText()).includes("Free plan") && (await f.locator("p.plan").innerText()) === "free");
  await studio.screenshot({ path: `${shots}/libs2-shadcn.png` });
});
await step("MUI", async () => {
  await go("Mui");
  const f = frame();
  await f.locator(".buy").waitFor({ timeout: 8000 });
  check("MUI contained Button: primary blue, white text, MUI classes", (await css(f.locator(".buy"), "backgroundColor")) === "rgb(25, 118, 210)" && (await css(f.locator(".buy"), "color")) === "rgb(255, 255, 255)" && /MuiButton-contained/.test(await f.locator(".buy").getAttribute("class")));
  check("…with its Search icon (default import from @mui/icons-material/Search)", await f.locator(".buy svg").count() === 1);
  check("Typography h4 → an <h4> at 2.125rem", (await f.locator(".title").evaluate((el) => el.tagName)) === "H4" && (await css(f.locator(".title"), "fontSize")) === "34px");
  check("sx p: 2 + bgcolor grey.100 → 16px padding, #f5f5f5", (await css(f.locator(".mui"), "paddingTop")) === "16px" && (await css(f.locator(".mui"), "backgroundColor")) === "rgb(245, 245, 245)");
  check("Stack spacing 2 → 16px gap in a row", (await css(f.locator(".row"), "gap")) === "16px" && (await css(f.locator(".row"), "flexDirection")) === "row");
  await f.locator(".tf input").fill("lamp"); await studio.waitForTimeout(200);
  check("TextField types into the app's state", (await f.locator(".echo").innerText()) === "lamp");
  const boxes = await f.locator(".gi").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [Math.round(r.top), Math.round(r.width)]));
  check("Grid md={4} → three in a row", boxes.length === 3 && boxes.every((b) => b[0] === boxes[0][0]) && boxes[0][1] > 100, JSON.stringify(boxes));
  await studio.screenshot({ path: `${shots}/libs2-mui.png` });
});
await step("Chakra", async () => {
  await go("Chakra");
  const f = frame();
  await f.locator(".hero").waitFor({ timeout: 8000 });
  check("Box p={4} bg=teal.500 borderRadius=lg → 16px, #319795, 8px", (await css(f.locator(".hero"), "paddingTop")) === "16px" && (await css(f.locator(".hero"), "backgroundColor")) === "rgb(49, 151, 149)" && (await css(f.locator(".hero"), "borderTopLeftRadius")) === "8px");
  check("Button colorScheme=orange → orange.500", (await css(f.locator(".cbtn"), "backgroundColor")) === "rgb(221, 107, 32)");
  check("Stack spacing={3} → 0.75rem gap", (await css(f.locator(".st"), "gap")) === "12px");
  const cols = (await css(f.locator(".sg"), "gridTemplateColumns")).split(" ").length;
  check("SimpleGrid columns {base: 1, md: 3} → 3 columns on desktop", cols === 3, await css(f.locator(".sg"), "gridTemplateColumns"));
  check("Heading size lg → 1.875rem at md+", (await css(f.locator("h2.h"), "fontSize")) === "30px", await css(f.locator("h2.h"), "fontSize"));
  await f.locator(".cbtn").click(); await studio.waitForTimeout(300);
  check("useDisclosure + Modal open", /Chakra modal/.test(await f.locator("section[role=dialog]").innerText().catch(() => "")));
  await f.locator("button[aria-label=Close]").click(); await studio.waitForTimeout(300);
  check("…and close", await f.locator("section[role=dialog]").count() === 0);
  await studio.screenshot({ path: `${shots}/libs2-chakra.png` });
});
await step("React Hook Form + zod", async () => {
  await go("Form");
  const f = frame();
  await f.locator("button.go").waitFor({ timeout: 8000 });
  await f.locator("button.go").click(); await studio.waitForTimeout(400);
  check("submitting empty shows the zod messages", (await f.locator(".e-name").innerText().catch(() => "")) === "Name is required" && (await f.locator(".e-email").innerText().catch(() => "")) === "Bad email");
  await f.locator("input.name").fill("Ada"); await f.locator("input.email").fill("ada@x.io");
  await f.locator("button.go").click(); await studio.waitForTimeout(400);
  check("valid values submit (handleSubmit → the app's handler) and the errors go", (await f.locator(".done").innerText()) === "Thanks, Ada" && await f.locator(".e-name").count() === 0);
});
await step("Redux Toolkit", async () => {
  await go("Redux");
  const f = frame();
  await f.locator(".val").waitFor({ timeout: 8000 });
  await studio.waitForTimeout(500);
  await f.locator("button.inc").click(); await f.locator("button.add5").click(); await studio.waitForTimeout(200);
  check("createSlice reducers through useSelector / useDispatch (no Provider on the canvas: the slices' store)", (await f.locator(".val").innerText()) === "Count: 6", await f.locator(".val").innerText());
  check("createAsyncThunk fetches into the store (pending → fulfilled)", (await f.locator(".status").innerText()) === "done" && /Ada/.test(await f.locator(".rx").innerText()), await f.locator(".rx").innerText());
});
await step("Recharts", async () => {
  await go("Charts");
  const f = frame();
  await f.locator(".lc svg.recharts-surface").waitFor({ timeout: 8000 });
  check("ResponsiveContainer + LineChart: two lines, grid, axis ticks, legend", await f.locator(".lc .recharts-line-curve").count() === 2 && await f.locator(".lc .recharts-cartesian-grid line").count() > 3 && /Feb/.test(await f.locator(".lc .xAxis").textContent()) && await f.locator(".lc .recharts-legend-item").count() === 2);
  const w = await f.locator(".lc svg.recharts-surface").getAttribute("width");
  check("…sized to its container", Number(w) > 500, w);
  check("BarChart: a bar per row in its colour", await f.locator(".bc .recharts-rectangle").count() === 4 && (await f.locator(".bc .recharts-rectangle").first().getAttribute("fill")) === "#ff7300");
  check("PieChart: a sector per slice with its Cell colours", await f.locator(".pc .recharts-sector").count() === 2 && (await f.locator(".pc .recharts-sector").first().getAttribute("fill")) === "#0088FE");
  const box = await f.locator(".lc svg.recharts-surface").boundingBox();
  await studio.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2); await studio.waitForTimeout(250);
  check("hovering shows the tooltip with the series values", /sales/.test(await f.locator(".lc .recharts-default-tooltip").innerText().catch(() => "")), await f.locator(".lc").innerText());
  await studio.screenshot({ path: `${shots}/libs2-charts.png` });
});
await step("Zustand pages", async () => {
  await go("Cart");
  const f = frame();
  await f.locator("button.inc").click(); await f.locator("button.inc").click(); await studio.waitForTimeout(200);
  check("store action → Items count up", /Items: 2/.test(await f.locator(".count").innerText()));
  check("store value label shows", /Cart/.test(await f.locator(".cart h2").innerText()));
  await f.locator("button.tog").click(); await studio.waitForTimeout(200);
  check("toggle through a handler → the conditional shows", await f.locator(".open").isVisible());
  await go("Summary");
  check("another page reads the same store value (shared variable)", /Total 2/.test(await f.locator(".sum").innerText()), await f.locator(".sum").innerText());
  await f.locator("button.rs").click(); await studio.waitForTimeout(200);
  check("reset action from useShallow([...])", /Total 0/.test(await f.locator(".sum").innerText()));
});
await step("queries", async () => {
  await go("Posts");
  const f = frame();
  await studio.waitForTimeout(600);
  const t = await f.locator(".posts").innerText();
  check("useQuery page loads its list on open; the loading line goes", /First post/.test(t) && /Second post/.test(t) && !/Loading posts/.test(t) && !/Failed/.test(t), t);
  await f.locator("button.re").click(); await studio.waitForTimeout(600);
  check("Reload (refetch) runs the request again", /Third post/.test(await f.locator(".posts").innerText()));
  await go("Users");
  await studio.waitForTimeout(600);
  const u = await f.locator(".users").innerText();
  check("useSWR page loads the users", /Ada/.test(u) && /Linus/.test(u) && !/Loading users/.test(u), u);
  await studio.screenshot({ path: `${shots}/libs2-queries.png` });
  await studio.locator("button", { hasText: "Edit" }).first().click(); await studio.waitForTimeout(400);
});
await step("check + site + export", async () => {
  const v = await st(() => window.__wrenVerify([1280]));
  for (const pg of v.pages) console.log(" ", pg.path, pg.error ?? "", pg.widths.map((w) => `t${w.text.toFixed(2)} a${w.a11y.toFixed(2)} l${w.layout.toFixed(2)} s${w.styles.toFixed(2)}`).join(" "), pg.steps.map((s) => `${s.ok ? "ok" : "XX"} ${s.what}`).join(" | "));
  const bad = v.pages.filter((p) => p.error);
  check("the original app runs with every stand-in (no errors on any page)", !bad.length, bad.map((p) => `${p.path}: ${p.error}`).join(" / "));
  const byPath = Object.fromEntries(v.pages.map((p) => [p.path, p]));
  check("store + query pages match their originals' text", ["/cart", "/summary", "/posts", "/users"].every((p) => byPath[p] && byPath[p].widths[0].text >= 0.9), ["/cart", "/summary", "/posts", "/users"].map((p) => `${p} ${byPath[p]?.widths[0].text}`).join(", "));
  const site = await st(() => window.__wrenSitePage("/cart"));
  check("HTML site: the store-bound text is live (a hook the site script updates)", /<wren-t data-wid="[^"]+">0<\/wren-t>/.test(String(site.html ?? site)));
  const files = await st(() => window.__wrenCodeFilesFor(window.__nbStudio.getState().project).files);
  const pkg = JSON.parse(files["package.json"]);
  check("the export keeps the real packages", ["@mui/material", "@chakra-ui/react", "recharts", "react-hook-form", "zod", "@reduxjs/toolkit", "react-redux", "@radix-ui/react-dialog", "tailwind-merge", "zustand", "swr"].every((k) => pkg.dependencies[k]), Object.keys(pkg.dependencies).join(","));
  let bad2 = [];
  for (const [k, c] of Object.entries(files)) if (/^src\/.*\.tsx$/.test(k)) { try { esbuild.transformSync(c, { loader: "tsx" }); } catch (e) { bad2.push(`${k}: ${String(e.message).split("\n")[0]}`); } }
  check("exported files parse", !bad2.length, bad2.join(" | "));
});
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); studioSrv.close(); process.exit(results.every(Boolean) ? 0 : 1);
