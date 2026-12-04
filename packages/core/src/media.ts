/** Helpers shared by the canvas and every compiler, so embeds behave the same everywhere. */

export function embedUrl(raw: string): string {
  const url = String(raw ?? "").trim();
  if (!url) return "";
  let m: RegExpExecArray | null;
  if ((m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/.exec(url))) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
  if ((m = /vimeo\.com\/(?:video\/)?(\d+)/.exec(url))) return `https://player.vimeo.com/video/${m[1]}`;
  if ((m = /open\.spotify\.com\/(?:embed\/)?(track|album|playlist|episode|show|artist)\/([\w]+)/.exec(url))) return `https://open.spotify.com/embed/${m[1]}/${m[2]}`;
  if ((m = /loom\.com\/(?:share|embed)\/([\w]+)/.exec(url))) return `https://www.loom.com/embed/${m[1]}`;
  if ((m = /codepen\.io\/([\w-]+)\/(?:pen|embed)\/([\w]+)/.exec(url))) return `https://codepen.io/${m[1]}/embed/${m[2]}?default-tab=result`;
  if (/figma\.com\/(file|design|proto|board)\//.test(url)) return `https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(url)}`;
  if (/google\.[^/]+\/maps\/embed/.test(url)) return url;
  if (/^https?:\/\//.test(url)) return url;
  return "";
}

export function embedKind(raw: string): string {
  const u = String(raw ?? "");
  if (/youtu/.test(u)) return "YouTube";
  if (/vimeo/.test(u)) return "Vimeo";
  if (/spotify/.test(u)) return "Spotify";
  if (/loom/.test(u)) return "Loom";
  if (/codepen/.test(u)) return "CodePen";
  if (/figma/.test(u)) return "Figma";
  return "Web page";
}

export const mapUrl = (address: string, zoom = 14) => `https://maps.google.com/maps?q=${encodeURIComponent(address || "")}&z=${Math.min(20, Math.max(1, Math.round(zoom)))}&output=embed`;

export const lines = (text: unknown) => String(text ?? "").split("\n").map((x) => x.trim()).filter(Boolean);

export const tableRows = (text: unknown) => lines(text).map((l) => l.split("|").map((c) => c.trim()));

export const initials = (name: unknown) => String(name ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export const ASPECT_CLASS: Record<string, string> = { "16:9": "r169", "4:3": "r43", "1:1": "r11", "9:16": "r916", "21:9": "r219", player: "player" };

export const SOCIAL_LABEL: Record<string, string> = { github: "GitHub", twitter: "X / Twitter", instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", youtube: "YouTube", dribbble: "Dribbble", figma: "Figma", twitch: "Twitch", slack: "Slack", gitlab: "GitLab", codepen: "CodePen", mail: "Email", globe: "Website", phone: "Phone", rss: "RSS" };
