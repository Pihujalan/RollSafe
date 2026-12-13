import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";

const SUFFIX = "_test";

/**
 * TEST_MONGO_URI from the environment or server/.env, if set. Only that one key
 * is read from the file, so the tests never see MONGO_URI.
 */
function testMongoUri(): string | undefined {
  const envFile = new URL("../../.env", import.meta.url);
  const fromFile = existsSync(envFile)
    ? parseEnv(readFileSync(envFile, "utf8")).TEST_MONGO_URI
    : undefined;
  return (process.env.TEST_MONGO_URI ?? fromFile) || undefined;
}

/**
 * The tests delete data, so refuse any database whose name does not end in "_test".
 * The messages never include the URI, which holds a password.
 */
export function assertTestDatabase(uri: string): void {
  let name: string;
  try {
    // The driver's own parser. Constructing a client does not connect.
    name = new mongoose.mongo.MongoClient(uri).options.dbName;
  } catch {
    throw new Error("TEST_MONGO_URI is not a valid MongoDB connection string");
  }
  if (!name.endsWith(SUFFIX)) {
    throw new Error(`Refusing to run: the TEST_MONGO_URI database name must end with ${SUFFIX}`);
  }
}

/** Connects to TEST_MONGO_URI if set, otherwise to a new in-memory server. Returns a cleanup. */
export async function connectTestDatabase(): Promise<() => Promise<void>> {
  const uri = testMongoUri();
  if (uri === undefined) {
    const server = await MongoMemoryServer.create();
    await mongoose.connect(server.getUri());
    return async () => {
      await mongoose.disconnect();
      await server.stop();
    };
  }

  assertTestDatabase(uri);
  try {
    await mongoose.connect(uri);
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown error";
    throw new Error(`Could not connect to TEST_MONGO_URI (${reason})`);
  }
  return () => mongoose.disconnect();
}
