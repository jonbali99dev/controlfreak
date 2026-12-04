import type { RefObject, FormEvent } from "react";
import { Check, X } from "lucide-react";
import { Button } from "./ui/button";
export function InlineTask({
  title,
  parentTitle,
  inputRef,
  onChange,
  onSave,
  onCancel,
}: {
  title: string;
  parentTitle?: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (title: string) => void;
  onSave: (event: FormEvent) => void;
  onCancel: () => void;
}) {
  return (
    <form className="inline-task" onSubmit={onSave}>
      <label className="inline-task-label">
        {parentTitle ? `Subtask of ${parentTitle}` : "Task title"}
        <input
          ref={inputRef}
          aria-label="New task title"
          placeholder="Task title"
          value={title}
          maxLength={2000}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              onCancel();
            }
            if (event.key === "Enter" && event.repeat) event.preventDefault();
          }}
        />
      </label>
      <Button
        size="icon"
        type="submit"
        aria-label="Save new task"
        disabled={!title.trim()}
      >
        <Check size={18} />
      </Button>
      <Button
        size="icon"
        type="button"
        variant="ghost"
        aria-label="Cancel new task"
        onClick={onCancel}
      >
        <X size={18} />
      </Button>
    </form>
  );
}
