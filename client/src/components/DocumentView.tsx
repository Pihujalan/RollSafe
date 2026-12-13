// A document's original JSON, marked with what the check found.
import type { ReactNode } from "react";
import type { DocResult, FieldChange } from "../api";
import { cleanMessage, formatValue, type Direction } from "../lib/results";

interface Props {
  document: unknown;
  result: DocResult;
  direction: Direction;
  /** On rollback: the fields the new schema had already dropped from the saved copy. */
  lost?: string[];
}

interface Marks {
  lost: Set<string>;
  dropped: Set<string>;
  changed: Map<string, FieldChange>;
  errors: Map<string, string>;
  /** Paths that have been drawn, so the rest can be listed underneath. */
  seen: Set<string>;
}

export function DocumentView({ document, result, direction, lost }: Props) {
  const marks: Marks = {
    lost: new Set(lost),
    dropped: new Set(result.dropped),
    changed: new Map(result.changed.map((change) => [change.path, change])),
    errors: new Map(result.errors.map(({ path, message }) => [path, cleanMessage(message)])),
    seen: new Set(),
  };
  // Plain function calls, not components, so `seen` is complete once this returns.
  const tree = entries(document, "", marks);

  const dropped = result.dropped.filter((path) => !marks.seen.has(path));
  const changed = result.changed.filter(({ path }) => !marks.seen.has(path));
  const errors = result.errors.filter(({ path }) => !marks.seen.has(path));

  return (
    <>
      <div className="json">{tree}</div>
      {dropped.length + changed.length + errors.length > 0 && (
        <>
          <h3>
            {direction === "forward"
              ? "Not in the original document"
              : "Only in the copy the new schema saved"}
          </h3>
          <div className="json">
            {errors.map(({ path, kind, message }) => (
              <div key={`e-${path}`}>
                <span className="k">{path || "document"}: </span>
                <span className="danger">{kind === "required" ? "missing and required" : cleanMessage(message)}</span>
              </div>
            ))}
            {dropped.map((path) => (
              <div key={`d-${path}`}>
                <del>{path}</del> dropped
              </div>
            ))}
            {changed.map((change) => (
              <div key={`c-${change.path}`}>
                <span className="k">{change.path}: </span>
                {change.before === undefined ? (
                  <>
                    filled with its default <span className="new">{formatValue(change.after)}</span>
                  </>
                ) : (
                  arrow(change)
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

const arrow = ({ before, after }: FieldChange) => (
  <>
    <span className="old">{formatValue(before)}</span> → <span className="new">{formatValue(after)}</span>
  </>
);

/** The lines inside an object or array. */
function entries(value: unknown, prefix: string, marks: Marks): ReactNode {
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  return Object.entries(value).map(([name, child]) => entry(name, child, prefix + name, marks));
}

function entry(name: string, value: unknown, path: string, marks: Marks): ReactNode {
  marks.seen.add(path);
  const label = <span className="k">{name}: </span>;
  const error = marks.errors.get(path);
  const note = error !== undefined && <span className="err">{error}</span>;

  if (marks.dropped.has(path)) {
    return (
      <div key={path}>
        <del>
          {name}: {JSON.stringify(value)}
        </del>
        {note}
      </div>
    );
  }

  const change = marks.changed.get(path);
  if (marks.lost.has(path)) {
    return (
      <div key={path}>
        <del>
          {name}: {JSON.stringify(value)}
        </del>{" "}
        dropped by the new schema
        {change && <>, then {arrow(change)}</>}
        {note}
      </div>
    );
  }

  if (change) {
    // After a rollback, the value compared is the saved one, which may differ from the original.
    const moved = JSON.stringify(change.before) !== JSON.stringify(value);
    return (
      <div key={path}>
        {label}
        {moved && <>{JSON.stringify(value)}, saved as </>}
        {arrow(change)}
        {note}
      </div>
    );
  }

  if (typeof value !== "object" || value === null) {
    return (
      <div key={path}>
        {label}
        {JSON.stringify(value)}
        {note}
      </div>
    );
  }

  const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  return (
    <div key={path}>
      {label}
      {open}
      {note}
      <div className="nest">{entries(value, `${path}.`, marks)}</div>
      {close}
    </div>
  );
}
