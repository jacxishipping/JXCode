import {
  AlignLeft, Heading, Image, MousePointerClick, Link2, TextCursorInput, AlignJustify, Minus, MoveVertical, Tag, Video,
  Rows3, Square, Columns3, LayoutGrid, CreditCard, PanelTop, Sparkles, Grid2x2, ShoppingBag, ShoppingCart, BadgeDollarSign,
  Quote, HelpCircle, Megaphone, Mail, PanelBottom, Box, LayoutList, Component, type LucideIcon,
  Shapes, List, Share2, FileText, CircleUser, Star, LogIn, UserRound, KeyRound, CircleUserRound, Gauge, Table, Code, SquarePlay, Map, AudioLines, Hash, Type, Timer, MoveHorizontal, ChevronsUpDown, PanelsTopLeft, GalleryHorizontal, CodeXml, PenTool, Repeat2, Braces,
} from "lucide-react";

export const BLOCK_ICONS: Record<string, LucideIcon> = {
  "element.text": AlignLeft, "element.heading": Heading, "element.image": Image, "element.button": MousePointerClick, "element.link": Link2,
  "element.input": TextCursorInput, "element.textarea": AlignJustify, "element.divider": Minus, "element.spacer": MoveVertical, "element.badge": Tag, "element.video": Video,
  "layout.collectionList": LayoutList, "component.instance": Component,
  "layout.section": Rows3, "layout.container": Square, "layout.stack": Columns3, "layout.grid": LayoutGrid, "layout.card": CreditCard,
  "block.navbar": PanelTop, "block.hero": Sparkles, "block.features": Grid2x2, "block.productGrid": ShoppingBag, "block.cart": ShoppingCart,
  "element.icon": Shapes, "element.list": List, "element.socialLinks": Share2, "element.richText": FileText, "element.quote": Quote, "element.avatar": CircleUser, "element.rating": Star,
  "element.progress": Gauge, "element.table": Table, "element.code": Code, "element.embed": SquarePlay, "element.map": Map, "element.audio": AudioLines,
  "element.counter": Hash, "element.typewriter": Type, "element.countdown": Timer,
  "layout.ticker": MoveHorizontal, "layout.accordion": ChevronsUpDown, "layout.tabs": PanelsTopLeft, "layout.carousel": GalleryHorizontal,
  "block.signIn": LogIn, "block.account": UserRound, "block.resetPassword": KeyRound, "element.userMenu": CircleUserRound,
  "html.element": CodeXml, "html.svg": PenTool, "layout.repeat": Repeat2, "code.component": Braces,
  "block.pricing": BadgeDollarSign, "block.testimonials": Quote, "block.faq": HelpCircle, "block.cta": Megaphone, "block.contactForm": Mail, "block.footer": PanelBottom,
};

export const BLOCK_TINT: Record<string, string> = { element: "#0A84FF", layout: "#AF52DE", block: "#FF9F0A", component: "#5E5CE6", html: "#30B0C7", code: "#64D2FF" };

export function BlockIcon({ type, size = 18 }: { type: string; size?: number }) {
  const I = BLOCK_ICONS[type] ?? Box;
  const cat = type.split(".")[0]!;
  // Category carries meaning (where a layer came from), so it stays readable: a soft tinted chip with a
  // tinted-ink glyph, muted enough to sit quietly in a dense list. Colors live in polish.css (data-cat rules).
  return (
    <span className="block-icon" data-cat={cat} style={{ width: size + 12, height: size + 12, borderRadius: Math.round((size + 12) * 0.28) }}>
      <I size={size} strokeWidth={2.2} />
    </span>
  );
}
