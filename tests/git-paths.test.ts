import { test } from "node:test";
import assert from "node:assert/strict";
import { isSecretPath } from "../apps/studio/src/git/paths.ts";

test("Git sync never pushes keys or signing secrets", () => {
  for (const p of [".env.local", ".env", "web/.env.production", "android/keystore.properties", "app/upload.jks", "AuthKey_X.p8", "certs/site.pem", "release.keystore"]) assert.equal(isSecretPath(p), true, p);
  for (const p of [".env.example", "src/env.ts", "README.md", "src/pages/Home.tsx", "public/key-visual.png", "keys.md"]) assert.equal(isSecretPath(p), false, p);
});
