import { ACCENTS, COLOR_ORDER } from "../colors";
import type { NoteColor } from "../types";

interface PaletteRowProps {
  current: NoteColor;
  onPick: (color: NoteColor) => void;
}

export default function PaletteRow({ current, onPick }: PaletteRowProps) {
  return (
    <div className="palette-row">
      {COLOR_ORDER.map((c) => (
        <button
          key={c}
          type="button"
          className={`accent-dot ${c === current ? "accent-dot--active" : ""}`}
          style={{ background: ACCENTS[c].accent }}
          onClick={() => onPick(c)}
          title={c}
          aria-label={`Màu ${c}`}
        />
      ))}
    </div>
  );
}
