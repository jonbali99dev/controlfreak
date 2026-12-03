import { useRef, useState } from "react";
import { Check, Palette } from "lucide-react";
import { HEADER_COLOURS, foregroundFor } from "../../domain/colours";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
export function ColourTrigger({
  title,
  value,
  onClick,
}: {
  title: string;
  value?: string | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="colour-trigger"
      aria-label={`Colour for ${title}`}
      title={`Colour for ${title}`}
      onClick={onClick}
    >
      {value ? (
        <span
          className="colour-chip"
          style={{ backgroundColor: value, color: foregroundFor(value) }}
        >
          <Palette size={14} />
        </span>
      ) : (
        <span className="colour-chip rainbow-chip" aria-hidden="true">
          {HEADER_COLOURS.slice(8, 16).map((colour) => (
            <span
              key={colour.value}
              style={{ backgroundColor: colour.value }}
            />
          ))}
        </span>
      )}
    </button>
  );
}
export function ColourPicker({
  title,
  value,
  onSelect,
  onClose,
}: {
  title: string;
  value?: string | null;
  onSelect: (colour: string | null) => void;
  onClose: () => void;
}) {
  const [focus, setFocus] = useState(
    Math.max(
      0,
      HEADER_COLOURS.findIndex((colour) => colour.value === value),
    ),
  );
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  return (
    <Dialog title={`Colour: ${title}`} onClose={onClose}>
      <div
        className="colour-grid"
        role="grid"
        aria-label="Header colours"
        aria-rowcount={4}
        aria-colcount={8}
      >
        {[0, 1, 2, 3].map((row) => (
          <div className="colour-grid-row" role="row" key={row}>
            {HEADER_COLOURS.slice(row * 8, row * 8 + 8).map(
              (colour, column) => {
                const index = row * 8 + column;
                return (
                  <div role="gridcell" key={colour.value}>
                    <button
                      type="button"
                      className="colour-swatch"
                      ref={(element) => {
                        buttons.current[index] = element;
                      }}
                      tabIndex={focus === index ? 0 : -1}
                      aria-label={colour.name}
                      title={colour.name}
                      aria-pressed={value === colour.value}
                      style={{
                        backgroundColor: colour.value,
                        color: foregroundFor(colour.value),
                      }}
                      onFocus={() => setFocus(index)}
                      onClick={() => onSelect(colour.value)}
                      onKeyDown={(event) => {
                        let next = index;
                        if (event.key === "ArrowRight")
                          next = Math.min(31, index + 1);
                        else if (event.key === "ArrowLeft")
                          next = Math.max(0, index - 1);
                        else if (event.key === "ArrowDown")
                          next = Math.min(31, index + 8);
                        else if (event.key === "ArrowUp")
                          next = Math.max(0, index - 8);
                        else if (event.key === "Home") next = row * 8;
                        else if (event.key === "End") next = row * 8 + 7;
                        else return;
                        event.preventDefault();
                        setFocus(next);
                        buttons.current[next]?.focus();
                      }}
                    >
                      {value === colour.value && <Check size={18} />}
                    </button>
                  </div>
                );
              },
            )}
          </div>
        ))}
      </div>
      <div className="dialog-actions">
        <Button variant="outline" onClick={() => onSelect(null)}>
          Remove colour
        </Button>
      </div>
    </Dialog>
  );
}
