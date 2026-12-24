import { useEffect, useState } from "react";
import { Button } from "./ui/button";
const supported = () =>
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;
async function api(path: string, body: unknown) {
  const response = await fetch(`/api/v1/push/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = (await response.json()) as { code?: string };
    throw new Error(
      detail.code === "DEVICE_LIMIT"
        ? "Five devices are already enabled. Disable one first."
        : "Notification request failed. Please try again.",
    );
  }
}
export function PushControls() {
  const [subscription, setSubscription] = useState<PushSubscription | null>(
    null,
  );
  const [config, setConfig] = useState<{
    configured: boolean;
    publicKey: string | null;
  }>();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    if (!supported()) return;
    void Promise.all([
      fetch("/api/v1/push").then(async (response) => {
        if (!response.ok) throw Error();
        return response.json() as Promise<{
          configured: boolean;
          publicKey: string | null;
        }>;
      }),
      navigator.serviceWorker
        .getRegistration("/")
        .then(
          (registration) => registration?.pushManager.getSubscription() ?? null,
        ),
    ])
      .then(([settings, current]) => {
        if (active) {
          setConfig(settings);
          setSubscription(current);
        }
      })
      .catch(() => {
        if (active) setStatus("Could not load notification settings.");
      });
    return () => {
      active = false;
    };
  }, []);
  async function act(action: "enable" | "disable" | "test") {
    setBusy(true);
    setStatus("");
    try {
      if (action === "enable") {
        if ((await Notification.requestPermission()) !== "granted")
          throw Error(
            "Allow notifications in your browser settings to enable this device.",
          );
        const registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        await navigator.serviceWorker.ready;
        const key = Uint8Array.from(
          atob(config!.publicKey!.replace(/-/g, "+").replace(/_/g, "/")),
          (character) => character.charCodeAt(0),
        );
        const existing = await registration.pushManager.getSubscription();
        const current =
          existing ??
          (await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: key,
          }));
        try {
          await api("subscribe", current.toJSON());
        } catch (error) {
          if (!existing) await current.unsubscribe();
          throw error;
        }
        setSubscription(current);
        setStatus("Enabled on this device.");
      } else if (subscription) {
        await api(action === "disable" ? "unsubscribe" : "test", {
          endpoint: subscription.endpoint,
        });
        if (action === "disable") {
          await subscription.unsubscribe();
          setSubscription(null);
        }
        setStatus(
          action === "disable"
            ? "Disabled on this device."
            : "Test notification sent.",
        );
      }
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Notification setup failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="editor-form" aria-label="Notifications">
      <strong>Notifications</strong>
      <p className="helper">
        Scheduled 06:00/19:00 (UTC+8) task briefs, saved daily briefs, and a
        daily overdue reminder after 08:00 (UTC+8). Lock-screen text stays
        generic. Up to five devices.
      </p>
      {!supported() ? (
        <p className="helper">
          This browser does not support push. On iPhone/iPad, add controlfreak
          to the Home Screen, then open it there.
        </p>
      ) : (
        <>
          <p className="helper">
            {config && !config.configured
              ? "Push is awaiting server setup."
              : subscription
                ? "Enabled on this device."
                : "Off on this device. iPhone/iPad requires the Home Screen app."}
          </p>
          <Button
            variant="outline"
            disabled={busy || !config?.configured}
            onClick={() => void act(subscription ? "disable" : "enable")}
          >
            {subscription ? "Disable notifications" : "Enable notifications"}
          </Button>
          {subscription && (
            <Button
              variant="outline"
              disabled={busy || !config?.configured}
              onClick={() => void act("test")}
            >
              Send test notification
            </Button>
          )}
        </>
      )}
      {status && (
        <p role="status" className="helper">
          {status}
        </p>
      )}
    </section>
  );
}
