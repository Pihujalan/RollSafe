import { useState } from "react";
import type { DocResult } from "../api";
import { reasonFor, statusOf, type DocStatus } from "../lib/results";

const LEGEND: [DocStatus, string][] = [
  ["safe", "Safe"],
  ["warn", "Warn"],
  ["block", "Block"],
  ["skipped", "Skipped"],
];

interface Props {
  total: number;
  /** The results for the direction shown. A document with none was skipped. */
  results: Map<number, DocResult>;
  onSelect: (index: number) => void;
}

export function Fingerprint({ total, results, onSelect }: Props) {
  const [hovered, setHovered] = useState<number | null>(null);
  const cells = Array.from({ length: total }, (_, index) => {
    const doc = results.get(index);
    return { index, doc, status: statusOf(doc) };
  });

  return (
    <section className="panel">
      <div className="row">
        <h2>Document fingerprint</h2>
        <small>n = {total}</small>
      </div>
      <div className={total > 100 ? "dots dense" : "dots"}>
        {cells.map(({ index, doc, status }) => (
          <button
            key={index}
            className={`dot is-${status}`}
            aria-label={`Document ${index + 1}: ${status}`}
            title={`#${index + 1} · ${reasonFor(doc)}`}
            onMouseEnter={() => setHovered(index)}
            onFocus={() => setHovered(index)}
            onClick={() => onSelect(index)}
          />
        ))}
      </div>
      <div className="legend">
        {LEGEND.map(([status, label]) => {
          const count = cells.filter((cell) => cell.status === status).length;
          if (status === "skipped" && count === 0) return null;
          return (
            <span key={status}>
              <span className={`swatch dot is-${status}`} />
              {label} {count}
            </span>
          );
        })}
      </div>
      <div className="hint">
        {hovered === null || hovered >= total
          ? "Select a mark to inspect its document."
          : `#${hovered + 1} · ${reasonFor(results.get(hovered))}`}
      </div>
    </section>
  );
}
