import { test } from "node:test";
import assert from "node:assert/strict";
import { linkTargets, repairNodes, snapIcon } from "../packages/ai/src/repair.ts";
import { parseNodes } from "../packages/ai/src/wrenml.ts";
import { askFor } from "../packages/ai/src/prompt.ts";
import { scoreWrenML } from "../packages/ai/src/score.ts";

const JSX = `<footer>
  <Link style={{"color":"var(--x)"}} to="/work">Features</Link>
  <a className="l" href="/pricing">Pricing <span>→</span></a>
  <a href="https://x.com" aria-label="X / Twitter"><svg/></a>
  <NavLink to={"/about"}>About us</NavLink>
</footer>`;

test("link targets: Link / a / NavLink, inner tags and aria-label, outside URLs as href", () => {
  assert.deepEqual(linkTargets(JSX), [
    { label: "features", to: "/work" }, { label: "pricing →", to: "/pricing" }, { label: "x / twitter", href: "https://x.com" }, { label: "about us", to: "/about" },
  ]);
});

test("repair: labels first, then order; the '/' default counts as unstated; icons snap", () => {
  const wrenml = [
    "stack",
    "  link label=Features",
    '  link label="Pricing →" to="/"',
    '  link label="About us"',
    "  icon icon=dashboard",
    "  icon icon=LayoutGrid",
    "  icon icon=heart",
  ].join("\n");
  const r = repairNodes(parseNodes(wrenml), JSX);
  const kids = r.nodes[0]!.children!;
  assert.equal(kids[0]!.props.to, "/work");
  assert.equal(kids[1]!.props.to, "/pricing");
  assert.equal(kids[2]!.props.to, "/about");
  assert.equal(kids[3]!.props.icon, "layout-dashboard");
  assert.equal(kids[4]!.props.icon, "layout-grid");
  assert.equal(kids[5]!.props.icon, "heart", "real names stay");
  assert.equal(r.links, 3);
  assert.equal(r.icons, 2);
  // renamed labels: same count, so order decides
  const r2 = repairNodes(parseNodes("stack\n  link label=One\n  link label=Two"), `<a href="/a">Uno</a><a href="/b">Dos</a>`);
  assert.deepEqual(r2.nodes[0]!.children!.map((c) => c.props.to), ["/a", "/b"]);
  // counts differ and labels don't match: leave them alone rather than guess
  const r3 = repairNodes(parseNodes("stack\n  link label=One"), `<a href="/a">Uno</a><a href="/b">Dos</a>`);
  assert.equal(r3.links, 0);
  assert.equal(snapIcon("zzz-not-an-icon"), null);
});

test("prompt + scorer: training format; links to the original's pages aren't invalid", () => {
  assert.equal(askFor("<p/>"), "```tsx\n<p/>\n```");
  assert.equal(askFor("<p/>", ".a{}"), "```tsx\n<p/>\n```\n```css\n.a{}\n```");
  const gold = 'stack\n  link label=Features to="/work"';
  const s = scoreWrenML(gold, gold);
  assert.equal(s.valid, true);
  assert.equal(s.score, 1);
  const invented = scoreWrenML('stack\n  link label=Features to="/nope"', gold);
  assert.equal(invented.valid, false, "a route the original never had still counts");
});
