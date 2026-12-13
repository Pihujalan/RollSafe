import { Link, useSearchParams } from "react-router";
import { ApiError, listCollections, listRuns, type Counts, type RunListItem } from "../api";
import { Empty, LoadError, Loading } from "../components/States";
import { useLoad } from "../components/useLoad";
import { docCountsLabel } from "../lib/results";
import { VerdictFlag } from "../components/VerdictFlag";

/** The most runs the API returns for one collection. */
const LIST_LIMIT = 50;

export function HistoryPage() {
  const collections = useLoad("collections", listCollections);
  const [params, setParams] = useSearchParams();
  const list = collections.status === "ready" ? collections.data : [];
  const filter = list.find(({ _id }) => _id === params.get("collection"))?._id ?? "";
  const ids = filter ? [filter] : list.map(({ _id }) => _id);
  const runs = useLoad(ids.join(), (signal) => loadRuns(ids, signal));
  const names = new Map(list.map(({ _id, name }) => [_id, name]));
  const loading = collections.status === "loading" || runs.status === "loading";

  return (
    <>
      <div className="page-head">
        <h1>History</h1>
      </div>

      {collections.status === "error" && (
        <LoadError error={collections.error} onRetry={collections.reload} />
      )}

      {list.length > 0 && (
        <div className="toolbar">
          <select
            aria-label="Filter by collection"
            value={filter}
            onChange={(event) => {
              const collection = event.target.value;
              setParams(collection ? { collection } : {}, { replace: true });
            }}
          >
            <option value="">All collections</option>
            {list.map(({ _id, name }) => (
              <option key={_id} value={_id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}

      {collections.status !== "error" && loading && <Loading what="history" />}
      {!loading && runs.status === "error" && <LoadError error={runs.error} onRetry={runs.reload} />}
      {collections.status === "ready" &&
        runs.status === "ready" &&
        (runs.data.runs.length === 0 ? (
          <Empty>
            <p>No checks yet{filter ? " for this collection" : ""}.</p>
            <Link className="primary" to={filter ? `/check?collection=${filter}` : "/check"}>
              Run a check
            </Link>
          </Empty>
        ) : (
          <>
            {runs.data.capped && (
              <p className="toolbar">
                Only the newest {LIST_LIMIT} checks of each collection are listed, so some older ones are
                missing.
              </p>
            )}
            <RunTable runs={runs.data.runs} names={names} />
          </>
        ))}
    </>
  );
}

/** The API lists one collection at a time, so ask for each and merge them, newest first. */
async function loadRuns(collectionIds: string[], signal: AbortSignal) {
  const lists = await Promise.all(
    collectionIds.map((collectionId) =>
      listRuns(collectionId, signal).catch((error: unknown) => {
        // Deleted since the collections were listed.
        if (error instanceof ApiError && error.status === 404) return [];
        throw error;
      }),
    ),
  );
  return {
    // ISO timestamps sort as text.
    runs: lists.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    capped: lists.some((list) => list.length >= LIST_LIMIT),
  };
}

function RunTable({ runs, names }: { runs: RunListItem[]; names: Map<string, string> }) {
  return (
    <div className="wrap">
      <table>
        <thead>
          <tr>
            <th>Checked</th>
            <th>Collection</th>
            <th>Verdict</th>
            <th>Forward</th>
            <th>Rollback</th>
            <th aria-label="Result" />
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => (
            <tr key={run._id}>
              <td>{new Date(run.createdAt).toLocaleString()}</td>
              <td>{names.get(run.collectionId)}</td>
              <td>
                <VerdictFlag verdict={run.verdict} />
              </td>
              <td>
                <CountsCell counts={run.result.summary.forward} />
              </td>
              <td>
                <CountsCell counts={run.result.summary.rollback} />
              </td>
              <td>
                <Link className="link" to={`/runs/${run._id}`}>
                  View result
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** How many documents had each kind of finding. */
function CountsCell({ counts }: { counts: Counts }) {
  const [failing, dropping, changed] = docCountsLabel(counts);
  return (
    <span className="mono">
      <span className={counts.errors > 0 ? "danger" : undefined}>{failing}</span>
      {" · "}
      <span className={counts.dropped > 0 ? "warn" : undefined}>{dropping}</span>
      {" · "}
      <span className={counts.changed > 0 ? "warn" : undefined}>{changed}</span>
    </span>
  );
}
