import { isBadKey } from "./ejson.js";
import type { FieldSpec, Spec } from "./spec.js";

/*
 * A request under 1 MB can still ask for billions of checks or copies, because every
 * spec field and default applies to every document and array item. These bound that.
 */
export const MAX_FIELDS = 200;
export const MAX_NAME_LENGTH = 100;
export const MAX_ENUM_VALUES = 1000;
/** All the "default" values of one spec, written as JSON. */
export const MAX_DEFAULT_CHARS = 1000;
/** Fields in the spec, times documents, objects and array items in the collection. */
export const MAX_CHECKS = 200_000;

interface Size {
  fields: number;
  defaultChars: number;
  longestName: number;
  longestEnum: number;
  badDefaultKey: boolean;
}

function hasBadKey(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  return Object.entries(value).some(([key, child]) => isBadKey(key) || hasBadKey(child));
}

export function specViolations(spec: Spec): string[] {
  const size = measure(spec);
  return [
    size.fields > MAX_FIELDS && `A spec can have at most ${MAX_FIELDS} fields`,
    size.longestName > MAX_NAME_LENGTH && `Field names are limited to ${MAX_NAME_LENGTH} characters`,
    size.longestEnum > MAX_ENUM_VALUES && `'enum' is limited to ${MAX_ENUM_VALUES} values`,
    size.defaultChars > MAX_DEFAULT_CHARS &&
      `All 'default' values together are limited to ${MAX_DEFAULT_CHARS} characters`,
    size.badDefaultKey && "A 'default' value contains a key that cannot be stored",
  ].filter((message) => message !== false);
}

export function isTooMuchWork(oldSpec: Spec, newSpec: Spec, documents: unknown[]): boolean {
  const fields = Math.max(measure(oldSpec).fields, measure(newSpec).fields);
  return fields * countContainers(documents) > MAX_CHECKS;
}

function measure(spec: Spec): Size {
  const size: Size = {
    fields: 0,
    defaultChars: 0,
    longestName: 0,
    longestEnum: 0,
    badDefaultKey: false,
  };
  const visit = (field: FieldSpec) => {
    size.badDefaultKey ||= hasBadKey(field.default);
    size.defaultChars += field.default === undefined ? 0 : JSON.stringify(field.default).length;
    size.longestEnum = Math.max(size.longestEnum, field.enum?.length ?? 0);
    if (field.of) visit(field.of);
    if (field.fields) visitAll(field.fields);
  };
  const visitAll = (fields: Record<string, FieldSpec>) => {
    for (const [name, field] of Object.entries(fields)) {
      size.fields += 1;
      size.longestName = Math.max(size.longestName, name.length);
      visit(field);
    }
  };
  visitAll(spec.fields);
  return size;
}

/** Every array item, plus every object that is not itself an array item. */
function countContainers(value: unknown): number {
  if (Array.isArray(value)) {
    return value.reduce<number>((total, item) => total + Math.max(1, countContainers(item)), 0);
  }
  if (typeof value !== "object" || value === null) return 0;
  const inside = Object.values(value).reduce<number>(
    (total, child) => total + countContainers(child),
    0,
  );
  const isObject = Object.getPrototypeOf(value) === Object.prototype;
  return isObject ? 1 + inside : inside;
}
