// Vite env, Node process + nodemailer stand-ins for offline type-checks.
interface ImportMetaEnv { readonly [key: string]: string | undefined }
interface ImportMeta { readonly env: ImportMetaEnv }
declare const process: { env: Record<string, string | undefined> };
declare module "nodemailer" {
  export function createTransport(options: { host?: string; port?: number; secure?: boolean; auth?: { user?: string; pass?: string } }): { sendMail(mail: { from?: string; to?: string; subject?: string; text?: string; replyTo?: string }): Promise<unknown> };
}
