// v1.2n: a shadcn/ui-style app (components/ui on Radix + cva + Tailwind) comes in as layers: buttons, tabs.
import { createRequire } from "node:module";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire("/opt/sd-artifact/node_modules/");
const { chromium } = require("playwright");
const esbuild = require("esbuild");
const html = readFileSync(process.argv[2]);
const shots = process.argv[3]; mkdirSync(shots, { recursive: true });
const STUDIO = 4411;
const results = []; const check = (n, ok, d = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? " :: " + String(d).slice(0, 400) : ""}`); };
const step = async (name, fn) => { try { await fn(); } catch (e) { check(`${name} (step crashed)`, false, String(e.message).split("\n").slice(0, 4).join(" / ")); } };
const studioSrv = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); }).listen(STUDIO);
const browser = await chromium.launch({ executablePath: "/ms-playwright/chromium-1208/chrome-linux64/chrome" });
const errors = [];
const sctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await sctx.route(/picsum|wren\.osian\.tech\/starter|fonts\.googleapis|fonts\.gstatic|unsplash/, (r) => r.fulfill({ status: 200, contentType: "text/css", body: "/* stub */" }));
const studio = await sctx.newPage(); studio.setDefaultTimeout(6000); studio.on("pageerror", (e) => errors.push(`studio: ${e.message}`));
await studio.goto(`http://localhost:${STUDIO}/`); await studio.waitForTimeout(400);
await studio.evaluate(() => localStorage.removeItem("nb.prefs.v1"));
await studio.click(".tpl--meridian"); await studio.waitForTimeout(1400);


const deps = { react: "^19.0.0", "react-dom": "^19.0.0", "@radix-ui/react-slot": "^1.1.0", "@radix-ui/react-tabs": "^1.1.0", "@radix-ui/react-dialog": "^1.1.0", "class-variance-authority": "^0.7.0", clsx: "^2.1.0", "tailwind-merge": "^2.5.0", "lucide-react": "^0.4.0" };
const APP = {
  "w/package.json": JSON.stringify({ name: "w", dependencies: deps }),
  "w/index.html": `<!doctype html><html><head><title>W</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`,
  "w/src/main.tsx": `import { createRoot } from "react-dom/client";\nimport App from "./App";\nimport "./index.css";\ncreateRoot(document.getElementById("root")!).render(<App />);\n`,
  "w/src/index.css": `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n`,
  "w/tailwind.config.js": `module.exports = { content: ["./src/**/*.tsx"], theme: { extend: {} } };`,
  "w/src/lib/utils.ts": `import { clsx, type ClassValue } from "clsx";\nimport { twMerge } from "tailwind-merge";\nexport function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)); }\n`,
  "w/src/components/ui/button.tsx": `import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
const buttonVariants = cva("inline-flex items-center justify-center rounded-md text-sm font-medium", {
  variants: { variant: { default: "bg-slate-900 text-white hover:bg-slate-800", outline: "border border-slate-200 bg-white" }, size: { default: "h-10 px-4 py-2", sm: "h-9 px-3" } },
  defaultVariants: { variant: "default", size: "default" },
});
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> { asChild?: boolean }
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
});
Button.displayName = "Button";
export { Button, buttonVariants };
`,
  "w/src/components/ui/tabs.tsx": `import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";
const Tabs = TabsPrimitive.Root;
const TabsList = React.forwardRef<any, any>(({ className, ...props }, ref) => <TabsPrimitive.List ref={ref} className={cn("inline-flex h-10 items-center rounded-md bg-slate-100 p-1", className)} {...props} />);
const TabsTrigger = React.forwardRef<any, any>(({ className, ...props }, ref) => <TabsPrimitive.Trigger ref={ref} className={cn("px-3 py-1.5 text-sm data-[state=active]:bg-white", className)} {...props} />);
const TabsContent = React.forwardRef<any, any>(({ className, ...props }, ref) => <TabsPrimitive.Content ref={ref} className={cn("mt-2", className)} {...props} />);
export { Tabs, TabsList, TabsTrigger, TabsContent };
`,
  "w/src/components/ui/dialog.tsx": `import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";
const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;
const DialogOverlay = React.forwardRef<any, any>(({ className, ...props }, ref) => <DialogPrimitive.Overlay ref={ref} className={cn("fixed inset-0 z-50 bg-black/80", className)} {...props} />);
const DialogContent = React.forwardRef<any, any>(({ className, children, ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content ref={ref} className={cn("fixed left-[50%] top-[50%] z-50 grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border bg-white p-6", className)} {...props}>
      {children}
      <DialogPrimitive.Close className="absolute right-4 top-4 x">Close</DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPortal>
));
const DialogTitle = React.forwardRef<any, any>(({ className, ...props }, ref) => <DialogPrimitive.Title ref={ref} className={cn("text-lg font-semibold", className)} {...props} />);
export { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogClose };
`,
  "w/src/components/ui/accordion.tsx": `import * as React from "react";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { cn } from "@/lib/utils";
const Accordion = AccordionPrimitive.Root;
const AccordionItem = React.forwardRef<any, any>(({ className, ...props }, ref) => <AccordionPrimitive.Item ref={ref} className={cn("border-b", className)} {...props} />);
const AccordionTrigger = React.forwardRef<any, any>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Header className="flex"><AccordionPrimitive.Trigger ref={ref} className={cn("flex flex-1 items-center justify-between py-4 font-medium", className)} {...props}>{children}</AccordionPrimitive.Trigger></AccordionPrimitive.Header>
));
const AccordionContent = React.forwardRef<any, any>(({ className, children, ...props }, ref) => <AccordionPrimitive.Content ref={ref} className="overflow-hidden text-sm" {...props}><div className={cn("pb-4 pt-0", className)}>{children}</div></AccordionPrimitive.Content>);
export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
`,
  "w/src/App.tsx": `import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
export default function App() {
  return (
    <main className="p-8 app">
      <h1 className="text-2xl font-bold">Plans</h1>
      <div className="flex gap-2"><Button className="go">Start free</Button><Button variant="outline" size="sm" className="talk">Talk to us</Button></div>
      <Tabs defaultValue="month" className="plans">
        <TabsList><TabsTrigger value="month">Monthly</TabsTrigger><TabsTrigger value="year">Yearly</TabsTrigger></TabsList>
        <TabsContent value="month" className="m">10 dollars a month</TabsContent>
        <TabsContent value="year" className="y">100 dollars a year</TabsContent>
      </Tabs>
      <Dialog>
        <DialogTrigger className="open-d">See terms</DialogTrigger>
        <DialogContent className="terms"><DialogTitle>Terms</DialogTitle><p className="tbody">Cancel any time.</p></DialogContent>
      </Dialog>
      <Accordion type="single" collapsible className="faq">
        <AccordionItem value="a"><AccordionTrigger className="ta">Refunds?</AccordionTrigger><AccordionContent className="ca">Within 30 days.</AccordionContent></AccordionItem>
        <AccordionItem value="b"><AccordionTrigger className="tb">Teams?</AccordionTrigger><AccordionContent className="cb">Up to 50 seats.</AccordionContent></AccordionItem>
      </Accordion>
    </main>
  );
}
`,
};
const st = (fn, arg) => studio.evaluate(fn, arg);
let project;
await step("import", async () => {
  await st((files) => window.__wrenImport(files, ""), APP); await studio.waitForTimeout(1500);
  project = await st(() => window.__nbStudio.getState().project);
  const rep = project.importReport.items.map((i) => `${i.name ?? i.path} [${i.outcome}] ${i.note}`).join("\n");
  console.log(rep);
  check("the page comes in as layers (not code)", /^App \[layers\]/m.test(rep), rep.split("\n")[0]);
  check("kit files aren't also listed as code components", (project.codeComponents ?? []).length === 0 && /^Button \[kept\] UI kit/m.test(rep), (project.codeComponents ?? []).map((c) => c.name).join(","));
  check("report names the UI kit", /UI kit \(components\/ui\) \[layers\] 5/.test(rep), rep.split("\n").find((l) => /UI kit/.test(l)));
  const vars = project.logic.state.map((v) => `${v.key}:${v.type}=${JSON.stringify(v.initial)}`).join(" ");
  check("variables: tab, dialog, accordion", /tab:string="month"/.test(vars) && /dialogOpen:boolean=false/.test(vars) && /open:string=""/.test(vars), vars);
  const j = JSON.stringify(project.pages);
  check("buttons carry the cva classes", /bg-slate-900/.test(j) && /border-slate-200/.test(j) && /h-9 px-3/.test(j));
  check("site CSS has the kit's Tailwind classes", /\.bg-slate-900\s*\{/.test(project.siteCss ?? project.css ?? JSON.stringify(project)), "");
});
const frame = () => studio.frameLocator("iframe[title=Canvas]").first();
const vis = async (loc) => (await loc.count()) > 0 && await loc.first().isVisible();
await step("preview", async () => {
  await st(() => window.__nbStudio.getState().setSheet(null)); await studio.waitForTimeout(400);
  await studio.locator("button", { hasText: "Preview" }).first().click(); await studio.waitForTimeout(900);
  const f = frame();
  await f.locator(".app").first().waitFor({ timeout: 8000 });
  const bg = await f.locator("button.go").first().evaluate((e) => getComputedStyle(e).backgroundColor);
  check("Start free is the dark button", /rgb\(15, 23, 42\)/.test(bg), bg);
  check("monthly price first", await vis(f.locator(".m")) && !(await vis(f.locator(".y"))));
  await f.locator("[role=tab]:visible", { hasText: "Yearly" }).click(); await studio.waitForTimeout(300);
  check("Yearly switches the content", await vis(f.locator(".y")) && !(await vis(f.locator(".m"))));
  const sel = await f.locator("[role=tab]:visible", { hasText: "Yearly" }).getAttribute("data-state");
  check("…and Yearly is the active tab", sel === "active", sel);
  check("dialog starts closed", !(await vis(f.locator(".tbody"))));
  await f.locator(".open-d:visible").click(); await studio.waitForTimeout(300);
  check("the trigger opens it", await vis(f.locator(".tbody")));
  await studio.screenshot({ path: `${shots}/shadcn-dialog.png` });
  await f.locator("button.x:visible").click(); await studio.waitForTimeout(300);
  check("Close closes it", !(await vis(f.locator(".tbody"))));
  await f.locator(".open-d:visible").click(); await studio.waitForTimeout(300);
  await f.locator("[data-wren-overlay]:visible").first().click({ position: { x: 10, y: 10 } }); await studio.waitForTimeout(300);
  check("…and so does the overlay", !(await vis(f.locator(".tbody"))));
  check("accordion closed", !(await vis(f.locator(".ca"))) && !(await vis(f.locator(".cb"))));
  await f.locator(".ta:visible").click(); await studio.waitForTimeout(300);
  check("Refunds opens", await vis(f.locator(".ca")) && !(await vis(f.locator(".cb"))));
  await f.locator(".tb:visible").click(); await studio.waitForTimeout(300);
  check("Teams opens, Refunds closes (single)", await vis(f.locator(".cb")) && !(await vis(f.locator(".ca"))));
  await f.locator(".tb:visible").click(); await studio.waitForTimeout(300);
  check("collapsible: clicking it again closes it", !(await vis(f.locator(".cb"))));
  await studio.screenshot({ path: `${shots}/shadcn.png` });
  await studio.locator("button", { hasText: "Edit" }).first().click(); await studio.waitForTimeout(400);
});
await step("check against the original", async () => {
  const v = await st(() => window.__wrenVerify([1280]));
  for (const pg of v.pages) console.log(" ", pg.path, pg.error ?? "", pg.widths.map((w) => `t${w.text.toFixed(2)} l${w.layout.toFixed(2)} s${w.styles.toFixed(2)} ${w.styleDiffs.slice(0, 3).join(" ; ")}`).join(" "));
  check("text matches", v.pages.every((p) => !p.error && p.widths[0].text >= 0.95), v.pages.map((p) => `${p.path} ${p.error ?? p.widths[0].text}`).join(", "));
  check("…and the look is close", v.pages.every((p) => p.widths[0].styles >= 0.8), v.pages.map((p) => `${p.path} ${p.widths[0].styles}`).join(", "));
});
check("no page errors", errors.length === 0, errors.join(" | "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close(); studioSrv.close(); process.exit(results.every(Boolean) ? 0 : 1);
