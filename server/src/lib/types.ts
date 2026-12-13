// The shapes of a check result, as the API returns them.
// The client imports this file for its types, so it must not import anything.

export type ChangeKind =
  | "added"
  | "removed"
  | "typeChanged"
  | "requiredAdded"
  | "requiredRemoved"
  | "enumNarrowed"
  | "enumWidened"
  | "limitTightened"
  | "limitLoosened"
  | "defaultChanged";

export type Risk = "safe" | "warn" | "danger";

export interface Change {
  path: string;
  kind: ChangeKind;
  risk: Risk;
}

export interface FieldError {
  path: string;
  kind: string;
  message: string;
}

export interface FieldChange {
  path: string;
  before: unknown;
  after: unknown;
}

export interface DocResult {
  /** Position of the document in the input array. */
  index: number;
  /** The deploy would break: this document cannot be validated or saved. */
  errors: FieldError[];
  /** Silent data loss: strict mode removes these without any error. */
  dropped: string[];
  /** Silent data rewrite: the value written differs from the value supplied. */
  changed: FieldChange[];
}

export interface Counts {
  /** Number of documents with at least one error, dropped field or changed value. */
  errors: number;
  dropped: number;
  changed: number;
}

export type Verdict = "block" | "warn" | "safe";

export interface RunSummary {
  docs: number;
  diff: Record<Risk, number>;
  forward: Counts;
  rollback: Counts;
}

export interface RunResult {
  diff: Change[];
  forward: DocResult[];
  rollback: DocResult[];
  /** Documents that fail forward, so the new version could never have saved them. */
  rollbackSkipped: number[];
  summary: RunSummary;
  verdict: Verdict;
}
