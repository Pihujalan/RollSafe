import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "react-router";
import { createCollection, listCollections, type CollectionSummary } from "../api";
import { Empty, ErrorMessage, LoadError, Loading } from "../components/States";
import { useLoad } from "../components/useLoad";

export function CollectionsPage() {
  const collections = useLoad("collections", listCollections);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");

  return (
    <>
      <div className="page-head">
        <h1>Collections</h1>
        <button className="secondary" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          {adding ? "Close" : "Add collection"}
        </button>
      </div>

      {adding && (
        <AddCollection
          onAdded={() => {
            setAdding(false);
            setQuery("");
            collections.reload();
          }}
        />
      )}

      {collections.status === "loading" && <Loading what="collections" />}
      {collections.status === "error" && (
        <LoadError error={collections.error} onRetry={collections.reload} />
      )}
      {collections.status === "ready" &&
        (collections.data.length === 0 ? (
          <Empty>
            <p>No collections yet. Add one with some sample documents to run a check against.</p>
            {!adding && (
              <button className="primary" onClick={() => setAdding(true)}>
                Add collection
              </button>
            )}
          </Empty>
        ) : (
          <>
            <div className="toolbar">
              <input
                type="search"
                placeholder="Search collections"
                aria-label="Search collections"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <CollectionTable collections={matching(collections.data, query)} />
          </>
        ))}
    </>
  );
}

function matching(collections: CollectionSummary[], query: string) {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return collections;
  return collections.filter(({ name, description }) =>
    `${name} ${description ?? ""}`.toLowerCase().includes(wanted),
  );
}

function CollectionTable({ collections }: { collections: CollectionSummary[] }) {
  if (collections.length === 0) return <Empty>No collection matches your search.</Empty>;
  return (
    <div className="wrap">
      <table>
        <thead>
          <tr>
            <th>Collection</th>
            <th>Description</th>
            <th>Documents</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {collections.map((collection) => (
            <tr key={collection._id}>
              <td>
                <strong>{collection.name}</strong>
              </td>
              <td>{collection.description || "—"}</td>
              <td>{collection.count}</td>
              <td>
                <Link className="link" to={`/check?collection=${collection._id}`}>
                  New check →
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AddCollection({ onAdded }: { onAdded: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [documents, setDocuments] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setError(null);
    try {
      setDocuments(await file.text());
    } catch {
      setError(new Error("Could not read that file."));
    }
    // So that choosing the same file again reads it again.
    input.value = "";
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(documents);
    } catch (problem) {
      setError(new Error(`Documents are not valid JSON. ${(problem as Error).message}`));
      return;
    }
    if (!Array.isArray(parsed)) {
      setError(new Error("Documents must be a JSON array, like [ { … }, { … } ]."));
      return;
    }

    setSaving(true);
    try {
      await createCollection({
        name,
        description: description.trim() || undefined,
        documents: parsed,
      });
      onAdded();
    } catch (problem) {
      setError(problem);
      setSaving(false);
    }
  }

  return (
    <div className="card">
      <h2>Add collection</h2>
      <form className="form" onSubmit={submit}>
        <label>
          <span className="label">Name</span>
          <input
            type="text"
            required
            minLength={2}
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          <span className="label">Description (optional)</span>
          <input type="text" value={description} onChange={(event) => setDescription(event.target.value)} />
        </label>
        <label>
          <span className="label">Upload a .json file</span>
          <input type="file" accept=".json,application/json" onChange={readFile} />
        </label>
        <label>
          <span className="label">Documents (a JSON array, Extended JSON allowed)</span>
          <textarea
            required
            spellCheck={false}
            placeholder='[ { "_id": { "$oid": "65a000000000000000000001" }, "name": "Asha" } ]'
            value={documents}
            onChange={(event) => setDocuments(event.target.value)}
          />
        </label>
        <div>
          <button className="primary" type="submit" disabled={saving}>
            {saving ? "Adding…" : "Add collection"}
          </button>
        </div>
      </form>
      {error !== null && <ErrorMessage error={error} />}
    </div>
  );
}
