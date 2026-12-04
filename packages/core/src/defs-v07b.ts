import type { BlockDefinition, PropSpec, Support } from "./registry.ts";
import type { Platform } from "./types.ts";

/** v0.7b: sign-in, account + password reset blocks, the user menu, and form emails. */

const ALL: Record<Platform, Support> = { web: "native", "react-native": "native", swift: "native", kotlin: "native" };
const s = (label: string, d = "", extra: Partial<PropSpec> = {}): PropSpec => ({ type: "string", label, default: d, ...extra });
const bool = (label: string, d = false, extra: Partial<PropSpec> = {}): PropSpec => ({ type: "boolean", label, default: d, ...extra });

export const V07B_DEFS: BlockDefinition[] = [
  { type: "block.signIn", category: "block", label: "Sign in", group: "Users", description: "Continue with Google, Apple, GitHub… plus the email fallbacks you picked in Users.", acceptsChildren: false, platforms: ALL,
    props: {
      title: s("Title", "Welcome back"),
      subtitle: s("Subtitle", "Sign in to continue"),
      signUpTitle: s("Sign-up title", "Create your account"),
      start: { type: "enum", label: "Opens on", options: ["signIn", "signUp"], optionLabels: { signIn: "Sign in", signUp: "Sign up" }, default: "signIn" },
      showSignUp: bool("Offer sign up", true),
      terms: { type: "text", label: "Small print", default: "By continuing you agree to our Terms and Privacy Policy." },
      layout: { type: "enum", label: "Look", options: ["card", "plain"], optionLabels: { card: "Card", plain: "Plain" }, default: "card" },
    } },
  { type: "block.account", category: "block", label: "Account", group: "Users", description: "Profile, change name or password, sign out.", acceptsChildren: false, platforms: ALL,
    props: {
      title: s("Title", "Your account"),
      showRole: bool("Show role", true),
      allowName: bool("Edit name", true),
      allowPassword: bool("Change password", true),
      allowDelete: bool("Delete account button", false),
    } },
  { type: "block.resetPassword", category: "block", label: "Reset password", group: "Users", description: "Email a reset link, then set a new password.", acceptsChildren: false, platforms: ALL,
    props: { title: s("Title", "Reset your password"), text: s("Text", "Enter your email and we'll send you a link to set a new one.") } },
  { type: "element.userMenu", category: "element", label: "User menu", group: "Users", description: "Sign-in button, or the member's avatar with Account + Sign out.", acceptsChildren: false, platforms: ALL,
    props: { signInLabel: s("Signed-out button", "Sign in"), showName: bool("Show name"), accountRoute: { type: "route", label: "Account page", default: "/account" } } },
];

/** Form props (Inspector "Emails" group). Recipients + templates stay server-side in exported apps. */
export const FORM_EMAIL_PROPS: Record<string, PropSpec> = {
  notifyTo: s("Email entries to", "", { group: "Emails" }),
  notifySubject: s("Subject", "New {form} entry", { group: "Emails", dependsOn: "notifyTo" }),
  notifyBody: { type: "text", label: "Message", default: "New entry from the {form} form:\n\n{fields}", group: "Emails", dependsOn: "notifyTo" },
  autoReply: bool("Auto-reply to the sender", false, { group: "Emails" }),
  autoReplyTo: s("Sender's email field", "email", { group: "Emails", dependsOn: "autoReply" }),
  autoReplySubject: s("Auto-reply subject", "Thanks for getting in touch", { group: "Emails", dependsOn: "autoReply" }),
  autoReplyBody: { type: "text", label: "Auto-reply message", default: "Hi {name},\n\nThanks for reaching out. We got your message and will reply soon.", group: "Emails", dependsOn: "autoReply" },
};

export const NAVBAR_ACCOUNT_PROPS: Record<string, PropSpec> = {
  showAccount: bool("Sign in + user menu"),
  accountRoute: { type: "route", label: "Account page", default: "/account", dependsOn: "showAccount" },
};
