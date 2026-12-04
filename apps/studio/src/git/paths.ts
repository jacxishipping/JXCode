/** v1.1w: files Git sync never pushes, whatever the export holds (keys + signing secrets). */
export const SECRET_PATH = /(^|\/)\.env(\.local|\.production|\.development)?$|(^|\/)keystore\.properties$|\.(jks|keystore|p8|p12|pem|key)$/i;
export const isSecretPath = (p: string) => SECRET_PATH.test(p);
