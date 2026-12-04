import { SectionTabs } from "./SectionTabs";
import { useEffect, useState } from "react";
import { Plus, LayoutGrid, List as ListIcon, Archive } from "lucide-react";
import type { Note, Operation } from "../../domain/contracts";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
export function Notes({
  notes,
  section: selectedSection,
  onSectionChange,
  onChange,
  onEditingChange,
}: {
  notes: Note[];
  section: string | null;
  onSectionChange: (section: string | null) => void;
  onEditingChange: (editing: boolean) => void;
  onChange: (ops: Operation[]) => Promise<boolean>;
}) {
  const [layout, setLayout] = useState<"grid" | "list">(() =>
    localStorage.getItem("cf-notes-layout") === "list" ? "list" : "grid",
  );
  const [draft, setDraft] = useState<Note | null>(null);
  const editing = Boolean(draft);
  useEffect(() => {
    onEditingChange(editing);
    return () => onEditingChange(false);
  }, [editing, onEditingChange]);
  const [entry, setEntry] = useState("");
  const [error, setError] = useState("");
  const active = notes.filter((note) => !note.archivedAt);
  const sections = [...new Set(active.map((note) => note.section || "Notes"))];
  const addLines = () => {
    if (!draft || !entry.trim()) return;
    setDraft({
      ...draft,
      checklist: [
        ...draft.checklist,
        ...entry
          .split(",")
          .map((text) => text.trim())
          .filter(Boolean)
          .map((text) => ({ id: crypto.randomUUID(), text, checked: false })),
      ],
    });
    setEntry("");
  };
  return (
    <section className="notes-page">
      <SectionTabs>
        <div className="tabs" aria-label="Note sections">
          <button
            className={selectedSection === null ? "active" : ""}
            onClick={() => onSectionChange(null)}
          >
            All notes
          </button>
          {sections.map((section) => (
            <button
              key={section}
              className={selectedSection === section ? "active" : ""}
              onClick={() => onSectionChange(section)}
            >
              {section}
            </button>
          ))}
        </div>
      </SectionTabs>
      <div className="notes-toolbar">
        <Button
          variant="outline"
          onClick={() => {
            setEntry("");
            setError("");
            setDraft({
              id: crypto.randomUUID(),
              title: "",
              body: "",
              section:
                selectedSection === null || selectedSection === "Notes"
                  ? ""
                  : selectedSection,
              checklist: [],
              position: notes.length,
              revision: 0,
              archivedAt: null,
            });
          }}
        >
          <Plus size={16} />
          New note
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={
            layout === "grid" ? "Show notes as list" : "Show notes as cards"
          }
          onClick={() => {
            const next = layout === "grid" ? "list" : "grid";
            setLayout(next);
            localStorage.setItem("cf-notes-layout", next);
          }}
        >
          {layout === "grid" ? (
            <ListIcon size={18} />
          ) : (
            <LayoutGrid size={18} />
          )}
        </Button>
      </div>
      {!active.length && (
        <p className="group-empty">
          Save a recipe, checklist or anything to keep.
        </p>
      )}
      {sections
        .filter(
          (section) => selectedSection === null || selectedSection === section,
        )
        .map((section) => (
          <section key={section}>
            {selectedSection === null && (
              <h2 className="notes-section">{section}</h2>
            )}
            <div className={`notes-collection notes-${layout}`}>
              {active
                .filter((note) => (note.section || "Notes") === section)
                .map((note) => (
                  <button
                    className="note-card"
                    key={note.id}
                    onClick={() => {
                      setEntry("");
                      setError("");
                      setDraft(structuredClone(note));
                    }}
                  >
                    <strong>{note.title}</strong>
                    <p>{note.body}</p>
                    {note.checklist.slice(0, 4).map((line) => (
                      <span className="note-preview-line" key={line.id}>
                        {line.checked ? "☑" : "☐"} {line.text}
                      </span>
                    ))}
                  </button>
                ))}
            </div>
          </section>
        ))}
      {draft && (
        <Dialog
          title={draft.revision ? "Edit note" : "New note"}
          onClose={() => setDraft(null)}
        >
          <form
            className="editor-form note-editor"
            onSubmit={async (e) => {
              e.preventDefault();
              const checklist = [
                ...draft.checklist,
                ...entry
                  .split(",")
                  .map((text) => text.trim())
                  .filter(Boolean)
                  .map((text) => ({
                    id: crypto.randomUUID(),
                    text,
                    checked: false,
                  })),
              ];
              const data = {
                title: draft.title,
                body: draft.body,
                section: draft.section,
                checklist,
                position: draft.position,
              };
              if (
                await onChange([
                  draft.revision
                    ? {
                        op: "notes.update",
                        id: draft.id,
                        expectedRevision: draft.revision,
                        data,
                      }
                    : { op: "notes.create", id: draft.id, data },
                ])
              )
                setDraft(null);
              else
                setError("Could not save this note. Your text is still here.");
            }}
          >
            <label>
              Title
              <input
                autoFocus
                required
                maxLength={200}
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </label>
            <label>
              Section
              <input
                maxLength={80}
                placeholder="Recipes, home…"
                value={draft.section}
                onChange={(e) =>
                  setDraft({ ...draft, section: e.target.value })
                }
              />
            </label>
            <label>
              Note
              <textarea
                aria-label="Note"
                rows={10}
                maxLength={8000}
                placeholder="Write a note…"
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              />
            </label>
            <div className="note-checklist">
              {draft.checklist.map((line) => (
                <div className="note-check-line" key={line.id}>
                  <input
                    type="checkbox"
                    aria-label={`Check ${line.text}`}
                    checked={line.checked}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        checklist: draft.checklist.map((row) =>
                          row.id === line.id
                            ? { ...row, checked: e.target.checked }
                            : row,
                        ),
                      })
                    }
                  />
                  <input
                    aria-label="Checklist text"
                    maxLength={200}
                    required
                    value={line.text}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        checklist: draft.checklist.map((row) =>
                          row.id === line.id
                            ? { ...row, text: e.target.value }
                            : row,
                        ),
                      })
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`Remove ${line.text}`}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        checklist: draft.checklist.filter(
                          (row) => row.id !== line.id,
                        ),
                      })
                    }
                  >
                    ×
                  </Button>
                </div>
              ))}
            </div>
            <label>
              Checklist items
              <input
                value={entry}
                maxLength={1000}
                placeholder="Separate items with commas"
                onChange={(e) => setEntry(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addLines();
                  }
                }}
              />
            </label>
            <Button type="button" variant="outline" onClick={addLines}>
              Add checklist items
            </Button>
            {error && <p role="alert">{error}</p>}
            <div className="dialog-actions">
              {draft.revision > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={async () => {
                    if (
                      await onChange([
                        {
                          op: "notes.archive",
                          id: draft.id,
                          expectedRevision: draft.revision,
                        },
                      ])
                    )
                      setDraft(null);
                  }}
                >
                  <Archive size={16} />
                  Archive
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setDraft(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}
