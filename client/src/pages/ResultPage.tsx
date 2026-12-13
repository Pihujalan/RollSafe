import { useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError, getCollection, getRun, type Collection, type DocResult, type Run } from "../api";
import { Dialog } from "../components/Dialog";
import { DocumentView } from "../components/DocumentView";
import { FieldMap } from "../components/FieldMap";
import { FindingTabs } from "../components/FindingTabs";
import { Fingerprint } from "../components/Fingerprint";
import { Empty, ErrorMessage, LoadError, Loading } from "../components/States";
import { SummaryCard } from "../components/SummaryCard";
import { useLoad, type Loaded } from "../components/useLoad";
import {
  CHANGE_LABEL,
  cleanMessage,
  docsTouching,
  fieldRows,
  hasFindings,
  markdownReport,
  plural,
  reasonFor,
  type Direction,
} from "../lib/results";

export function ResultPage() {
  const { id = "" } = useParams();
  const run = useLoad(id, (signal) => getRun(id, signal));

  if (run.status === "ready") return <Result key={run.data._id} run={run.data} />;
  return (
    <>
      <div className="page-head">
        <h1>Schema check</h1>
      </div>
      {run.status === "loading" ? (
        <Loading what="the result" />
      ) : run.error instanceof ApiError && run.error.status === 404 ? (
        <Empty>
          <p>There is no such result. Its collection may have been deleted.</p>
          <Link to="/history">Back to history</Link>
        </Empty>
      ) : (
        <LoadError error={run.error} onRetry={run.reload} />
      )}
    </>
  );
}

type Selected = { field: string } | { index: number } | null;

function Result({ run }: { run: Run }) {
  const { result, collectionId } = run;
  const collection = useLoad(collectionId, (signal) => getCollection(collectionId, signal));
  const [direction, setDirection] = useState<Direction>("forward");
  const [selected, setSelected] = useState<Selected>(null);

  const name = collection.status === "ready" ? collection.data.name : "collection";
  const results = result[direction];
  const byIndex = new Map(results.map((doc) => [doc.index, doc]));
  const rows = fieldRows(run.oldSpec, run.newSpec, result.diff, direction);
  const openDocument = (index: number) => setSelected({ index });

  return (
    <>
      <div className="page-head">
        <div>
          <small>
            {name} / {new Date(run.createdAt).toLocaleString()}
          </small>
          <h1>Schema check</h1>
        </div>
        <CopyReport run={run} name={name} disabled={collection.status === "loading"} />
      </div>

      {collection.status === "error" && <LoadError error={collection.error} onRetry={collection.reload} />}

      <SummaryCard result={result} />

      <div className="row section">
        <h2>Inspection</h2>
        <div className="switch" role="group" aria-label="Direction">
          <button aria-pressed={direction === "forward"} onClick={() => setDirection("forward")}>
            Forward →
          </button>
          <button aria-pressed={direction === "rollback"} onClick={() => setDirection("rollback")}>
            ← Rollback
          </button>
        </div>
      </div>
      {direction === "rollback" && result.rollbackSkipped.length > 0 && (
        <p className="section">
          {plural(result.rollbackSkipped.length, "document")} skipped: failing the new schema, they could
          never have been saved by it.
        </p>
      )}

      <div className="work">
        <FieldMap rows={rows} direction={direction} onSelect={(field) => setSelected({ field })} />
        <Fingerprint key={direction} total={result.summary.docs} results={byIndex} onSelect={openDocument} />
      </div>

      <FindingTabs
        key={`tabs-${run._id}`}
        diff={result.diff}
        rows={rows}
        results={results}
        onDocument={openDocument}
      />

      {selected && "field" in selected && (
        <FieldDialog
          run={run}
          field={selected.field}
          direction={direction}
          collection={collection}
          onDocument={openDocument}
          onClose={() => setSelected(null)}
        />
      )}
      {selected && "index" in selected && (
        <DocumentDialog
          run={run}
          index={selected.index}
          result={byIndex.get(selected.index)}
          direction={direction}
          collection={collection}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}

function CopyReport({ run, name, disabled }: { run: Run; name: string; disabled: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const report = () => markdownReport(run.result, name);

  async function copy() {
    try {
      await navigator.clipboard.writeText(report());
      setState("copied");
    } catch {
      // Browsers only allow the clipboard on https or localhost.
      setState("manual");
    }
  }

  return (
    <>
      <button className="secondary" onClick={copy} disabled={disabled}>
        {state === "copied" ? "Copied ✓" : "Copy report"}
      </button>
      {state === "manual" && (
        <Dialog label="Report" wide onClose={() => setState("idle")}>
          <p>Your browser would not copy it. Select the text and copy it yourself.</p>
          <textarea readOnly rows={14} value={report()} onFocus={(event) => event.target.select()} />
        </Dialog>
      )}
    </>
  );
}

interface FieldDialogProps {
  run: Run;
  field: string;
  direction: Direction;
  collection: Loaded<Collection>;
  onDocument: (index: number) => void;
  onClose: () => void;
}

function FieldDialog({ run, field, direction, collection, onDocument, onClose }: FieldDialogProps) {
  const changes = run.result.diff.filter((change) => change.path === field);
  const documents = collection.status === "ready" ? collection.data.documents : [];
  const touching = (way: Direction) => docsTouching(run.result, way, field, documents);
  const affected = touching(direction);
  const other: Direction = direction === "forward" ? "rollback" : "forward";

  return (
    <Dialog label="Field" onClose={onClose}>
      <h2>{field}</h2>
      {changes.length === 0 ? (
        <p>No change to this field’s own rules.</p>
      ) : (
        changes.map(({ kind, risk }) => (
          <p key={kind}>
            {CHANGE_LABEL[kind]} <span className={risk}>({risk})</span>
          </p>
        ))
      )}
      {collection.status === "loading" ? (
        <p>Counting documents…</p>
      ) : (
        <p>
          <strong>{plural(affected.length, "document")}</strong> affected going {direction}
          {", "}
          {touching(other).length} going {other}.
        </p>
      )}
      {collection.status === "error" && (
        <p>The original documents could not be loaded, so findings on a parent field are not counted.</p>
      )}
      {affected.length > 0 && (
        <ul>
          {affected.slice(0, 5).map(({ index }) => (
            <li key={index}>
              <button className="link" onClick={() => onDocument(index)}>
                Document #{index + 1}
              </button>
            </li>
          ))}
          {affected.length > 5 && <li>…and {affected.length - 5} more.</li>}
        </ul>
      )}
    </Dialog>
  );
}

interface DocumentDialogProps {
  run: Run;
  index: number;
  result: DocResult | undefined;
  direction: Direction;
  collection: Loaded<Collection>;
  onClose: () => void;
}

function DocumentDialog({ run, index, result, direction, collection, onClose }: DocumentDialogProps) {
  // A skipped document has no rollback result; show why it failed going forward.
  const shown = result ?? run.result.forward.find((doc) => doc.index === index);
  const original = collection.status === "ready" ? collection.data.documents[index] : undefined;

  return (
    <Dialog label="Sample document" wide onClose={onClose}>
      <h2>
        #{index + 1} · {direction === "forward" ? "Forward" : "Rollback"}
      </h2>
      {!result && <p>{reasonFor(undefined)} Its forward result is shown below.</p>}
      {shown && (
        <>
          {!hasFindings(shown) && <p className="safe">No issue detected.</p>}
          <Findings
            title="Errors"
            items={shown.errors.map(({ path, message }) => `${path || "document"}: ${cleanMessage(message)}`)}
          />
          <Findings title="Dropped fields" items={shown.dropped} />
          <Findings title="Changed values" items={shown.changed.map(({ path }) => path)} />

          <h3>Original document</h3>
          {collection.status === "loading" && <p>Loading…</p>}
          {collection.status === "error" && <ErrorMessage error={collection.error} />}
          {original !== undefined && (
            <DocumentView
              document={original}
              result={shown}
              direction={result ? direction : "forward"}
              lost={
                result && direction === "rollback"
                  ? run.result.forward.find((doc) => doc.index === index)?.dropped
                  : undefined
              }
            />
          )}
        </>
      )}
    </Dialog>
  );
}

function Findings({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </>
  );
}
