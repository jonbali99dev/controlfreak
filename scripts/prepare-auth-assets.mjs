import { copyFile, mkdir } from "node:fs/promises";
await mkdir("public/auth", { recursive: true });
await copyFile(
  "node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js",
  "public/auth/webauthn.js",
);
