import { useState } from "react";
import type { BatchReceipt, List, Project } from "../../domain/contracts";
import { listDestinationLabel } from "../../domain/selectors";
import type { ImportPreview } from "../../worker/imports";
import { Button } from "../components/ui/button";
import { Dialog } from "../components/ui/dialog";
const messages: Record<string, string> = {
  INBOX_NOT_CONFIGURED: "This deployment has no connected inbox.",
  INBOX_NOT_FOUND: "No inbox request matches that ID.",
  INBOX_CONTENT_CONFLICT:
    "This request was changed after review. Stage the change under a new request ID.",
  INVALID_BATCH:
    "Use a version 1 JSON batch with 1–25 supported additions and titles of 1–200 characters.",
  BATCH_TOO_LARGE:
    "The batch is too large. Split it into batches under 16 KiB.",
  DESTINATION_KIND_MISMATCH:
    "Choose a To Do list for tasks or a Shopping list for shopping. Split mixed batches.",
  PREVIEW_EXPIRED:
    "This review expired after 15 minutes. Review the batch again.",
  ARCHIVED_DESTINATION:
    "This destination was archived. Choose an active list and review again.",
  REVISION_CONFLICT:
    "Something changed elsewhere. No changes were applied. Undo cannot overwrite a later edit.",
  INVALID_LIST: "Choose an active destination list.",
};
export function ImportDialog({
  lists,
  projects,
  initialDestination,
  onClose,
  onChanged,
}: {
  lists: List[];
  projects: Project[];
  initialDestination?: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [inboxId, setInboxId] = useState("");
  const [text, setText] = useState("");
  const [destination, setDestination] = useState(initialDestination ?? "");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [receipt, setReceipt] = useState<BatchReceipt | null>(null);
  const [undone, setUndone] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  // A lost apply/undo response keeps the same preview/receipt for the next attempt.
  const [attempted, setAttempted] = useState(false);
  async function post(path: string, input: unknown): Promise<unknown> {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      redirect: "manual",
    });
    if (
      response.status === 401 ||
      response.status === 403 ||
      response.type === "opaqueredirect"
    ) {
      setExpired(true);
      setAttempted(false);
      throw Error(
        "Session expired. Your paste and review are still here. Sign in again, then retry.",
      );
    }
    const result = (await response.json()) as {
      code?: string;
      operationIndex?: number;
    };
    if (response.ok || response.status < 500) setAttempted(false);
    if (!response.ok)
      throw Error(
        (messages[result.code ?? ""] ?? "Could not save. Try again.") +
          (result.operationIndex === undefined
            ? ""
            : ` Operation ${result.operationIndex + 1}.`),
      );
    setExpired(false);
    return result;
  }
  async function act(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? "Paste a valid JSON object."
          : e instanceof Error && e.message !== "Failed to fetch"
            ? e.message
            : "Connection unavailable. Retry to check the same request.",
      );
    } finally {
      setBusy(false);
    }
  }
  function close() {
    if (busy) return;
    if (attempted) {
      setError(
        "The result is uncertain. Retry the same request before closing to avoid duplicates.",
      );
      return;
    }
    onClose();
  }
  return (
    <Dialog title="Import list" onClose={close}>
      {!preview ? (
        <>
          <form
            className="editor-form"
            onSubmit={(event) => {
              event.preventDefault();
              void act(async () => {
                setPreview(
                  (await post("/api/v1/inbox-previews", {
                    requestId: inboxId.trim(),
                  })) as ImportPreview,
                );
              });
            }}
          >
            <label>
              Inbox request ID
              <input
                value={inboxId}
                onChange={(event) => setInboxId(event.target.value)}
                required
                spellCheck={false}
              />
            </label>
            <Button type="submit" disabled={busy}>
              Pull from inbox
            </Button>
          </form>
          <form
            className="editor-form"
            onSubmit={(event) => {
              event.preventDefault();
              void act(async () => {
                if (new TextEncoder().encode(text).byteLength > 16384)
                  throw Error(messages.BATCH_TOO_LARGE);
                const batch: unknown = JSON.parse(text);
                setPreview(
                  (await post("/api/v1/import-previews", {
                    batch,
                    destinationId: destination,
                  })) as ImportPreview,
                );
              });
            }}
          >
            <label>
              Destination
              <select
                aria-label="Destination"
                value={destination}
                required
                onChange={(e) => setDestination(e.target.value)}
              >
                <option value="">Choose a list</option>
                {lists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {listDestinationLabel({ lists, projects }, list.id)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              JSON batch
              <textarea
                rows={8}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={'{"version":1,"operations":[…]}'}
                required
                spellCheck={false}
              />
            </label>
            <p>
              Paste selected additions from your chat. Review before saving.
              Maximum 25 additions, 16 KiB.
            </p>
            <Button type="submit" disabled={busy}>
              Review changes
            </Button>
          </form>
        </>
      ) : (
        <div>
          <p>
            <strong>Destination: {preview.destination.label}</strong>
          </p>
          <ol className="import-changes">
            {preview.operations.map((op, index) => (
              <li key={index}>
                {op.title}
                {op.op === "shopping.add" && op.quantity
                  ? ` · ${op.quantity}`
                  : op.op === "tasks.add" && op.dueDate
                    ? ` · ${op.dueDate}`
                    : ""}
              </li>
            ))}
          </ol>
          {!receipt ? (
            <>
              <p>
                These additions will be saved together. Review expires after 15
                minutes.
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    setAttempted(true);
                    setReceipt(
                      (await post(
                        `/api/v1/import-previews/${preview.previewId}/apply`,
                        {},
                      )) as BatchReceipt,
                    );
                    await onChanged();
                  })
                }
              >
                Apply import
              </Button>
              {!attempted && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setPreview(null)}
                >
                  Change batch
                </Button>
              )}
            </>
          ) : (
            <>
              <p role="status">
                {undone
                  ? "Import undone."
                  : `Saved ${receipt.appliedCount} additions.`}{" "}
                Receipt: <span className="receipt-id">{receipt.batchId}</span>
              </p>
              {!undone && (
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={() =>
                    void act(async () => {
                      setAttempted(true);
                      await post(`/api/v1/batches/${receipt.batchId}/undo`, {});
                      setUndone(true);
                      await onChanged();
                    })
                  }
                >
                  Undo import
                </Button>
              )}
              <Button onClick={close} disabled={busy}>
                Done
              </Button>
            </>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {expired && (
        <a href={location.pathname} target="_blank" rel="noreferrer">
          Sign in again
        </a>
      )}
    </Dialog>
  );
}
