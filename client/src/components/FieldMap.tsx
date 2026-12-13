import type { Direction, FieldRow } from "../lib/results";

const COLOURS = { danger: "#c83d2d", warn: "#a36b12", safe: "#26705d", none: "#97aaa3" };
const SYMBOLS = { added: "+", removed: "×", type: "◆", rules: "≠", unchanged: "→" };
const NAMES = {
  added: "Added",
  removed: "Removed",
  type: "Type change",
  rules: "Rules changed",
  unchanged: "Unchanged",
};

interface Props {
  rows: FieldRow[];
  direction: Direction;
  onSelect: (path: string) => void;
}

export function FieldMap({ rows, direction, onSelect }: Props) {
  return (
    <section className="panel">
      <div className="row">
        <h2>Field map</h2>
        <small>{rows.length} fields</small>
      </div>
      <div className="row">
        <small>{direction === "forward" ? "Current" : "Proposed"}</small>
        <small>{direction === "forward" ? "Proposed" : "Original"}</small>
      </div>
      <div className="fields">
        {rows.length === 0 && <p>Neither schema has any fields.</p>}
        {rows.map((row) => (
          <Field key={row.path} row={row} onSelect={onSelect} />
        ))}
      </div>
      <div className="legend">
        {Object.entries(NAMES).map(([shape, name]) => (
          <span key={shape}>
            {SYMBOLS[shape as FieldRow["shape"]]} {name}
          </span>
        ))}
        <span>Colour is the risk of the schema change:</span>
        <span className="danger">Danger</span>
        <span className="warn">Warning</span>
        <span className="safe">Safe</span>
      </div>
    </section>
  );
}

function Field({ row, onSelect }: { row: FieldRow; onSelect: (path: string) => void }) {
  const colour = COLOURS[row.risk ?? "none"];
  const side = (type: string | undefined) =>
    type === undefined ? (
      <span>—</span>
    ) : (
      <span>
        {row.path} <em>{type}</em>
      </span>
    );
  const description = `${row.path}: ${NAMES[row.shape]}${row.risk ? `, ${row.risk}` : ""}`;

  return (
    <button className="field" title={description} aria-label={description} onClick={() => onSelect(row.path)}>
      {side(row.from)}
      {/* The symbol sits outside the SVG, which is stretched to fit and would squash it. */}
      <i className="connector" aria-hidden="true">
        <svg viewBox="0 0 200 32" preserveAspectRatio="none">
          <path
            d={`M${row.from === undefined ? 100 : 5} 16H${row.to === undefined ? 100 : 195}`}
            stroke={colour}
            strokeWidth="1.4"
            fill="none"
          />
        </svg>
        <b style={{ color: colour }}>{SYMBOLS[row.shape]}</b>
      </i>
      {side(row.to)}
    </button>
  );
}
