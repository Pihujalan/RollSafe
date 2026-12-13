import { useState, type ReactNode } from "react";
import type { Change, DocResult } from "../api";
import { byRisk, CHANGE_LABEL, formatValue, type FieldRow } from "../lib/results";

const PAGE = 200;
const TABS = ["Schema diff", "Document errors", "Dropped fields", "Changed values"];

interface Props {
  diff: Change[];
  rows: FieldRow[];
  results: DocResult[];
  onDocument: (index: number) => void;
}

interface Table {
  headings: string[];
  rows: ReactNode[][];
  none: string;
}

export function FindingTabs({ diff, rows, results, onDocument }: Props) {
  const [tab, setTab] = useState(0);
  const [shown, setShown] = useState(PAGE);

  const open = (index: number) => (
    <button className="link" onClick={() => onDocument(index)}>
      #{index + 1}
    </button>
  );
  const types = new Map(rows.map((row) => [row.path, row]));

  const tables: Table[] = [
    {
      headings: ["Field", "Change", "From", "To", "Risk"],
      none: "The two schemas are the same.",
      rows: byRisk(diff).map(({ path, kind, risk }) => [
        <code>{path}</code>,
        CHANGE_LABEL[kind],
        types.get(path)?.from ?? "—",
        types.get(path)?.to ?? "—",
        <span className={risk}>{risk}</span>,
      ]),
    },
    {
      headings: ["Document", "Field", "Finding"],
      none: "No document fails in this direction.",
      rows: results.flatMap(({ index, errors }) =>
        errors.map(({ path, message }) => [open(index), <code>{path || "document"}</code>, message]),
      ),
    },
    {
      headings: ["Document", "Field"],
      none: "No fields are dropped in this direction.",
      rows: results.flatMap(({ index, dropped }) =>
        dropped.map((path) => [open(index), <code>{path}</code>]),
      ),
    },
    {
      headings: ["Document", "Field", "Before", "After"],
      none: "No values are rewritten in this direction.",
      rows: results.flatMap(({ index, changed }) =>
        changed.map(({ path, before, after }) => [
          open(index),
          <code>{path}</code>,
          <code>{formatValue(before)}</code>,
          <code>{formatValue(after)}</code>,
        ]),
      ),
    },
  ];
  const table = tables[tab]!;

  return (
    <>
      <div className="tabs" role="tablist">
        {TABS.map((name, i) => (
          <button
            key={name}
            role="tab"
            aria-selected={tab === i}
            onClick={() => {
              setTab(i);
              setShown(PAGE);
            }}
          >
            {name} {tables[i]!.rows.length}
          </button>
        ))}
      </div>
      <div className="wrap" role="tabpanel">
        <table>
          <thead>
            <tr>
              {table.headings.map((heading) => (
                <th key={heading}>{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.slice(0, shown).map((cells, row) => (
              <tr key={row}>
                {cells.map((cell, i) => (
                  <td key={i}>{cell}</td>
                ))}
              </tr>
            ))}
            {table.rows.length === 0 && (
              <tr>
                <td colSpan={table.headings.length}>{table.none}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {table.rows.length > shown && (
        <button className="secondary more" onClick={() => setShown(shown + PAGE)}>
          Show more ({table.rows.length - shown} left)
        </button>
      )}
    </>
  );
}
