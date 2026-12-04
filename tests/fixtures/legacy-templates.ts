import { readFileSync } from "node:fs";
import { addPage, createNode as n, createProject, insertNode, type LanguageId, type Project } from "../../packages/core/src/index.ts";
import { buildBlog } from "../../examples/blog.ts";
import { FONT_STACKS, THEME_PRESETS } from "../../apps/studio/src/themes.ts";

/**
 * The pre-v1.0d gallery templates, kept only as e2e fixtures. The studio now ships Blank + Meridian Studio;
 * these four still back the older browser suites (they assert on bakery / blog / saas / portfolio content).
 * Ported verbatim from apps/studio/src/templates.ts (v1.0d-1).
 */

const bakery = JSON.parse(readFileSync(new URL("../../examples/bakery.project.json", import.meta.url), "utf8")) as Project;
const withTheme = (p: Project, id: string) => ({ ...p, theme: structuredClone(THEME_PRESETS.find((t) => t.id === id) ?? p.theme) });
const fresh = (p: Project, name: string, lang: LanguageId): Project => {
  const base = createProject(name, lang);
  return { ...structuredClone(p), id: base.id, name, targets: base.targets, version: 1 };
};

function saas(name: string, lang: LanguageId): Project {
  let p = withTheme(createProject(name, lang), "theme_lavender");
  p = addPage(p, "Pricing", "/pricing");
  p = addPage(p, "Contact", "/contact");
  p.logic.actions.push({ id: "goPricing", name: "Go to pricing", steps: [{ kind: "navigate", to: "/pricing" }] }, { id: "goContact", name: "Go to contact", steps: [{ kind: "navigate", to: "/contact" }] }, { id: "thanks", name: "Say thanks", steps: [{ kind: "showToast", message: "Thanks! We'll be in touch." }] });
  const links = [{ label: "Pricing", to: "/pricing" }, { label: "Contact", to: "/contact" }];
  const nav = () => n("block.navbar", { props: { brand: name, links } });
  const foot = () => n("block.footer", { props: { brand: name, text: "Ship faster with less busywork.", links } });
  const root = (route: string) => p.pages.find((x) => x.route === route)!.root.id;
  for (const x of [
    nav(),
    n("block.hero", { props: { eyebrow: "Now in beta", title: "Your team's work, finally in one place.", subtitle: "Plan, track and ship without juggling ten tools. Set up in minutes, loved for years.", ctaLabel: "Start free", ctaAction: "goPricing", image: "https://picsum.photos/seed/saasdash/1200/900" } }),
    n("block.features", { props: { title: "Everything you need", columns: 3, items: [
      { icon: "🧭", title: "Plan", text: "Roadmaps and sprints that stay in sync." }, { icon: "⚙️", title: "Automate", text: "Kill repetitive work with one-click rules." }, { icon: "📈", title: "Measure", text: "Live dashboards for every team." },
      { icon: "💬", title: "Collaborate", text: "Comments, docs and chat in context." }, { icon: "🔐", title: "Secure", text: "SSO, audit logs and granular access." }, { icon: "⚡", title: "Fast", text: "Every screen loads in under 100ms." },
    ] } }),
    n("block.testimonials", { props: { title: "Teams switch and don't look back", items: [
      { quote: "We cut our weekly status meeting entirely.", name: "Lena W.", role: "VP Engineering" }, { quote: "Onboarding took one afternoon.", name: "Dev P.", role: "Ops lead" }, { quote: "Finally a tool people actually open.", name: "Sam T.", role: "Founder" },
    ] } }),
    n("block.cta", { props: { title: "Try it free for 14 days", text: "No credit card. Cancel anytime.", buttonLabel: "See plans", onClick: "goPricing" } }),
    foot(),
  ]) p = insertNode(p, root("/"), x);
  for (const x of [nav(), n("block.pricing", { props: { title: "Plans that scale with you", onSelect: "goContact", plans: [
    { name: "Free", price: "$0", period: "/user", features: "Up to 5 users\nUnlimited tasks\nCommunity help" },
    { name: "Business", price: "$12", period: "/user/mo", features: "Unlimited users\nAutomations\nPriority support", highlighted: true },
    { name: "Enterprise", price: "Custom", period: "", features: "SSO + SCIM\nAudit logs\nDedicated manager" },
  ] } }), n("block.faq", { props: { title: "Questions", items: [{ q: "Is there a free plan?", a: "Yes, free forever for small teams." }, { q: "Can I cancel anytime?", a: "Yes. No contracts, no fees." }] } }), foot()]) p = insertNode(p, root("/pricing"), x);
  for (const x of [nav(), n("block.contactForm", { props: { title: "Talk to sales", submitLabel: "Send", successText: "Thanks! We reply within one business day.", onSubmit: "thanks" } }), foot()]) p = insertNode(p, root("/contact"), x);
  return p;
}

function portfolio(name: string, lang: LanguageId): Project {
  let p = withTheme(createProject(name, lang), "theme_mono");
  p.theme.typography = { ...p.theme.typography, fontFamily: "'Helvetica Neue', Helvetica, Arial, 'Segoe UI', sans-serif", headingFamily: "'Helvetica Neue', Helvetica, Arial, 'Segoe UI', sans-serif" };
  p = addPage(p, "Contact", "/contact");
  p.logic.actions.push({ id: "goContact", name: "Go to contact", steps: [{ kind: "navigate", to: "/contact" }] }, { id: "sent", name: "Message sent", steps: [{ kind: "showToast", message: "Message sent. Talk soon!" }] });
  const links = [{ label: "Work", to: "/" }, { label: "Contact", to: "/contact" }];
  const home = p.pages[0]!.root.id;
  p = insertNode(p, home, n("block.navbar", { props: { brand: name, links } }));
  p = insertNode(p, home, n("block.hero", { props: { align: "center", eyebrow: "Designer & developer", title: "I design calm, useful products.", subtitle: "Ten years shaping apps for startups and studios. Currently open to new projects.", ctaLabel: "Work with me", ctaAction: "goContact" } }));
  const sec = n("layout.section", {});
  const wrap = n("layout.container", { style: { maxWidth: 1120, width: "100%", gap: "space.5" } });
  const grid = n("layout.grid", { style: { columns: 3, gap: "space.5" } });
  p = insertNode(p, home, sec); p = insertNode(p, sec.id, wrap);
  p = insertNode(p, wrap.id, n("element.heading", { props: { text: "Selected work", level: "2" } }));
  p = insertNode(p, wrap.id, grid);
  for (const [i, t] of ["Atlas banking app", "Field notes journal", "Orbit design system", "Harbor booking", "Quiet timer", "Lumen dashboard"].entries()) {
    const card = n("layout.card", { style: { padding: "space.0", gap: "space.0", radius: "radius.lg", background: "color.surface", shadow: "shadow.sm", direction: "column" } });
    const body = n("layout.stack", { style: { direction: "column", gap: "space.1", padding: "space.4" } });
    p = insertNode(p, grid.id, card);
    p = insertNode(p, card.id, n("element.image", { props: { src: `https://picsum.photos/seed/work${i}/900/700`, height: 200, alt: t } }));
    p = insertNode(p, card.id, body);
    p = insertNode(p, body.id, n("element.heading", { props: { text: t, level: "4" } }));
    p = insertNode(p, body.id, n("element.text", { props: { text: ["Product design", "iOS app", "Design system", "Web app", "watchOS", "Data viz"][i]!, tone: "muted", size: "sm" } }));
  }
  p = insertNode(p, home, n("block.cta", { props: { title: "Have a project in mind?", text: "I'm booking work for next quarter.", buttonLabel: "Say hello", onClick: "goContact" } }));
  p = insertNode(p, home, n("block.footer", { props: { brand: name, text: "Based in Ahmedabad, working worldwide.", links } }));
  const c = p.pages[1]!.root.id;
  p = insertNode(p, c, n("block.navbar", { props: { brand: name, links } }));
  p = insertNode(p, c, n("block.contactForm", { props: { title: "Let's talk", submitLabel: "Send", successText: "Thanks! I'll reply within a day.", onSubmit: "sent" } }));
  p = insertNode(p, c, n("block.footer", { props: { brand: name, links } }));
  return p;
}

export const LEGACY_FIXTURES: Record<string, { name: string; build: (name: string, lang: LanguageId) => Project }> = {
  bakery: { name: "Bakery shop", build: (name, lang) => fresh(bakery, name, lang) },
  saas: { name: "SaaS launch", build: saas },
  portfolio: { name: "Portfolio", build: portfolio },
  blog: { name: "Blog + CMS", build: (name, lang) => { const p = withTheme(buildBlog(name, lang), "theme_forest"); p.theme.typography.headingFamily = FONT_STACKS.find((f) => f.id === "serif")!.stack; return p; } },
};

export const buildFixture = (id: string): Project => {
  const f = LEGACY_FIXTURES[id];
  if (!f) throw new Error(`No e2e fixture "${id}"`);
  return f.build(f.name, "typescript");
};
