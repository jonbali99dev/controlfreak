export const passkeyPage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0b0b0b"><meta name="referrer" content="no-referrer"><link rel="icon" type="image/svg+xml" href="/icons/app.svg?v=2"><link rel="icon" type="image/png" sizes="192x192" href="/icons/app-192.png?v=2"><link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png?v=2"><title>Unlock · Controlfreak</title><link rel="stylesheet" href="/auth/login.css"><script src="/auth/webauthn.js" defer></script><script src="/auth/client.js" defer></script></head><body><main><p>YOUR PRIVATE SPACE</p><h1>Unlock Controlfreak</h1><p>Use your passkey. Your device may ask for Face ID, Touch ID or its screen lock.</p><section id="actions"><button id="login">Sign in with passkey</button><details id="setup"><summary>Set up or recover access</summary><p>Your first passkey needs the private setup code. Recovery replaces your old passkey and signs out existing sessions.</p><label><input id="recover" type="checkbox">Use a recovery code</label><label for="code">Setup or recovery code</label><input id="code" type="password" autocomplete="off" spellcheck="false"><button id="register">Create owner passkey</button></details></section><section id="saved" hidden><h2>Save your recovery code</h2><p>Keep this in a password manager or another safe place. It can replace your passkey and gives full access to this app. This code is shown only now.</p><label for="recovery">New recovery code</label><input id="recovery" readonly autocomplete="off"><label><input id="ack" type="checkbox">I saved my recovery code</label><button id="continue" disabled>Open Controlfreak</button></section><p id="status" role="status"></p><p id="error" role="alert"></p></main></body></html>`;

export const PUBLIC_AUTH_ASSETS = [
  "/auth/client.js",
  "/auth/webauthn.js",
  "/auth/login.css",
  "/favicon.ico",
  "/icons/app.svg",
  "/icons/apple-touch-icon.png",
  "/icons/app-192.png",
  "/icons/app-512.png",
] as const;

export async function safeAuthAsset(
  asset: Response,
  path: string,
): Promise<Response> {
  const type = asset.headers
    .get("Content-Type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  const valid =
    path === "/auth/login.css"
      ? type === "text/css"
      : ["/auth/client.js", "/auth/webauthn.js"].includes(path)
        ? ["text/javascript", "application/javascript"].includes(type ?? "")
        : path === "/icons/app.svg"
          ? type === "image/svg+xml"
          : [
                "/icons/apple-touch-icon.png",
                "/icons/app-192.png",
                "/icons/app-512.png",
              ].includes(path)
            ? type === "image/png"
            : path === "/favicon.ico" &&
              ["image/x-icon", "image/vnd.microsoft.icon"].includes(type ?? "");
  if (!asset.ok || !valid) {
    await asset.body?.cancel();
    return Response.json(
      { code: "AUTH_ASSET_UNAVAILABLE" },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  }
  return asset;
}
