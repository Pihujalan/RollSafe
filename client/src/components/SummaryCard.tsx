import type { RunResult } from "../api";
import { affectedIndexes, changedFieldCount, reasonLine } from "../lib/results";
import { VerdictFlag } from "./VerdictFlag";

export function SummaryCard({ result }: { result: RunResult }) {
  return (
    <section className="summary" aria-label="Summary">
      <VerdictFlag verdict={result.verdict} />
      <h2>{reasonLine(result.summary)}</h2>
      <div className="nums">
        <div>
          <small>Sampled</small>
          <b>{result.summary.docs}</b>
        </div>
        <div>
          <small>Changed fields</small>
          <b>{changedFieldCount(result.diff)}</b>
        </div>
        <div>
          <small>Affected documents</small>
          <b>{affectedIndexes(result).length}</b>
        </div>
      </div>
    </section>
  );
}
