import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import blockSpec from "../../../server/samples/users.new-spec.json?raw";
import mixedSpec from "../../../server/samples/users.mixed-spec.json?raw";
import currentSpec from "../../../server/samples/users.old-spec.json?raw";
import safeSpec from "../../../server/samples/users.safe-spec.json?raw";
import warnSpec from "../../../server/samples/users.warn-spec.json?raw";
import { createRun, listCollections } from "../api";
import { Empty, ErrorMessage, LoadError, Loading } from "../components/States";
import { useLoad } from "../components/useLoad";

/** One example per verdict, and one whose documents differ, each with its sample collection. */
const EXAMPLES = [
  { label: "block", collection: "users", spec: blockSpec },
  { label: "warn", collection: "users", spec: warnSpec },
  { label: "safe", collection: "users-clean", spec: safeSpec },
  { label: "mixed", collection: "users", spec: mixedSpec },
];

export function CheckPage() {
  const collections = useLoad("collections", listCollections);
  const [params, setParams] = useSearchParams();
  const [oldText, setOldText] = useState("");
  const [newText, setNewText] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const navigate = useNavigate();
  const onPage = useRef(false);

  // A check can finish after the user has left; it must not pull them back.
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
    };
  }, []);

  const list = collections.status === "ready" ? collections.data : [];
  const asked = params.get("collection");
  // The header's "New check" link drops the query, so remember the choice too.
  const [chosen, setChosen] = useState<string | null>(null);
  const known = (wanted: string | null) => list.find(({ _id }) => _id === wanted)?._id;
  const collectionId = known(asked) ?? known(chosen) ?? list[0]?._id;
  const oldSpec = readJson(oldText);
  const newSpec = readJson(newText);

  async function run(event: FormEvent) {
    event.preventDefault();
    if (!collectionId || !oldSpec.ok || !newSpec.ok) return;
    setError(null);
    setRunning(true);
    try {
      const created = await createRun({ collectionId, oldSpec: oldSpec.value, newSpec: newSpec.value });
      if (onPage.current) navigate(`/runs/${created._id}`);
    } catch (problem) {
      setError(problem);
      setRunning(false);
    }
  }

  const idNamed = (wanted: string) => list.find(({ name }) => name === wanted)?._id;

  function loadExample(id: string, spec: string) {
    setChosen(id);
    setParams({ collection: id }, { replace: true });
    setOldText(currentSpec);
    setNewText(spec);
    setError(null);
  }

  return (
    <>
      <div className="page-head">
        <h1>New check</h1>
        <div className="row" role="group" aria-label="Load an example">
          {EXAMPLES.map(({ label, collection, spec }) => {
            const id = idNamed(collection);
            return (
              <button
                key={label}
                className="secondary small"
                type="button"
                disabled={running || !id}
                title={id ? `Uses the "${collection}" collection` : `Needs the "${collection}" collection (npm run seed)`}
                onClick={() => id && loadExample(id, spec)}
              >
                Example: {label}
              </button>
            );
          })}
        </div>
      </div>

      {collections.status === "loading" && <Loading what="collections" />}
      {collections.status === "error" && (
        <LoadError error={collections.error} onRetry={collections.reload} />
      )}
      {collections.status === "ready" && list.length === 0 && (
        <Empty>
          <p>A check needs a collection of sample documents.</p>
          <Link className="primary" to="/">
            Add a collection
          </Link>
        </Empty>
      )}

      {list.length > 0 && (
        <form onSubmit={run}>
          <label>
            <span className="label">Collection</span>
            <select
              value={collectionId}
              disabled={running}
              onChange={(event) => {
                setChosen(event.target.value);
                setParams({ collection: event.target.value }, { replace: true });
              }}
            >
              {list.map(({ _id, name, count }) => (
                <option key={_id} value={_id}>
                  {name} ({count} documents)
                </option>
              ))}
            </select>
          </label>

          <div className="pair">
            <SpecInput label="Current schema" text={oldText} state={oldSpec} onChange={setOldText} disabled={running} />
            <SpecInput label="Proposed schema" text={newText} state={newSpec} onChange={setNewText} disabled={running} />
          </div>

          <div className="row">
            <p>Each example selects the sample collection it is written for.</p>
            <button className="primary" type="submit" disabled={running || !oldSpec.ok || !newSpec.ok}>
              {running ? "Running…" : "Run check →"}
            </button>
          </div>
          {error !== null && <ErrorMessage error={error} />}
        </form>
      )}
    </>
  );
}

type Json = { ok: true; value: unknown } | { ok: false; problem: string | null };

function readJson(text: string): Json {
  if (!text.trim()) return { ok: false, problem: null };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    return { ok: false, problem: (error as Error).message };
  }
}

interface SpecInputProps {
  label: string;
  text: string;
  state: Json;
  disabled: boolean;
  onChange: (text: string) => void;
}

function SpecInput({ label, text, state, disabled, onChange }: SpecInputProps) {
  return (
    <div className="card">
      <label>
        <span className="label">{label}</span>
        <textarea
          spellCheck={false}
          readOnly={disabled}
          placeholder='{ "fields": { "name": { "type": "string", "required": true } } }'
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      <div className="json-state" aria-live="polite">
        {state.ok ? (
          <span className="safe">✓ Valid JSON</span>
        ) : state.problem === null ? (
          <span>Paste a spec</span>
        ) : (
          <span className="block">✕ Invalid JSON: {state.problem}</span>
        )}
      </div>
    </div>
  );
}
