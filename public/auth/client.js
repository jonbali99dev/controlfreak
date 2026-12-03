/* global SimpleWebAuthnBrowser, document, location */
const el = (id) => document.getElementById(id);
let busy = false;
const returnTo = new URL(location.href).searchParams.get("returnTo");
const returnUrl =
  returnTo?.startsWith("/") && !returnTo.startsWith("//")
    ? new URL(returnTo, location.origin)
    : null;
const destination =
  returnUrl?.origin === location.origin &&
  (returnUrl.pathname === "/oauth/authorize" ||
    /^\/(todo|shopping|projects)(\/[a-zA-Z0-9_-]+)?$/.test(returnUrl.pathname))
    ? returnUrl.pathname + returnUrl.search
    : "/todo";
const messages = {
  UNAUTHENTICATED: "That code or passkey was not accepted. Try again.",
  AUTH_SETUP_REQUIRED:
    "Use your private setup code to create the first owner passkey.",
  AUTH_RATE_LIMIT: "Too many attempts. Wait one minute, then try again.",
  CHALLENGE_EXPIRED:
    "This sign-in attempt expired or was already used. Start again.",
  AUTH_CONFLICT:
    "This attempt changed elsewhere. Start again with your current passkey or code.",
};
async function post(path, body) {
  const response = await fetch("/api/v1/auth/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(messages[data.code] || "Could not sign in. Try again.");
  return data;
}
async function act(work) {
  if (busy) return;
  busy = true;
  el("error").textContent = "";
  el("status").textContent = "Waiting for your device…";
  document
    .querySelectorAll("button")
    .forEach((button) => (button.disabled = true));
  try {
    await work();
  } catch (e) {
    el("error").textContent =
      e.name === "NotAllowedError"
        ? "Passkey request cancelled or unavailable. Try again."
        : e instanceof TypeError
          ? "Connection unavailable. If setup completed but its response was lost, use your passkey to sign in; contact the operator for a new recovery setup if needed."
          : e.message;
  } finally {
    busy = false;
    el("status").textContent = "";
    el("login").disabled = false;
    el("register").disabled = false;
    el("continue").disabled = !el("ack").checked;
  }
}
el("login").addEventListener("click", () =>
  act(async () => {
    const { options, challengeId } = await post("login/options", {});
    const response = await SimpleWebAuthnBrowser.startAuthentication({
      optionsJSON: options,
    });
    await post("login/verify", { challengeId, response });
    location.assign(destination);
  }),
);
el("recover").addEventListener("change", () => {
  el("register").textContent = el("recover").checked
    ? "Replace lost passkey"
    : "Create owner passkey";
});
el("register").addEventListener("click", () =>
  act(async () => {
    const mode = el("recover").checked ? "recovery" : "bootstrap";
    const { options, challengeId } = await post("register/options", {
      mode,
      code: el("code").value.trim(),
    });
    const response = await SimpleWebAuthnBrowser.startRegistration({
      optionsJSON: options,
    });
    const result = await post("register/verify", { challengeId, response });
    el("code").value = "";
    el("recovery").value = result.recoveryCode;
    el("saved").hidden = false;
    el("actions").hidden = true;
  }),
);
el("ack").addEventListener("change", () => {
  el("continue").disabled = !el("ack").checked;
});
el("continue").addEventListener("click", () => {
  el("recovery").value = "";
  location.assign(destination);
});
fetch("/api/v1/auth/status")
  .then((r) => {
    if (!r.ok) throw Error("Unavailable");
    return r.json();
  })
  .then((data) => {
    if (data.mode !== "passkey" || typeof data.enrolled !== "boolean")
      throw Error("Unavailable");
    if (!data.enrolled) el("setup").open = true;
  })
  .catch(() => {
    el("error").textContent = "Connection unavailable. Try again.";
  });
