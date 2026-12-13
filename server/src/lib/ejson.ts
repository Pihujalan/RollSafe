import mongoose from "mongoose";
import { isoTime, isPlainObject, type Doc } from "./check.js";

// The bson package that ships with Mongoose.
const { EJSON } = mongoose.mongo.BSON;

/**
 * Below MongoDB's limit of 100, leaving room for the document that wraps the value.
 * It also keeps the recursive walks off the stack limit.
 */
export const MAX_DEPTH = 90;

/** Keys that Mongoose or BSON would silently drop, misread or fail to store. */
const BAD_KEYS = new Set(["__proto__", "constructor", "prototype", "_bsontype"]);

type Check = (value: unknown) => boolean;

const isText: Check = (value) => typeof value === "string";
const isInteger: Check = (value) =>
  typeof value === "string" && /^-?\d+$/.test(value) && Number.isSafeInteger(Number(value));
const isNumber: Check = (value) =>
  typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value));
const isDate: Check = (value) => {
  if (typeof value === "string") return isoTime(value) !== null;
  if (typeof value === "number") return Number.isSafeInteger(value);
  return isPlainObject(value) && Object.keys(value).join() === "$numberLong" && isInteger(value.$numberLong);
};

/**
 * The Extended JSON wrappers accepted. EJSON itself is lenient (it ignores extra keys
 * and reads "5abc" as 5), so each is checked before parsing.
 */
const WRAPPERS: Record<string, Check> = {
  $oid: (value) => typeof value === "string" && /^[0-9a-f]{24}$/i.test(value),
  $date: isDate,
  $numberInt: isInteger,
  $numberLong: isInteger,
  $numberDouble: isNumber,
  $numberDecimal: isText,
  $uuid: isText,
  $binary: isPlainObject,
  $timestamp: isPlainObject,
  $minKey: (value) => value === 1,
  $maxKey: (value) => value === 1,
};

export class InvalidDocumentError extends Error {
  constructor(
    readonly path: string,
    message: string,
  ) {
    super(message);
    this.name = "InvalidDocumentError";
  }
}

/** Turns Extended JSON documents (Atlas and Compass exports) into real dates, ids and so on. */
export function parseDocuments(raw: unknown[]): Doc[] {
  return raw.map((document, index) => parseDocument(document, `documents.${index}`));
}

/** True when the value nests no deeper than MAX_DEPTH. */
export function isWithinDepth(value: unknown, depth = 0): boolean {
  if (typeof value !== "object" || value === null) return true;
  if (depth >= MAX_DEPTH) return false;
  return Object.values(value).every((child) => isWithinDepth(child, depth + 1));
}

/** True for a key that cannot be stored as written. */
export function isBadKey(key: string): boolean {
  return BAD_KEYS.has(key) || key.includes("\0");
}

function parseDocument(raw: unknown, path: string): Doc {
  // Checked before parsing, which would otherwise recurse too far or set a prototype.
  if (!isWithinDepth(raw)) throw new InvalidDocumentError(path, "Document is nested too deeply");
  checkKeys(raw, path);

  const parsed = deserialize(raw, path);
  if (!isPlainObject(parsed)) throw new InvalidDocumentError(path, "Must be a JSON object");
  return parsed;
}

function checkKeys(value: unknown, path: string): void {
  if (Array.isArray(value)) {
    value.forEach((item, i) => checkKeys(item, `${path}.${i}`));
    return;
  }
  if (!isPlainObject(value)) return;

  const keys = Object.keys(value);
  if (keys.some((key) => key.startsWith("$"))) {
    checkWrapper(value, keys, path);
    return;
  }
  for (const key of keys) {
    if (isBadKey(key)) throw new InvalidDocumentError(`${path}.${key}`, `'${key}' is not allowed`);
    checkKeys(value[key], `${path}.${key}`);
  }
}

function checkWrapper(value: Doc, keys: string[], path: string): void {
  // The legacy binary form has two keys; every other wrapper has exactly one.
  if (keys.sort().join() === "$binary,$type") return;
  const [key] = keys;
  const isValid = keys.length === 1 && Object.hasOwn(WRAPPERS, key!) && WRAPPERS[key!]!(value[key!]);
  if (!isValid) {
    throw new InvalidDocumentError(path, `Unsupported or malformed Extended JSON '${key}'`);
  }
}

function deserialize(raw: unknown, path: string): unknown {
  if (typeof raw !== "object" || raw === null) return raw;
  try {
    const parsed: unknown = EJSON.deserialize(raw as Doc, { relaxed: true });
    checkDates(parsed, path);
    return parsed;
  } catch (error) {
    if (error instanceof InvalidDocumentError) throw error;
    const reason = error instanceof Error ? error.message : "unreadable value";
    throw new InvalidDocumentError(path, `Invalid Extended JSON: ${reason}`);
  }
}

/** A number outside the range of dates becomes an invalid Date without an error. */
function checkDates(value: unknown, path: string): void {
  if (value instanceof Date && Number.isNaN(value.getTime())) {
    throw new InvalidDocumentError(path, "Invalid date");
  }
  if (!Array.isArray(value) && !isPlainObject(value)) return;
  for (const [key, child] of Object.entries(value)) checkDates(child, `${path}.${key}`);
}
