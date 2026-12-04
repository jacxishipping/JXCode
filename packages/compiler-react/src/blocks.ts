import { V08_CSS } from "./v08.ts";
import { V09A_CSS } from "./css-v09a.ts";
import { V07_CSS } from "./css-v07.ts";
import { V06_CSS } from "./css-v06.ts";

/** React source templates for every block in the core registry. Only used blocks get emitted. */
export interface BlockTemplate { component: string; file: string; source: string; css: string }

const navbar: BlockTemplate = {
  component: "Navbar", file: "Navbar.tsx",
  source: `import type { ReactNode } from "react";
import { Link } from "../runtime/router";
import { cx, type BlockRest } from "./_block";

export interface NavbarProps {
  brand: string;
  links?: { label: string; to: string }[];
  showCart?: boolean;
  cartTo?: string;
  cartCount?: number;
  /** Show the sign-in button / user menu passed in \`account\`. */
  showAccount?: boolean;
  accountRoute?: string;
  account?: ReactNode;
  /** On phones, fold the links into a menu button instead of wrapping them onto a second row. */
  phoneMenu?: boolean;
}

export function Navbar({ brand, links = [], showCart = false, cartTo = "/cart", cartCount = 0, showAccount = false, account, phoneMenu = false, className, ...rest }: NavbarProps & BlockRest) {
  return (
    <header className={cx("b-navbar", phoneMenu && "b-navbar--menu", className)} {...rest}>
      <div className="b-navbar__inner">
        <Link to="/" className="b-navbar__brand">{brand}</Link>
        {phoneMenu && (
          <details className="b-navbar__menu">
            <summary className="b-navbar__toggle" aria-label="Menu"><span /><span /></summary>
            <nav className="b-navbar__sheet">
              {links.map((l) => <Link key={l.to + l.label} to={l.to} className="b-navbar__sheet-link">{l.label}</Link>)}
              {showCart && <Link to={cartTo} className="b-navbar__sheet-link">Cart ({cartCount})</Link>}
            </nav>
          </details>
        )}
        <nav className="b-navbar__links">
          {links.map((l) => (
            <Link key={l.to + l.label} to={l.to} className="b-navbar__link">{l.label}</Link>
          ))}
          {showCart && (
            <Link to={cartTo} className="b-navbar__cart">
              Cart <span className="b-navbar__count" data-testid="cart-count">{cartCount}</span>
            </Link>
          )}
          {showAccount && account && <span className="b-navbar__account">{account}</span>}
        </nav>
      </div>
    </header>
  );
}
`,
  css: `.b-navbar { position: sticky; top: 0; z-index: 20; background: var(--color-surface); border-bottom: 1px solid var(--color-border); }
.b-navbar__inner { max-width: 1120px; margin: 0 auto; padding: 14px 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.b-navbar__brand { font-family: var(--font-heading); font-weight: 800; font-size: var(--font-lg); color: var(--color-text); text-decoration: none; letter-spacing: -0.02em; }
.b-navbar__links { display: flex; gap: 20px; align-items: center; flex-wrap: wrap; }
.b-navbar__menu { display: none; position: relative; }
.b-navbar__toggle { list-style: none; cursor: pointer; width: 44px; height: 44px; margin: -8px -10px -8px 0; display: grid; place-content: center; gap: 6px; border-radius: 999px; }
.b-navbar__toggle::-webkit-details-marker { display: none; }
.b-navbar__toggle span { display: block; width: 22px; height: 2px; border-radius: 2px; background: var(--color-text); transition: transform .25s ease; }
.b-navbar__menu[open] .b-navbar__toggle span:first-child { transform: translateY(4px) rotate(45deg); }
.b-navbar__menu[open] .b-navbar__toggle span:last-child { transform: translateY(-4px) rotate(-45deg); }
.b-navbar__sheet { position: absolute; right: -10px; top: calc(100% + 14px); min-width: 220px; display: flex; flex-direction: column; padding: 8px; border-radius: 18px; background: var(--color-surface); border: 1px solid var(--color-border); box-shadow: 0 18px 40px rgba(0,0,0,.14); animation: b-navbar-in .2s ease; }
.b-navbar__sheet-link { padding: 12px 14px; border-radius: 12px; color: var(--color-text); text-decoration: none; font-weight: 600; font-size: var(--font-lg); }
.b-navbar__sheet-link:hover, .b-navbar__sheet-link[aria-current="page"] { background: var(--color-background); }
@keyframes b-navbar-in { from { opacity: 0; transform: translateY(-6px); } }
@media (max-width: 599px) { .b-navbar--menu .b-navbar__links > .b-navbar__link, .b-navbar--menu .b-navbar__links > .b-navbar__cart { display: none; } .b-navbar--menu .b-navbar__menu { display: block; margin-left: auto; } .b-navbar--menu .b-navbar__inner { flex-wrap: nowrap; } }
.b-navbar__link { color: var(--color-muted); text-decoration: none; font-weight: 600; }
.b-navbar__link:hover { color: var(--color-text); }
.b-navbar__cart { display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: var(--radius-full); background: var(--color-primary); color: var(--color-onPrimary); text-decoration: none; font-weight: 700; }
.b-navbar__count { background: var(--color-onPrimary); color: var(--color-primary); border-radius: var(--radius-full); min-width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; font-size: var(--font-xs); }
`,
};

const hero: BlockTemplate = {
  component: "Hero", file: "Hero.tsx",
  source: `import { cx, type BlockRest } from "./_block";

export interface HeroProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  ctaLabel?: string;
  ctaAction?: () => void;
  image?: string;
  align?: "split" | "center";
}

export function Hero({ eyebrow, title, subtitle, ctaLabel, ctaAction, image, align = "split", className, ...rest }: HeroProps & BlockRest) {
  return (
    <section className={cx(\`b-hero b-hero--\${align}\`, className)} {...rest}>
      <div className="b-hero__inner">
        <div className="b-hero__copy">
          {eyebrow && <span className="b-hero__eyebrow">{eyebrow}</span>}
          <h1 className="b-hero__title">{title}</h1>
          {subtitle && <p className="b-hero__subtitle">{subtitle}</p>}
          {ctaLabel && (
            <button type="button" className="btn btn--primary btn--lg" onClick={() => ctaAction?.()}>{ctaLabel}</button>
          )}
        </div>
        {image && <img className="b-hero__image" src={image} alt="" />}
      </div>
    </section>
  );
}
`,
  css: `.b-hero { padding: 72px 24px; background: var(--color-background); }
.b-hero__inner { max-width: 1120px; margin: 0 auto; display: grid; gap: 48px; align-items: center; }
.b-hero--split .b-hero__inner { grid-template-columns: 1.1fr 1fr; }
.b-hero--center .b-hero__inner { grid-template-columns: 1fr; text-align: center; justify-items: center; }
.b-hero__copy { display: flex; flex-direction: column; gap: 20px; align-items: flex-start; }
.b-hero--center .b-hero__copy { align-items: center; }
.b-hero__eyebrow { font-weight: 800; text-transform: uppercase; letter-spacing: 0.12em; font-size: var(--font-xs); color: var(--color-accent); }
.b-hero__title { font-family: var(--font-heading); font-size: var(--font-display); line-height: 1.02; font-weight: 900; letter-spacing: -0.03em; margin: 0; }
.b-hero__subtitle { font-size: var(--font-lg); color: var(--color-muted); margin: 0; max-width: 52ch; line-height: 1.5; }
.b-hero__image { width: 100%; height: 420px; object-fit: cover; border-radius: var(--radius-lg); box-shadow: var(--shadow-lg); }
@media (max-width: 800px) { .b-hero--split .b-hero__inner { grid-template-columns: 1fr; } .b-hero__title { font-size: var(--font-xxl); } .b-hero__image { height: 260px; } }
`,
};

const features: BlockTemplate = {
  component: "Features", file: "Features.tsx",
  source: `import { cx, type BlockRest } from "./_block";

export interface FeaturesProps {
  title?: string;
  items?: { icon?: string; title?: string; text?: string }[];
  columns?: number;
}

export function Features({ title, items = [], columns = 3, className, ...rest }: FeaturesProps & BlockRest) {
  return (
    <section className={cx("b-features", className)} {...rest}>
      <div className="b-wrap">
        {title && <h2 className="b-title">{title}</h2>}
        <div className={\`b-features__grid cols-\${columns}\`}>
          {items.map((f, i) => (
            <div key={i} className="b-features__item">
              {f.icon && <div className="b-features__icon">{f.icon}</div>}
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
`,
  css: `.b-features { padding: 64px 24px; }
.b-features__grid { display: grid; gap: 24px; }
.b-features__item { background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-lg); padding: 24px; }
.b-features__item h3 { margin: 12px 0 6px; font-size: var(--font-lg); font-weight: 800; }
.b-features__item p { margin: 0; color: var(--color-muted); line-height: 1.55; }
.b-features__icon { width: 44px; height: 44px; border-radius: var(--radius-md); background: var(--color-secondary); display: flex; align-items: center; justify-content: center; font-size: 22px; }
`,
};

const buyBox: BlockTemplate = {
  component: "BuyBox", file: "BuyBox.tsx",
  source: `import { useState } from "react";
import { cx, type BlockRest } from "./_block";
import { addLine, findVariant, money, productOf } from "../runtime/commerce";
import { useStore, type AppState } from "../runtime/store";
import { CATALOG } from "../store";

export interface BuyBoxProps {
  /** Store product id or slug (item.id on a product page). */
  product?: unknown;
  showQty?: boolean;
  label?: string;
  onAdded?: () => void;
}

export function BuyBox({ product, showQty = true, label = "Add to cart", onAdded, className, ...rest }: BuyBoxProps & BlockRest) {
  const { getState, update } = useStore();
  const p = productOf(CATALOG, product);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [qty, setQty] = useState(1);
  if (!p) return <section className={cx("b-buy", className)} {...rest}><div className="b-wrap"><p className="b-buy__missing">This product isn't for sale.</p></div></section>;
  const chosen = Object.fromEntries(p.options.map((o) => [o.name, pick[o.name] ?? o.values[0] ?? ""]));
  const v = p.variants.length ? findVariant(p, chosen) : undefined;
  const price = v?.price ?? p.price;
  const stock = v ? v.stock : p.stock;
  const out = stock !== undefined && stock !== null && stock <= 0;
  const add = () => {
    const s = getState();
    const r = addLine(CATALOG, s.cart, s.order, p.id, v?.id, qty);
    update((x) => ({ ...x, cart: r.cart as unknown as AppState["cart"], order: r.order as unknown as AppState["order"] }));
    onAdded?.();
  };
  return (
    <section className={cx("b-buy", className)} {...rest}>
      <div className="b-wrap b-buy__wrap">
        <div className="b-buy__price"><strong>{money(price, CATALOG.currency)}</strong>{p.compareAt ? <s>{money(p.compareAt, CATALOG.currency)}</s> : null}{p.kind === "subscription" ? <span className="b-buy__per">/{p.interval ?? "month"}</span> : null}</div>
        {p.options.map((o) => (
          <div key={o.name} className="b-buy__opt" role="radiogroup" aria-label={o.name}>
            <span className="b-buy__label">{o.name}</span>
            <div className="b-buy__chips">
              {o.values.map((val) => (
                <button key={val} type="button" role="radio" aria-checked={chosen[o.name] === val} className={cx("b-buy__chip", chosen[o.name] === val && "is-on")} onClick={() => setPick((x) => ({ ...x, [o.name]: val }))}>{val}</button>
              ))}
            </div>
          </div>
        ))}
        <p className={cx("b-buy__stock", out && "is-out")}>{out ? "Sold out" : stock !== undefined && stock !== null && stock <= 5 ? \`Only \${stock} left\` : p.kind === "digital" ? "Instant download" : "In stock"}</p>
        <div className="b-buy__row">
          {showQty && p.kind !== "subscription" && (
            <div className="b-buy__qty">
              <button type="button" aria-label="One less" onClick={() => setQty((n) => Math.max(1, n - 1))}>−</button>
              <span aria-live="polite">{qty}</span>
              <button type="button" aria-label="One more" onClick={() => setQty((n) => Math.min(99, n + 1))}>+</button>
            </div>
          )}
          <button type="button" className="btn btn--primary" disabled={out} onClick={add}>{p.kind === "subscription" ? "Subscribe" : label}</button>
        </div>
      </div>
    </section>
  );
}
`,
  css: `.b-buy { padding: 32px 24px; }
.b-buy__wrap { display: flex; flex-direction: column; gap: 16px; max-width: 520px; }
.b-buy__price { display: flex; align-items: baseline; gap: 10px; font-size: 28px; }
.b-buy__price s { font-size: 18px; color: var(--color-muted, #8a8a8a); }
.b-buy__per { font-size: 16px; color: var(--color-muted, #8a8a8a); }
.b-buy__opt { display: flex; flex-direction: column; gap: 8px; }
.b-buy__label { font-weight: 700; font-size: 14px; }
.b-buy__chips { display: flex; flex-wrap: wrap; gap: 8px; }
.b-buy__chip { min-width: 44px; padding: 8px 14px; border-radius: 10px; border: 1.5px solid color-mix(in srgb, currentColor 22%, transparent); background: transparent; font: inherit; font-weight: 600; cursor: pointer; color: inherit; }
.b-buy__chip.is-on { border-color: var(--color-primary, #E4714A); background: color-mix(in srgb, var(--color-primary, #E4714A) 12%, transparent); }
.b-buy__stock { margin: 0; font-size: 14px; font-weight: 600; color: #2f8f5b; }
.b-buy__stock.is-out { color: #c2412d; }
.b-buy__row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.b-buy__qty { display: inline-flex; align-items: center; border-radius: 12px; border: 1.5px solid color-mix(in srgb, currentColor 18%, transparent); }
.b-buy__qty button { width: 40px; height: 40px; border: 0; background: none; font: inherit; font-size: 18px; cursor: pointer; color: inherit; }
.b-buy__qty span { min-width: 28px; text-align: center; font-weight: 700; }
.b-buy__missing { color: var(--color-muted, #8a8a8a); }
`,
};

const productGrid: BlockTemplate = {
  component: "ProductGrid", file: "ProductGrid.tsx",
  source: `import { cx, type BlockRest } from "./_block";

export type Product = Record<string, unknown>;

export interface ProductGridProps {
  title?: string;
  items: Product[];
  currency?: string;
  onAdd?: (item: Product) => void;
}

const str = (v: unknown) => (v == null ? "" : String(v));

export function ProductGrid({ title, items, currency = "$", onAdd, className, ...rest }: ProductGridProps & BlockRest) {
  return (
    <section className={cx("b-products", className)} {...rest}>
      <div className="b-wrap">
        {title && <h2 className="b-title">{title}</h2>}
        <div className="b-products__grid cols-3">
          {items.map((p, i) => (
            <article key={str(p.id) || i} className="b-products__card">
              {p.image ? <img className="b-products__img" src={str(p.image)} alt={str(p.name)} /> : null}
              <div className="b-products__body">
                <h3>{str(p.name ?? p.title)}</h3>
                {p.description ? <p>{str(p.description)}</p> : null}
                <div className="b-products__row">
                  <strong>{currency}{Number(p.price ?? 0).toFixed(2)}</strong>
                  {onAdd && (
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => onAdd(p)}>Add to cart</button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
`,
  css: `.b-products { padding: 64px 24px; }
.b-products__grid { display: grid; gap: 24px; }
.b-products__card { background: var(--color-surface); border-radius: var(--radius-lg); overflow: hidden; box-shadow: var(--shadow-sm); border: 1px solid var(--color-border); display: flex; flex-direction: column; }
.b-products__img { width: 100%; height: 200px; object-fit: cover; display: block; }
.b-products__body { padding: 18px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
.b-products__body h3 { margin: 0; font-size: var(--font-lg); font-weight: 800; }
.b-products__body p { margin: 0; color: var(--color-muted); line-height: 1.5; flex: 1; }
.b-products__row { display: flex; align-items: center; justify-content: space-between; margin-top: 8px; }
.b-products__row strong { font-size: var(--font-lg); }
`,
};

const cart: BlockTemplate = {
  component: "Cart", file: "Cart.tsx",
  source: `import { cx, type BlockRest } from "./_block";

export type CartItem = Record<string, unknown>;

export interface CartProps {
  title?: string;
  items: CartItem[];
  currency?: string;
  emptyText?: string;
  onCheckout?: (items: CartItem[]) => void;
  onClear?: () => void;
}

export function Cart({ title, items, currency = "$", emptyText = "Your cart is empty.", onCheckout, onClear, className, ...rest }: CartProps & BlockRest) {
  const lines = new Map<string, { item: CartItem; qty: number }>();
  for (const it of items) {
    const key = String(it.id ?? it.name);
    const line = lines.get(key);
    if (line) line.qty += 1;
    else lines.set(key, { item: it, qty: 1 });
  }
  const total = items.reduce((sum, it) => sum + Number(it.price ?? 0), 0);
  return (
    <section className={cx("b-cart", className)} {...rest}>
      <div className="b-wrap b-cart__wrap">
        {title && <h2 className="b-title">{title}</h2>}
        {items.length === 0 ? (
          <p className="b-cart__empty">{emptyText}</p>
        ) : (
          <>
            <ul className="b-cart__lines">
              {[...lines.entries()].map(([key, { item, qty }]) => (
                <li key={key} className="b-cart__line">
                  <span>{String(item.name ?? "Item")} <em>x{qty}</em></span>
                  <strong>{currency}{(Number(item.price ?? 0) * qty).toFixed(2)}</strong>
                </li>
              ))}
            </ul>
            <div className="b-cart__total"><span>Total</span><strong data-testid="cart-total">{currency}{total.toFixed(2)}</strong></div>
            <div className="b-cart__actions">
              {onClear && <button type="button" className="btn btn--outline" onClick={() => onClear()}>Clear</button>}
              {onCheckout && <button type="button" className="btn btn--primary" onClick={() => onCheckout(items)}>Checkout</button>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
`,
  css: `.b-cart { padding: 64px 24px; }
.b-cart__wrap { max-width: 640px; }
.b-cart__empty { color: var(--color-muted); font-size: var(--font-lg); }
.b-cart__lines { list-style: none; padding: 0; margin: 0; background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-lg); }
.b-cart__line { display: flex; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--color-border); font-weight: 600; }
.b-cart__line:last-child { border-bottom: 0; }
.b-cart__line em { color: var(--color-muted); font-style: normal; margin-left: 6px; }
.b-cart__total { display: flex; justify-content: space-between; padding: 20px; font-size: var(--font-lg); font-weight: 800; }
.b-cart__actions { display: flex; gap: 12px; justify-content: flex-end; }
`,
};

const pricing: BlockTemplate = {
  component: "Pricing", file: "Pricing.tsx",
  source: `import { cx, type BlockRest } from "./_block";

export interface Plan { name?: string; price?: string; period?: string; features?: string; highlighted?: boolean }

export interface PricingProps {
  title?: string;
  plans?: Plan[];
  onSelect?: (plan: Plan) => void;
}

export function Pricing({ title, plans = [], onSelect, className, ...rest }: PricingProps & BlockRest) {
  return (
    <section className={cx("b-pricing", className)} {...rest}>
      <div className="b-wrap">
        {title && <h2 className="b-title">{title}</h2>}
        <div className={\`b-pricing__grid cols-\${Math.min(Math.max(plans.length, 1), 4)}\`}>
          {plans.map((p, i) => (
            <div key={i} className={\`b-pricing__plan\${p.highlighted ? " is-highlighted" : ""}\`}>
              <h3>{p.name}</h3>
              <div className="b-pricing__price">{p.price}<span>{p.period}</span></div>
              <ul>
                {(p.features ?? "").split("\\n").filter(Boolean).map((f) => <li key={f}>{f}</li>)}
              </ul>
              <button type="button" className={\`btn \${p.highlighted ? "btn--primary" : "btn--outline"}\`} onClick={() => onSelect?.(p)}>Choose {p.name}</button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
`,
  css: `.b-pricing { padding: 64px 24px; }
.b-pricing__grid { display: grid; gap: 24px; align-items: stretch; }
.b-pricing__plan { background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-lg); padding: 28px; display: flex; flex-direction: column; gap: 14px; }
.b-pricing__plan.is-highlighted { border: 2px solid var(--color-primary); box-shadow: var(--shadow-md); }
.b-pricing__plan h3 { margin: 0; font-weight: 800; }
.b-pricing__price { font-size: var(--font-xxl); font-weight: 900; }
.b-pricing__price span { font-size: var(--font-md); color: var(--color-muted); font-weight: 600; margin-left: 4px; }
.b-pricing__plan ul { margin: 0; padding-left: 18px; color: var(--color-muted); line-height: 1.8; flex: 1; }
`,
};

const testimonials: BlockTemplate = {
  component: "Testimonials", file: "Testimonials.tsx",
  source: `import { cx, type BlockRest } from "./_block";

export interface TestimonialsProps {
  title?: string;
  items?: { quote?: string; name?: string; role?: string }[];
}

export function Testimonials({ title, items = [], className, ...rest }: TestimonialsProps & BlockRest) {
  return (
    <section className={cx("b-testimonials", className)} {...rest}>
      <div className="b-wrap">
        {title && <h2 className="b-title">{title}</h2>}
        <div className="b-testimonials__grid cols-3">
          {items.map((t, i) => (
            <figure key={i} className="b-testimonials__item">
              <blockquote>"{t.quote}"</blockquote>
              <figcaption><strong>{t.name}</strong>{t.role && <span>{t.role}</span>}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
`,
  css: `.b-testimonials { padding: 64px 24px; background: var(--color-surface); }
.b-testimonials__grid { display: grid; gap: 24px; }
.b-testimonials__item { margin: 0; padding: 24px; border-radius: var(--radius-lg); background: var(--color-background); display: flex; flex-direction: column; gap: 16px; }
.b-testimonials__item blockquote { margin: 0; font-size: var(--font-lg); line-height: 1.5; font-weight: 600; }
.b-testimonials__item figcaption { display: flex; flex-direction: column; gap: 2px; }
.b-testimonials__item figcaption span { color: var(--color-muted); font-size: var(--font-sm); }
`,
};

const faq: BlockTemplate = {
  component: "Faq", file: "Faq.tsx",
  source: `import { useState } from "react";
import { cx, type BlockRest } from "./_block";

export interface FaqProps {
  title?: string;
  items?: { q?: string; a?: string }[];
}

export function Faq({ title, items = [], className, ...rest }: FaqProps & BlockRest) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className={cx("b-faq", className)} {...rest}>
      <div className="b-wrap b-faq__wrap">
        {title && <h2 className="b-title">{title}</h2>}
        {items.map((it, i) => (
          <div key={i} className={\`b-faq__item\${open === i ? " is-open" : ""}\`}>
            <button type="button" className="b-faq__q" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
              <span>{it.q}</span><span aria-hidden>{open === i ? "-" : "+"}</span>
            </button>
            {open === i && <p className="b-faq__a">{it.a}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
`,
  css: `.b-faq { padding: 64px 24px; }
.b-faq__wrap { max-width: 760px; }
.b-faq__item { border-bottom: 1px solid var(--color-border); }
.b-faq__q { width: 100%; display: flex; justify-content: space-between; gap: 16px; background: none; border: 0; padding: 18px 0; font: inherit; font-weight: 700; font-size: var(--font-lg); color: var(--color-text); cursor: pointer; text-align: left; }
.b-faq__a { margin: 0 0 18px; color: var(--color-muted); line-height: 1.6; }
`,
};

const cta: BlockTemplate = {
  component: "Cta", file: "Cta.tsx",
  source: `import { cx, type BlockRest } from "./_block";

export interface CtaProps {
  title: string;
  text?: string;
  buttonLabel?: string;
  onClick?: () => void;
}

export function Cta({ title, text, buttonLabel, onClick, className, ...rest }: CtaProps & BlockRest) {
  return (
    <section className={cx("b-cta", className)} {...rest}>
      <div className="b-wrap b-cta__inner">
        <div>
          <h2>{title}</h2>
          {text && <p>{text}</p>}
        </div>
        {buttonLabel && <button type="button" className="btn btn--light btn--lg" onClick={() => onClick?.()}>{buttonLabel}</button>}
      </div>
    </section>
  );
}
`,
  css: `.b-cta { padding: 24px; }
.b-cta__inner { background: var(--color-primary); color: var(--color-onPrimary); border-radius: var(--radius-lg); padding: 48px; display: flex; align-items: center; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
.b-cta__inner h2 { margin: 0 0 8px; font-size: var(--font-xl); font-weight: 900; }
.b-cta__inner p { margin: 0; opacity: 0.85; }
`,
};

const contactForm: BlockTemplate = {
  component: "ContactForm", file: "ContactForm.tsx",
  source: `import { useState, type FormEvent } from "react";
import { cx, type BlockRest } from "./_block";

export interface ContactFormProps {
  title?: string;
  submitLabel?: string;
  successText?: string;
  onSubmit?: (values: Record<string, string>) => void;
}

export function ContactForm({ title, submitLabel = "Send", successText = "Thanks!", onSubmit, className, ...rest }: ContactFormProps & BlockRest) {
  const [sent, setSent] = useState(false);
  const handle = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>;
    onSubmit?.(values);
    setSent(true);
  };
  return (
    <section className={cx("b-contact", className)} {...rest}>
      <div className="b-wrap b-contact__wrap">
        {title && <h2 className="b-title">{title}</h2>}
        {sent ? (
          <p className="b-contact__ok">{successText}</p>
        ) : (
          <form className="b-contact__form" onSubmit={handle}>
            <label className="field"><span>Name</span><input name="name" required /></label>
            <label className="field"><span>Email</span><input name="email" type="email" required /></label>
            <label className="field"><span>Message</span><textarea name="message" rows={5} required /></label>
            <button type="submit" className="btn btn--primary">{submitLabel}</button>
          </form>
        )}
      </div>
    </section>
  );
}
`,
  css: `.b-contact { padding: 64px 24px; }
.b-contact__wrap { max-width: 560px; }
.b-contact__form { display: flex; flex-direction: column; gap: 16px; }
.b-contact__ok { font-size: var(--font-lg); font-weight: 700; color: var(--color-primary); }
`,
};

const footer: BlockTemplate = {
  component: "Footer", file: "Footer.tsx",
  source: `import { Link } from "../runtime/router";
import { cx, type BlockRest } from "./_block";

export interface FooterProps {
  brand?: string;
  text?: string;
  links?: { label: string; to: string }[];
}

export function Footer({ brand, text, links = [], className, ...rest }: FooterProps & BlockRest) {
  return (
    <footer className={cx("b-footer", className)} {...rest}>
      <div className="b-wrap b-footer__inner">
        <div>
          <strong className="b-footer__brand">{brand}</strong>
          {text && <p>{text}</p>}
        </div>
        <nav className="b-footer__links">
          {links.map((l) => <Link key={l.to + l.label} to={l.to}>{l.label}</Link>)}
        </nav>
      </div>
      <div className="b-footer__copy">© {new Date().getFullYear()} {brand}</div>
    </footer>
  );
}
`,
  css: `.b-footer { background: var(--color-text); color: var(--color-background); padding: 48px 24px 24px; margin-top: 48px; }
.b-footer__inner { display: flex; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
.b-footer__brand { font-size: var(--font-lg); font-weight: 900; }
.b-footer__inner p { opacity: 0.7; margin: 8px 0 0; }
.b-footer__links { display: flex; gap: 20px; flex-wrap: wrap; }
.b-footer__links a { color: inherit; opacity: 0.8; text-decoration: none; font-weight: 600; }
.b-footer__copy { max-width: 1120px; margin: 32px auto 0; opacity: 0.5; font-size: var(--font-sm); }
`,
};

export const BLOCK_TEMPLATES: Record<string, BlockTemplate> = {
  "block.navbar": navbar,
  "block.hero": hero,
  "block.features": features,
  "block.productGrid": productGrid,
  "block.buyBox": buyBox,
  "block.cart": cart,
  "block.pricing": pricing,
  "block.testimonials": testimonials,
  "block.faq": faq,
  "block.cta": cta,
  "block.contactForm": contactForm,
  "block.footer": footer,
};

export const BASE_CSS_CORE = `*, *::before, *::after { box-sizing: border-box; }
html, body, #root { margin: 0; min-height: 100%; }
body { font-family: var(--font-body); background: var(--color-background); color: var(--color-text); font-size: var(--font-md); -webkit-font-smoothing: antialiased; }
h1, h2, h3, h4 { font-family: var(--font-heading); letter-spacing: -0.02em; }
img { max-width: 100%; }
.b-wrap { max-width: 1120px; margin: 0 auto; width: 100%; }
.b-title { font-size: var(--font-xl); font-weight: 900; margin: 0 0 28px; }
.cols-1 { grid-template-columns: 1fr; }
.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.cols-5 { grid-template-columns: repeat(5, minmax(0, 1fr)); }
.cols-6 { grid-template-columns: repeat(6, minmax(0, 1fr)); }
@media (max-width: 900px) { .cols-3, .cols-4, .cols-5, .cols-6 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 600px) { .cols-2, .cols-3, .cols-4, .cols-5, .cols-6 { grid-template-columns: 1fr; } }

/* Layouts */
.l-section { width: auto; align-self: stretch; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; }
.l-container { width: 100%; margin: 0 auto; display: flex; flex-direction: column; }
.l-stack { display: flex; flex-direction: column; }
.l-grid { display: grid; }
.l-card { display: flex; flex-direction: column; }
.l-collection { display: grid; }
.l-section, .l-container, .l-stack, .l-card, .l-grid, .l-collection { position: relative; }
.l-collection__empty { color: var(--color-muted); grid-column: 1 / -1; padding: 24px 0; text-align: center; }
.l-repeat__empty { color: var(--color-muted); margin: 0; padding: 12px 0; }
.code-comp { min-width: 0; }
a.l-card, a.l-stack, a.l-container { color: inherit; text-decoration: none; }
a.l-card { transition: transform .2s cubic-bezier(.2,.8,.2,1), box-shadow .2s; }
a.l-card:hover { box-shadow: var(--shadow-md); }

/* Elements */
.el-text { margin: 0; line-height: 1.6; }
.el-text--xs { font-size: var(--font-xs); } .el-text--sm { font-size: var(--font-sm); } .el-text--md { font-size: var(--font-md); }
.el-text--lg { font-size: var(--font-lg); } .el-text--xl { font-size: var(--font-xl); }
.tone-muted { color: var(--color-muted); } .tone-primary { color: var(--color-primary); } .tone-accent { color: var(--color-accent); }
.el-heading { margin: 0; font-weight: 900; line-height: 1.1; }
.el-h1 { font-size: var(--font-xxl); } .el-h2 { font-size: var(--font-xl); } .el-h3 { font-size: var(--font-lg); } .el-h4 { font-size: var(--font-md); }
.el-image { width: 100%; display: block; border-radius: var(--radius-md); }
.el-link { color: var(--color-primary); font-weight: 700; }
.el-divider { border: 0; border-top: 1px solid var(--color-border); width: 100%; margin: 0; }
.el-badge { display: inline-block; padding: 4px 10px; border-radius: var(--radius-full); background: var(--color-secondary); font-size: var(--font-xs); font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; align-self: flex-start; }
.el-video { width: 100%; border-radius: var(--radius-md); }
.field { display: flex; flex-direction: column; gap: 6px; font-weight: 700; font-size: var(--font-sm); }
.field input, .field textarea { font: inherit; font-weight: 500; font-size: var(--font-md); padding: 12px 14px; border-radius: var(--radius-md); border: 1px solid var(--color-border); background: var(--color-surface); color: var(--color-text); }
.field input:focus, .field textarea:focus { outline: 2px solid var(--color-primary); outline-offset: 1px; }

/* Buttons */
.btn { font: inherit; font-weight: 800; border-radius: var(--radius-full); border: 2px solid transparent; cursor: pointer; padding: 10px 20px; transition: transform .08s ease, opacity .15s ease; }
.btn:active { transform: translateY(1px); }
.btn:hover { opacity: 0.92; }
.btn--sm { padding: 6px 14px; font-size: var(--font-sm); } .btn--lg { padding: 14px 28px; font-size: var(--font-lg); }
.btn--primary { background: var(--color-primary); color: var(--color-onPrimary); }
.btn--secondary { background: var(--color-secondary); color: var(--color-text); }
.btn--outline { background: transparent; border-color: var(--color-text); color: var(--color-text); }
.btn--ghost { background: transparent; color: var(--color-primary); }
.btn--light { background: var(--color-onPrimary); color: var(--color-primary); }

/* Toasts */
.toasts { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column; gap: 8px; z-index: 50; }
.toast { background: var(--color-text); color: var(--color-background); padding: 12px 20px; border-radius: var(--radius-full); font-weight: 700; box-shadow: var(--shadow-lg); }
.not-found { padding: 96px 24px; text-align: center; }
`;

export const BASE_CSS = BASE_CSS_CORE + V06_CSS + V07_CSS + V08_CSS + V09A_CSS;

