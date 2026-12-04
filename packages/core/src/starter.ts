/**
 * Wren's own starter photos (made for Wren, free to use anywhere), served by Wren Connect so templates, sections and
 * new image layers never depend on a third-party placeholder service (some networks block those, and then every
 * photo comes up empty). Twelve photos: eight scenes, four people.
 */
export const STARTER_BASE = "https://wren.osian.tech/starter";
export const STARTER_SCENES = ["studio", "ceramics", "lobby", "wing", "sketch", "workshop", "laptop", "coast"] as const;
export const STARTER_PEOPLE = ["person-1", "person-2", "person-3", "person-4"] as const;
/** Seeds that already have a fitting photo (Meridian + the section library). */
const PICK: Record<string, string> = {
  "mer-w1": "studio", "mer-w2": "ceramics", "mer-w3": "laptop", "mer-w4": "wing", "mer-w5": "lobby", "mer-w6": "coast",
  "mer-d1": "sketch", "mer-d2": "workshop", "mer-d3": "laptop", "mer-d4": "studio", "mer-about": "lobby",
  "mer-p1": "person-1", "mer-p2": "person-2", "mer-p3": "person-3", "mer-p4": "person-4",
  "mer-q1": "person-3", "mer-q2": "person-2", "mer-q3": "person-1", "mer-q4": "person-4",
  tm1: "person-1", tm2: "person-2", tm3: "person-3", tm4: "person-4", p1: "person-1", p2: "person-2", p3: "person-3", quoteguy: "person-2", avatar1: "person-1",
  heroapp: "laptop", herodash: "laptop", herosplit: "studio", heroglass: "lobby", featleft: "sketch", featright: "workshop",
  bento1: "ceramics", bento2: "coast", appdl: "laptop", "signin-studio": "studio",
};
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
const PERSON = /avatar|person|people|team|face|user|author|quote|member|profile/i;
/** A starter photo for a seed: the same seed always gets the same photo; people seeds (or small squares) get a portrait. */
export function starterPhoto(seed = "wren", w = 1200, h = 900): string {
  const name = PICK[seed] ?? (PERSON.test(seed) || (w === h && w <= 320) ? STARTER_PEOPLE[hash(seed) % STARTER_PEOPLE.length] : STARTER_SCENES[hash(seed) % STARTER_SCENES.length]);
  return `${STARTER_BASE}/${name}.webp`;
}
/** A different scene each time (new image layers). */
export const randomStarter = () => `${STARTER_BASE}/${STARTER_SCENES[Math.floor(Math.random() * STARTER_SCENES.length)]}.webp`;
