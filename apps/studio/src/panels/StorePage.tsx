import { useNavItem } from "../nav.ts";
import { useState } from "react";
import { ChevronLeft, CreditCard, LayoutTemplate, Package, Plus, Receipt, ShoppingBag, Tag, Trash2, Truck } from "lucide-react";
import {
  CURRENCIES, PAYMENT_INFO, addCoupon, addProduct, addShopPages, enableStore, majorOf, minorOf, removeCoupon, removeProduct, setOptions, setTaxRates, setZones, storeIssues, updateCoupon, updateProduct, updateStore,
  type Coupon, type PaymentProvider, type Product, type Project, type ShippingZone, type StoreConfig,
} from "../../../../packages/core/src/index.ts";
import { money } from "../../../../packages/compiler-react/runtime/commerce.ts";
import { Button, Group, Row, Segmented, Select, Switch, TextInput } from "../ui/kit.tsx";
import { OneClickRow, BackendPicker } from "./OneClickRow.tsx";
import { useStudio } from "../state.ts";

/**
 * v1.0c Store workspace: products (options → variants, stock, digital files, subscriptions), coupons, tax +
 * shipping, payments (Stripe, Razorpay, PayPal) and the test orders placed in Preview.
 */

const commit = (fn: (p: Project) => Project, coalesce?: string) => useStudio.getState().commit(fn, coalesce ? { coalesce } : undefined);
type Tab = "products" | "coupons" | "tax" | "payments" | "orders";
let tabMem: Tab = "products";
let prodMem: string | null = null;

/** Major-unit text field for a minor-unit amount. */
function MoneyInput({ label, value, cur, onChange, optional }: { label: string; value: number | undefined; cur: string; onChange: (v: number | undefined) => void; optional?: boolean }) {
  const [txt, setTxt] = useState(value === undefined ? "" : String(majorOf(value, cur)));
  return <TextInput ariaLabel={label} mono value={txt} placeholder={optional ? "None" : "0"} onChange={(v) => { setTxt(v); const n = Number(v.replace(/[^\d.]/g, "")); if (!v.trim() && optional) onChange(undefined); else if (Number.isFinite(n)) onChange(minorOf(n, cur)); }} />;
}
const intOrNull = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.floor(Number(v) || 0)));

export function StorePage({ compact }: { compact: boolean }) {
  const project = useStudio((s) => s.project)!;
  // v2.5f the tab lives in the address (?item=orders).
  const [navTab, setNavTab] = useNavItem("store");
  const tab = (["products", "coupons", "tax", "payments", "orders"].includes(navTab ?? "") ? navTab : tabMem) as Tab;
  const setTab = (t: Tab) => { tabMem = t; setNavTab(t); };
  const st = project.store;
  const back = compact && <div className="wpage__nav"><button type="button" className="back" onClick={() => useStudio.getState().setWorkspace("design")}><ChevronLeft size={22} strokeWidth={2.6} /><span>Design</span></button></div>;
  if (!st) {
    return (
      <div className={`wpage${compact ? " wpage--compact" : ""}`}><div className="wpage__pane store-empty">
        {back}
        <span className="store-hero"><ShoppingBag size={34} strokeWidth={2} /></span>
        <h1 className="wpage__title">Sell from this app</h1>
        <p className="hint">Products with sizes and colours, stock, digital downloads and subscriptions. Coupons, GST / VAT, shipping zones. Buyers pay with Stripe, Razorpay or PayPal, and every price is checked again on your server.</p>
        <div className="store-empty__cta">
          <Button kind="filled" icon={<ShoppingBag size={15} strokeWidth={2.4} />} onClick={() => commit((p) => enableStore(p))}>Turn on the store</Button>
          <Button kind="tinted" icon={<LayoutTemplate size={15} strokeWidth={2.4} />} onClick={() => { commit((p) => addShopPages(p)); useStudio.getState().flash("Added Shop, Cart + Thank you pages"); }}>Store + starter pages</Button>
        </div>
      </div></div>
    );
  }
  const issues = storeIssues(project);
  const tabs: { value: Tab; label: string; icon: typeof Package; sub: string }[] = [
    { value: "products", label: "Products", icon: Package, sub: `${st.products.length} product${st.products.length === 1 ? "" : "s"}` },
    { value: "coupons", label: "Coupons", icon: Tag, sub: `${st.coupons.filter((c) => c.active).length} active` },
    { value: "tax", label: "Tax + shipping", icon: Truck, sub: `${st.tax.rates.length} rate${st.tax.rates.length === 1 ? "" : "s"} · ${st.shipping.zones.length} zone${st.shipping.zones.length === 1 ? "" : "s"}` },
    { value: "payments", label: "Payments", icon: CreditCard, sub: st.payments.map((x) => PAYMENT_INFO[x].label).join(", ") || "None on" },
    { value: "orders", label: "Test orders", icon: Receipt, sub: `${project.data.orders?.length ?? 0} from Preview` },
  ];
  const list = (
    <div className="int-list">
      {tabs.map((t) => (
        <button key={t.value} type="button" className={`nav-row${tab === t.value ? " is-on" : ""}`} onClick={() => setTab(t.value)} data-store-tab={t.value}>
          <span className="int-tile store-tile"><t.icon size={16} strokeWidth={2.4} color="#fff" /></span>
          <span className="nav-row__main"><span className="nav-row__name">{t.label}</span><span className="nav-row__sub">{t.sub}</span></span>
        </button>
      ))}
      <div className="pad store-side">
        <Row label="Store on"><Switch label="Store on" checked={st.enabled} onChange={(v) => commit((p) => updateStore(p, { enabled: v }))} /></Row>
        {!project.pages.some((pg) => pg.route === "/cart") && <Button kind="tinted" size="sm" icon={<LayoutTemplate size={14} strokeWidth={2.4} />} onClick={() => { commit((p) => addShopPages(p)); useStudio.getState().flash("Added Shop, Cart + Thank you pages"); }}>Add shop pages</Button>}
        {issues.length > 0 && <ul className="store-issues">{issues.slice(0, 4).map((i, k) => <li key={k} className={i.level === "error" ? "is-bad" : ""}>{i.message}</li>)}</ul>}
      </div>
    </div>
  );
  const detail = tab === "products" ? <Products project={project} st={st} /> : tab === "coupons" ? <Coupons project={project} st={st} /> : tab === "tax" ? <TaxShipping st={st} /> : tab === "payments" ? <Payments project={project} st={st} /> : <Orders project={project} />;
  if (compact) return <div className="wpage wpage--compact"><div className="wpage__pane">{back}<h1 className="wpage__title">Store</h1>{list}{detail}</div></div>;
  return <div className="wpage"><aside className="wpage__list glass"><h2 className="wpage__list-title">Store</h2>{list}</aside><section className="wpage__detail">{detail}</section></div>;
}

// ---------------------------------------------------------------- Products

function Products({ project, st }: { project: Project; st: StoreConfig }) {
  const [, force] = useState(0);
  const cur = st.products.find((x) => x.id === prodMem) ?? st.products[0];
  const pick = (id: string) => { prodMem = id; force((n) => n + 1); };
  return (
    <div className="int-detail">
      <div className="int-head"><h2 className="int-h">Products</h2>
        <Select ariaLabel="Currency" value={st.currency} onChange={(v) => commit((p) => updateStore(p, { currency: v }))} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        <Button kind="filled" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} onClick={() => { let id = ""; commit((p) => { const r = addProduct(p); id = r.id; return r.project; }); pick(id); }}>Add product</Button>
      </div>
      {st.products.length > 0 && <div className="store-chips">{st.products.map((x) => (
        <button key={x.id} type="button" className={`chip${cur?.id === x.id ? " is-on" : ""}`} onClick={() => pick(x.id)} data-product={x.id}>{x.name}{!x.active ? " (hidden)" : ""}</button>
      ))}</div>}
      {!st.products.length && <p className="hint">No products yet. They show up in the Products collection, so grids, lists and one page per product work like any CMS data.</p>}
      {cur && <ProductEditor key={cur.id} project={project} st={st} pr={cur} />}
    </div>
  );
}

function ProductEditor({ st, pr }: { project: Project; st: StoreConfig; pr: Product }) {
  const set = (patch: Partial<Product>, key?: string) => commit((p) => updateProduct(p, pr.id, patch), key ? `pr:${pr.id}:${key}` : undefined);
  const cur = st.currency;
  const [optTxt, setOptTxt] = useState(pr.options.map((o) => `${o.name}: ${o.values.join(", ")}`).join("\n"));
  const applyOpts = (t: string) => {
    setOptTxt(t);
    const opts = t.split("\n").map((l) => l.split(":")).filter((x) => x[0]?.trim() && x[1]?.trim()).map(([n, v]) => ({ name: n!.trim(), values: [...new Set(v!.split(",").map((s) => s.trim()).filter(Boolean))] }));
    commit((p) => setOptions(p, pr.id, opts), `opt:${pr.id}`);
  };
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Group title="Product">
        <Row label="Name" stack><TextInput ariaLabel="Product name" value={pr.name} onChange={(v) => set({ name: v }, "name")} /></Row>
        <Row label="Description" stack><TextInput ariaLabel="Product description" value={pr.description ?? ""} placeholder="Short and specific" onChange={(v) => set({ description: v }, "desc")} /></Row>
        <Row label="Image URL" stack><TextInput ariaLabel="Product image" mono value={pr.images[0] ?? ""} placeholder="https://… or pick from Assets" onChange={(v) => set({ images: v.trim() ? [v.trim(), ...pr.images.slice(1)] : pr.images.slice(1) }, "img")} /></Row>
        <Row label="Slug"><TextInput ariaLabel="Product slug" mono value={pr.slug} onChange={(v) => set({ slug: v.toLowerCase().replace(/[^a-z0-9-]+/g, "-") }, "slug")} /></Row>
        <Row label="On sale"><Switch label="Product on sale" checked={pr.active} onChange={(v) => set({ active: v })} /></Row>
      </Group>
      <Group title="Price" footer={st.tax.inclusive ? "Prices include tax." : "Tax is added at checkout."}>
        <Row label={`Price (${cur})`}><MoneyInput label="Price" value={pr.price} cur={cur} onChange={(v) => set({ price: v ?? 0 }, "price")} /></Row>
        <Row label="Compare at"><MoneyInput label="Compare at price" value={pr.compareAt} cur={cur} optional onChange={(v) => set({ compareAt: v }, "cmp")} /></Row>
        <Row label="Taxable"><Switch label="Taxable" checked={pr.taxable} onChange={(v) => set({ taxable: v })} /></Row>
      </Group>
      <Group title="Kind">
        <div className="pad"><Segmented id={`kind-${pr.id}`} size="sm" value={pr.kind} onChange={(v) => set({ kind: v as Product["kind"], ...(v === "subscription" && !pr.interval ? { interval: "month" } : {}) })} options={[{ value: "physical", label: "Physical" }, { value: "digital", label: "Digital" }, { value: "subscription", label: "Subscription" }]} /></div>
        {pr.kind === "digital" && <Row label="File buyers get" stack><TextInput ariaLabel="Digital file" mono value={pr.file ?? ""} placeholder="https://… (sent with the paid order)" onChange={(v) => set({ file: v.trim() || undefined }, "file")} /></Row>}
        {pr.kind === "subscription" && <>
          <Row label="Billed every"><Select ariaLabel="Billing period" value={pr.interval ?? "month"} onChange={(v) => set({ interval: v as Product["interval"] })} options={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "year", label: "Year" }]} /></Row>
          <Row label="Free trial (days)"><TextInput ariaLabel="Trial days" mono value={pr.trialDays ? String(pr.trialDays) : ""} placeholder="0" onChange={(v) => set({ trialDays: Math.max(0, Math.floor(Number(v) || 0)) || undefined }, "trial")} /></Row>
        </>}
        {pr.kind === "physical" && <Row label="Weight (g)"><TextInput ariaLabel="Weight" mono value={pr.weightGrams ? String(pr.weightGrams) : ""} placeholder="Optional" onChange={(v) => set({ weightGrams: Math.floor(Number(v) || 0) || undefined }, "wt")} /></Row>}
      </Group>
      <Group title="Options + variants" footer="One option per line, e.g. Size: S, M, L. Every combination becomes a variant with its own price, stock and SKU.">
        <div className="pad"><textarea className="input mono store-opts" aria-label="Product options" rows={Math.max(2, pr.options.length + 1)} value={optTxt} placeholder={"Size: S, M, L\nColour: Ash, Clay"} onChange={(e) => applyOpts(e.target.value)} /></div>
        {!pr.variants.length && <>
          <Row label="Stock"><TextInput ariaLabel="Stock" mono value={pr.stock === null || pr.stock === undefined ? "" : String(pr.stock)} placeholder="Unlimited" onChange={(v) => set({ stock: intOrNull(v) }, "stock")} /></Row>
          <Row label="SKU"><TextInput ariaLabel="SKU" mono value={pr.sku ?? ""} placeholder="Optional" onChange={(v) => set({ sku: v.trim() || undefined }, "sku")} /></Row>
        </>}
        {pr.variants.length > 0 && <div className="store-variants" role="table" aria-label="Variants">
          <div className="store-variants__row store-variants__head" role="row"><span>Variant</span><span>Price</span><span>Stock</span><span>SKU</span></div>
          {pr.variants.map((v) => (
            <div key={v.id} className="store-variants__row" role="row" data-variant={v.id}>
              <span className="store-variants__name">{Object.values(v.options).join(" / ")}</span>
              <MoneyInput label={`Price ${Object.values(v.options).join(" ")}`} value={v.price} cur={cur} optional onChange={(n) => set({ variants: pr.variants.map((x) => (x.id === v.id ? { ...x, price: n } : x)) }, `vp:${v.id}`)} />
              <TextInput ariaLabel={`Stock ${Object.values(v.options).join(" ")}`} mono value={v.stock === null || v.stock === undefined ? "" : String(v.stock)} placeholder="∞" onChange={(s) => set({ variants: pr.variants.map((x) => (x.id === v.id ? { ...x, stock: intOrNull(s) } : x)) }, `vs:${v.id}`)} />
              <TextInput ariaLabel={`SKU ${Object.values(v.options).join(" ")}`} mono value={v.sku ?? ""} placeholder="—" onChange={(s) => set({ variants: pr.variants.map((x) => (x.id === v.id ? { ...x, sku: s.trim() || undefined } : x)) }, `vk:${v.id}`)} />
            </div>
          ))}
        </div>}
      </Group>
      <div className="pad">{confirm
        ? <Button kind="danger" size="sm" onClick={() => { commit((p) => removeProduct(p, pr.id)); prodMem = null; }}>Delete {pr.name}</Button>
        : <Button kind="gray" size="sm" icon={<Trash2 size={14} strokeWidth={2.4} />} onClick={() => setConfirm(true)}>Delete product</Button>}</div>
    </>
  );
}

// ---------------------------------------------------------------- Coupons

function Coupons({ st }: { project: Project; st: StoreConfig }) {
  return (
    <div className="int-detail">
      <div className="int-head"><h2 className="int-h">Coupons</h2><Button kind="filled" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} onClick={() => commit((p) => addCoupon(p, "SAVE10"))}>Add coupon</Button></div>
      <p className="hint">Codes never appear in the published page (only a fingerprint does), and the server checks them again at checkout.</p>
      {st.coupons.map((c) => <CouponRow key={c.code} st={st} c={c} />)}
      {!st.coupons.length && <p className="hint pad">No coupons yet.</p>}
    </div>
  );
}
function CouponRow({ st, c }: { st: StoreConfig; c: Coupon }) {
  const [code, setCode] = useState(c.code);
  const set = (patch: Partial<Coupon>, key?: string) => commit((p) => updateCoupon(p, c.code, patch), key ? `cp:${c.code}:${key}` : undefined);
  return (
    <Group title={c.code} footer={c.kind === "freeShipping" ? "Free shipping on the order." : undefined}>
      <Row label="Code"><input className="input mono" aria-label={`Coupon code ${c.code}`} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ""))} onBlur={() => { if (code !== c.code && code.trim()) set({ code }); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></Row>
      <div className="pad"><Segmented id={`ck-${c.code}`} size="sm" value={c.kind} onChange={(v) => set({ kind: v as Coupon["kind"] })} options={[{ value: "percent", label: "% off" }, { value: "fixed", label: `${st.currency} off` }, { value: "freeShipping", label: "Free shipping" }]} /></div>
      {c.kind === "percent" && <Row label="Percent"><TextInput ariaLabel={`Percent ${c.code}`} mono value={String(c.amount)} onChange={(v) => set({ amount: Math.min(100, Math.max(0, Number(v) || 0)) }, "amt")} /></Row>}
      {c.kind === "fixed" && <Row label={`Amount (${st.currency})`}><MoneyInput label={`Amount ${c.code}`} value={c.amount} cur={st.currency} onChange={(v) => set({ amount: v ?? 0 }, "amt")} /></Row>}
      <Row label="Minimum order"><MoneyInput label={`Minimum ${c.code}`} value={c.minSubtotal} cur={st.currency} optional onChange={(v) => set({ minSubtotal: v }, "min")} /></Row>
      <Row label="Expires"><input className="input mono" type="date" aria-label={`Expires ${c.code}`} value={c.expires ?? ""} onChange={(e) => set({ expires: e.target.value || undefined })} /></Row>
      <Row label="Active"><Switch label={`Active ${c.code}`} checked={c.active} onChange={(v) => set({ active: v })} /></Row>
      <div className="pad"><Button kind="gray" size="sm" icon={<Trash2 size={13} strokeWidth={2.4} />} onClick={() => commit((p) => removeCoupon(p, c.code))}>Remove</Button></div>
    </Group>
  );
}

// ---------------------------------------------------------------- Tax + shipping

function TaxShipping({ st }: { st: StoreConfig }) {
  const rates = st.tax.rates;
  const zones = st.shipping.zones;
  const setZ = (z: ShippingZone[]) => commit((p) => setZones(p, z), "zones");
  return (
    <div className="int-detail">
      <h2 className="int-h">Tax + shipping</h2>
      <Group title="Tax" footer="Most specific match wins: country + region, then country, then * (everywhere else).">
        <Row label="Prices include tax"><Switch label="Prices include tax" checked={st.tax.inclusive} onChange={(v) => commit((p) => setTaxRates(p, rates, v))} /></Row>
        {rates.map((r, i) => (
          <div key={i} className="store-kv pad" data-tax={i}>
            <TextInput ariaLabel={`Tax country ${i + 1}`} mono value={r.country} placeholder="IN or *" onChange={(v) => commit((p) => setTaxRates(p, rates.map((x, j) => (j === i ? { ...x, country: v.toUpperCase().slice(0, 2) || "*" } : x))), `tc${i}`)} />
            <TextInput ariaLabel={`Tax region ${i + 1}`} value={r.region ?? ""} placeholder="Region (optional)" onChange={(v) => commit((p) => setTaxRates(p, rates.map((x, j) => (j === i ? { ...x, region: v || undefined } : x))), `tr${i}`)} />
            <TextInput ariaLabel={`Tax name ${i + 1}`} value={r.name ?? ""} placeholder="GST / VAT" onChange={(v) => commit((p) => setTaxRates(p, rates.map((x, j) => (j === i ? { ...x, name: v || undefined } : x))), `tn${i}`)} />
            <TextInput ariaLabel={`Tax rate ${i + 1}`} mono value={String(r.rate)} onChange={(v) => commit((p) => setTaxRates(p, rates.map((x, j) => (j === i ? { ...x, rate: Math.max(0, Number(v) || 0) } : x))), `tp${i}`)} />
            <span className="hint">%</span>
            <button type="button" className="rule__x" aria-label={`Remove tax rate ${i + 1}`} onClick={() => commit((p) => setTaxRates(p, rates.filter((_, j) => j !== i)))}>×</button>
          </div>
        ))}
        <div className="pad"><Button kind="tinted" size="sm" icon={<Plus size={13} strokeWidth={2.8} />} onClick={() => commit((p) => setTaxRates(p, [...rates, { country: "*", rate: 0 }]))}>Add tax rate</Button></div>
      </Group>
      {zones.map((z, zi) => (
        <Group key={z.id} title={`Shipping · ${z.name}`} footer={`Countries: ${z.countries.join(", ")}. Free-over uses the total after discounts.`}>
          <Row label="Zone name"><TextInput ariaLabel={`Zone name ${zi + 1}`} value={z.name} onChange={(v) => setZ(zones.map((x, j) => (j === zi ? { ...x, name: v } : x)))} /></Row>
          <Row label="Countries" stack><TextInput ariaLabel={`Zone countries ${zi + 1}`} mono value={z.countries.join(", ")} placeholder="IN, LK or *" onChange={(v) => setZ(zones.map((x, j) => (j === zi ? { ...x, countries: v.split(",").map((c) => c.trim().toUpperCase()).filter(Boolean) } : x)))} /></Row>
          {z.rates.map((r, ri) => (
            <div key={r.id} className="store-kv pad">
              <TextInput ariaLabel={`Rate name ${zi + 1}.${ri + 1}`} value={r.name} onChange={(v) => setZ(zones.map((x, j) => (j === zi ? { ...x, rates: x.rates.map((y, k) => (k === ri ? { ...y, name: v } : y)) } : x)))} />
              <MoneyInput label={`Rate price ${zi + 1}.${ri + 1}`} value={r.price} cur={st.currency} onChange={(v) => setZ(zones.map((x, j) => (j === zi ? { ...x, rates: x.rates.map((y, k) => (k === ri ? { ...y, price: v ?? 0 } : y)) } : x)))} />
              <span className="hint">free over</span>
              <MoneyInput label={`Free over ${zi + 1}.${ri + 1}`} value={r.freeOver} cur={st.currency} optional onChange={(v) => setZ(zones.map((x, j) => (j === zi ? { ...x, rates: x.rates.map((y, k) => (k === ri ? { ...y, freeOver: v } : y)) } : x)))} />
            </div>
          ))}
          <div className="pad store-row-btns">
            <Button kind="tinted" size="sm" icon={<Plus size={13} strokeWidth={2.8} />} onClick={() => setZ(zones.map((x, j) => (j === zi ? { ...x, rates: [...x.rates, { id: `rate_${Date.now().toString(36)}`, name: "Express", price: minorOf(199, st.currency) }] } : x)))}>Add rate</Button>
            <Button kind="gray" size="sm" icon={<Trash2 size={13} strokeWidth={2.4} />} onClick={() => setZ(zones.filter((_, j) => j !== zi))}>Remove zone</Button>
          </div>
        </Group>
      ))}
      <div className="pad"><Button kind="tinted" size="sm" icon={<Plus size={13} strokeWidth={2.8} />} onClick={() => setZ([...zones, { id: `zone_${Date.now().toString(36)}`, name: "New zone", countries: ["*"], rates: [{ id: `rate_${Date.now().toString(36)}`, name: "Standard", price: 0 }] }])}>Add shipping zone</Button></div>
    </div>
  );
}

// ---------------------------------------------------------------- Payments

function Payments({ project, st }: { project: Project; st: StoreConfig }) {
  const toggle = (x: PaymentProvider, on: boolean) => commit((p) => updateStore(p, { payments: on ? [...st.payments, x] : st.payments.filter((y) => y !== x) }));
  const pages = project.pages.map((pg) => ({ value: pg.route, label: `${pg.name} (${pg.route})` }));
  return (
    <div className="int-detail">
      <h2 className="int-h">Payments</h2>
      <p className="hint">Connect your payment account so buyers pay you directly. JXCode checks order prices on the server before charging.</p>
      {(Object.keys(PAYMENT_INFO) as PaymentProvider[]).map((x) => {
        const info = PAYMENT_INFO[x];
        const on = st.payments.includes(x);
        return (
          <Group key={x} title={info.label} footer={on ? info.note : undefined}>
            <Row label={<span className="srow-label"><span className="store-dot" style={{ background: info.color }} /> {info.label}{" · one-time + subscriptions"}</span>}><Switch label={`Use ${info.label}`} checked={on} onChange={(v) => toggle(x, v)} /></Row>
            {on && <OneClickRow project={project} service={x} hint={`Sign in or create your ${info.label} account in the same window.`} />}
          </Group>
        );
      })}
      <Group title="Orders + stock" footer={(st.orders ?? "supabase") === "firebase" ? "Orders go to Firestore (wren_orders), written by your server with FIREBASE_SERVICE_ACCOUNT. Buyers read only their own: paste firebase/wren-store.rules from the export into your rules." : "Optional. Without it, paid orders go to your order webhook (Zapier, Make, n8n) or the server log."}>
        <Row label="Keep orders in"><Select ariaLabel="Keep orders in" value={st.orders ?? "supabase"} onChange={(v) => commit((p) => updateStore(p, { orders: v as "supabase" | "firebase" | "none" }))}
          options={[{ value: "supabase", label: "Supabase (orders + live stock)" }, { value: "firebase", label: "Firebase (Firestore)" }, { value: "none", label: "Nowhere (webhook only)" }]} /></Row>
        {(st.orders ?? "supabase") === "supabase" && <OneClickRow project={project} service="supabase" hint="Save orders and track stock in your Supabase project. JXCode creates the tables.">
          <BackendPicker project={project} service="supabase" />
        </OneClickRow>}
        {st.orders === "firebase" && <OneClickRow project={project} service="firebase" hint="Use the Firebase project your app signs in with."><BackendPicker project={project} service="firebase" /></OneClickRow>}
      </Group>
      <Group title="Order emails" footer={project.email?.provider ? "Sent with your Email settings. In the receipt: {items}, {total}, {order}, {downloads} (the download links), {store}, {email}." : "Set up Email first (Project settings → Email): receipts are sent with it."}>
        <Row label="Receipt to the buyer"><Switch label="Receipt to the buyer" checked={!!st.emails?.receipt} onChange={(v) => commit((p) => updateStore(p, { emails: { ...(p.store?.emails ?? { receipt: false }), receipt: v } }))} /></Row>
        {st.emails?.receipt && <>
          <Row label="Subject"><TextInput ariaLabel="Receipt subject" value={st.emails.receiptSubject ?? ""} placeholder="Your order from {store}" onChange={(v) => commit((p) => updateStore(p, { emails: { ...p.store!.emails!, receiptSubject: v } }), "rs")} /></Row>
          <div className="pad"><TextInput ariaLabel="Receipt text" multiline rows={5} value={st.emails.receiptBody ?? ""} placeholder={"Thanks for your order!\n\n{items}\n\nTotal: {total}\nOrder: {order}\n\n{downloads}"} onChange={(v) => commit((p) => updateStore(p, { emails: { ...p.store!.emails!, receiptBody: v } }), "rb")} /></div>
        </>}
        <Row label="Tell me about new orders"><TextInput ariaLabel="New order email" value={st.emails?.notify ?? ""} placeholder="you@example.com" onChange={(v) => commit((p) => updateStore(p, { emails: { ...(p.store?.emails ?? { receipt: false }), notify: v } }), "rn")} /></Row>
      </Group>
      {st.products.some((x) => x.kind === "digital") && (
        <Group title="Downloads" footer="Digital products: buyers get a signed link (in the receipt and on the thank-you page) that stops working after this long. Set DOWNLOAD_SECRET on your host to turn signing on.">
          <Row label="Links last (hours)"><TextInput ariaLabel="Download link hours" mono value={String(st.downloadHours ?? 72)} onChange={(v) => commit((p) => updateStore(p, { downloadHours: Math.max(1, Math.min(2160, Math.round(Number(v) || 72))) }), "dh")} /></Row>
        </Group>
      )}
      <Group title="Refunds" footer="Refunds use the original payment service. Set STORE_ADMIN_KEY on your host and POST /api/refund with { provider, id, amount? } and Authorization: Bearer <key>. JXCode Agent can prepare this request.">
        <Row label="Refund endpoint"><span className="mono hint">/api/refund</span></Row>
      </Group>
      <Group title="After paying">
        <Row label="Success page"><Select ariaLabel="Success page" value={st.successPage} onChange={(v) => commit((p) => updateStore(p, { successPage: v }))} options={[...(pages.some((x) => x.value === st.successPage) ? [] : [{ value: st.successPage, label: `${st.successPage} (missing)` }]), ...pages]} /></Row>
        <Row label="Cancel page"><Select ariaLabel="Cancel page" value={st.cancelPage} onChange={(v) => commit((p) => updateStore(p, { cancelPage: v }))} options={[...(pages.some((x) => x.value === st.cancelPage) ? [] : [{ value: st.cancelPage, label: `${st.cancelPage} (missing)` }]), ...pages]} /></Row>
        <Row label="Default country"><TextInput ariaLabel="Default country" mono value={st.defaultCountry} onChange={(v) => commit((p) => updateStore(p, { defaultCountry: v.toUpperCase().slice(0, 2) }), "dc")} /></Row>
        <Row label="Store name"><TextInput ariaLabel="Store name" value={st.name} onChange={(v) => commit((p) => updateStore(p, { name: v }), "sn")} /></Row>
      </Group>
    </div>
  );
}

// ---------------------------------------------------------------- Orders

function Orders({ project }: { project: Project }) {
  const orders = project.data.orders ?? [];
  return (
    <div className="int-detail">
      <h2 className="int-h">Test orders</h2>
      <p className="hint">Orders placed in Preview (nothing is charged). In the published app, paid orders arrive through the payment webhooks and go to ORDERS_WEBHOOK_URL.</p>
      {orders.map((o) => (
        <Group key={o.id} title={`${new Date(o.at).toLocaleString()} · ${o.provider}`} footer={o.email}>
          {o.lines.map((l, i) => <Row key={i} label={`${l.name} × ${l.qty}`}><span className="mono">{money(l.total, o.currency)}</span></Row>)}
          <Row label={<strong>Total</strong>}><strong className="mono" data-order-total>{money(o.total, o.currency)}</strong></Row>
        </Group>
      ))}
      {!orders.length && <p className="hint pad">No test orders yet. Press Checkout in Preview.</p>}
    </div>
  );
}
