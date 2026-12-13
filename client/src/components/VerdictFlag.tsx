import type { Verdict } from "../api";
import { VERDICT_LABEL } from "../lib/results";

export function VerdictFlag({ verdict }: { verdict: Verdict }) {
  return <span className={`flag ${verdict}`}>{VERDICT_LABEL[verdict]}</span>;
}
