import { isDeepStrictEqual } from "node:util";
import mongoose from "mongoose";
import { diffSpecs, type Change, type Risk } from "./diff.js";
import type { FieldSpec, Spec } from "./spec.js";
import { specToSchema } from "./specToSchema.js";

export const MAX_DOCS = 500;

export class TooManyDocsError extends Error {
  readonly limit = MAX_DOCS;

  constructor(readonly count: number) {
    super(`Too many documents: received ${count}, the limit is ${MAX_DOCS}.`);
    this.name = "TooManyDocsError";
  }
}

export type Doc = Record<string, unknown>;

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

export interface RunResult {
  diff: Change[];
  forward: DocResult[];
  rollback: DocResult[];
  /** Documents that fail forward, so the new version could never have saved them. */
  rollbackSkipped: number[];
  summary: { docs: number; diff: Record<Risk, number>; forward: Counts; rollback: Counts };
  verdict: "block" | "warn" | "safe";
}

/** Validates each document against the spec in memory. Nothing is read from or written to a database. */
export async function checkDocs(spec: Spec, docs: Doc[]): Promise<DocResult[]> {
  assertWithinLimit(docs);
  const inspect = inspector(spec);
  const inspected = await Promise.all(docs.map((doc, index) => inspect(doc, index)));
  return inspected.map(({ result }) => result);
}

export async function runCheck(oldSpec: Spec, newSpec: Spec, docs: Doc[]): Promise<RunResult> {
  assertWithinLimit(docs);
  const inspectNew = inspector(newSpec);
  const inspectOld = inspector(oldSpec);

  const inspected = await Promise.all(docs.map((doc, index) => inspectNew(doc, index)));
  const forward = inspected.map(({ result }) => result);
  const rollbackSkipped = forward.filter(hasErrors).map(({ index }) => index);
  const reinspected = await Promise.all(
    inspected
      .filter(({ result }) => !hasErrors(result))
      .map(({ saved, result }) => inspectOld(saved, result.index)),
  );
  const rollback = reinspected.map(({ result }) => result);

  const diff = diffSpecs(oldSpec, newSpec);
  const summary = {
    docs: docs.length,
    diff: countRisks(diff),
    forward: countDocs(forward),
    rollback: countDocs(rollback),
  };
  return { diff, forward, rollback, rollbackSkipped, summary, verdict: verdictFor(summary) };
}

function assertWithinLimit(docs: Doc[]): void {
  if (docs.length > MAX_DOCS) throw new TooManyDocsError(docs.length);
}

function inspector(spec: Spec) {
  // A private instance that is never connected, so the model cannot reach a database.
  const Model = new mongoose.Mongoose().model("RollSafeCheck", specToSchema(spec));
  const generatedIds = generatedIdPaths(spec);

  return async (doc: Doc, index: number): Promise<{ saved: Doc; result: DocResult }> => {
    if (!isPlainObject(doc)) return { saved: {}, result: notADocument(index) };

    const hydrated = new Model(doc);
    const failures = await validationFailures(hydrated);
    const saved = hydrated.toObject({
      depopulate: true,
      getters: false,
      virtuals: false,
      minimize: false,
      transform: false,
    }) as Doc;

    const comparison: Comparison = {
      errorPaths: withParents(failures.map(([path]) => path)),
      castPaths: withParents(
        failures.filter(([, error]) => error.name === "CastError").map(([path]) => path),
      ),
      generatedIds,
      dropped: [],
      changed: [],
    };
    compareObjects(doc, saved, "", comparison);

    const { dropped, changed } = comparison;
    return { saved, result: { index, errors: toFieldErrors(failures), dropped, changed } };
  };
}

function notADocument(index: number): DocResult {
  const error = { path: "", kind: "document", message: "Each document must be a JSON object." };
  return { index, errors: [error], dropped: [], changed: [] };
}

// Mongoose's types omit that a nested path can also fail with a "ValidationError".
type Failure = [path: string, error: { name: string; kind?: string; message: string }];

// validate(), not validateSync(): only the async one checks objects inside nested arrays, as save() does.
async function validationFailures(document: { validate(): Promise<unknown> }): Promise<Failure[]> {
  try {
    await document.validate();
    return [];
  } catch (error) {
    if (!(error instanceof mongoose.Error.ValidationError)) throw error;
    return Object.entries(error.errors);
  }
}

/** Where Mongoose adds an `_id` the spec did not declare: the document and objects in arrays. */
function generatedIdPaths(spec: Spec): Set<string> {
  const paths = new Set<string>();
  const addUnlessDeclared = (fields: Record<string, FieldSpec>, prefix: string) => {
    if (!Object.hasOwn(fields, "_id")) paths.add(`${prefix}_id`);
  };
  const walk = (field: FieldSpec, path: string, inArray: boolean) => {
    if (field.of) walk(field.of, `${path}.*`, true);
    if (!field.fields) return;
    if (inArray) addUnlessDeclared(field.fields, `${path}.`);
    for (const [name, child] of Object.entries(field.fields)) walk(child, `${path}.${name}`, false);
  };

  addUnlessDeclared(spec.fields, "");
  for (const [name, field] of Object.entries(spec.fields)) walk(field, name, false);
  return paths;
}

function toFieldErrors(failures: Failure[]): FieldError[] {
  const parents = new Set(failures.flatMap(([path]) => parentsOf(path)));
  return (
    failures
      // Mongoose also reports the parent of a failing nested field; keep only the field itself.
      .filter(([path, error]) => error.name !== "ValidationError" || !parents.has(path))
      .map(([path, error]) => ({ path, kind: error.kind ?? error.name, message: error.message }))
  );
}

interface Comparison {
  /** Paths with an error, and every parent of those paths. */
  errorPaths: Set<string>;
  castPaths: Set<string>;
  generatedIds: Set<string>;
  dropped: string[];
  changed: FieldChange[];
}

function compareObjects(before: Doc, after: Doc, prefix: string, out: Comparison): void {
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const path = prefix + key;
    const wasGiven = Object.hasOwn(before, key) && before[key] !== undefined;
    const isKept = Object.hasOwn(after, key) && after[key] !== undefined;
    if (wasGiven && isKept) {
      compareValues(before[key], after[key], path, out);
    } else if (wasGiven) {
      if (!isExplained(path, undefined, out)) out.dropped.push(path);
    } else if (isKept && !out.generatedIds.has(path.replace(/\.\d+(?=\.)/g, ".*"))) {
      out.changed.push({ path, before: undefined, after: after[key] });
    }
  }
}

function compareValues(before: unknown, after: unknown, path: string, out: Comparison): void {
  if (isPlainObject(before) && isPlainObject(after)) {
    compareObjects(before, after, `${path}.`, out);
  } else if (Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
    before.forEach((item, i) => compareValues(item, after[i], `${path}.${i}`, out));
  } else if (!isSameValue(before, after) && !isExplained(path, after, out)) {
    out.changed.push({ path, before, after });
  }
}

/** A difference caused by a failed cast is already in `errors`, so it is not reported twice. */
function isExplained(path: string, after: unknown, out: Comparison): boolean {
  return out.castPaths.has(path) || (after === undefined && out.errorPaths.has(path));
}

/** "a.b.c" gives "a" and "a.b". */
function parentsOf(path: string): string[] {
  const parts = path.split(".");
  return parts.slice(1).map((_part, i) => parts.slice(0, i + 1).join("."));
}

function withParents(paths: string[]): Set<string> {
  return new Set(paths.flatMap((path) => [...parentsOf(path), path]));
}

function isSameValue(before: unknown, after: unknown): boolean {
  if (after instanceof mongoose.Types.ObjectId) {
    if (before instanceof mongoose.Types.ObjectId) return after.equals(before);
    // A 24-character hex string holding the same id.
    return typeof before === "string" && before.toLowerCase() === after.toHexString();
  }
  if (after instanceof Date) {
    if (before instanceof Date) return before.getTime() === after.getTime();
    return typeof before === "string" && isoTime(before) === after.getTime();
  }
  return isDeepStrictEqual(before, after);
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2}))?$/;

/**
 * The instant an ISO 8601 string names, or null. A time without a zone is not
 * accepted, because its meaning depends on the machine that reads it.
 */
export function isoTime(value: string): number | null {
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  // Date.parse rolls 30 February over into March, so check the day exists.
  if (day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

export function isPlainObject(value: unknown): value is Doc {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasErrors(result: DocResult): boolean {
  return result.errors.length > 0;
}

function countDocs(results: DocResult[]): Counts {
  return {
    errors: results.filter(hasErrors).length,
    dropped: results.filter((result) => result.dropped.length > 0).length,
    changed: results.filter((result) => result.changed.length > 0).length,
  };
}

function countRisks(diff: Change[]): Record<Risk, number> {
  const count = (risk: Risk) => diff.filter((item) => item.risk === risk).length;
  return { safe: count("safe"), warn: count("warn"), danger: count("danger") };
}

function verdictFor({ diff, forward, rollback }: RunResult["summary"]): RunResult["verdict"] {
  if (forward.errors > 0 || rollback.errors > 0) return "block";
  const rewritten = [forward, rollback].some((counts) => counts.dropped > 0 || counts.changed > 0);
  return rewritten || diff.danger > 0 ? "warn" : "safe";
}
