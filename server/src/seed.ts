import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseDocuments } from "./lib/ejson.js";
import { SampleCollection } from "./models/SampleCollection.js";

/** Creates one sample collection. Returns false, changing nothing, if it already exists. */
async function seedCollection(name: string, description: string): Promise<boolean> {
  await SampleCollection.init();
  if (await SampleCollection.exists({ name })) return false;

  // server/samples, found from both src/ (tsx) and dist/ (node).
  const file = new URL(`../samples/${name}.json`, import.meta.url);
  const raw = JSON.parse(await readFile(file, "utf8")) as unknown[];
  await SampleCollection.create({
    name,
    description,
    documents: parseDocuments(raw),
  });
  return true;
}

export const seedUsers = () =>
  seedCollection("users", "Messy example users for trying out schema checks");

export const seedCleanUsers = () =>
  seedCollection("users-clean", "Tidy example users for the safe example");

async function main(): Promise<void> {
  // Imported here so that using seedUsers() does not require a .env file.
  const { connectDB, disconnectDB } = await import("./db.js");
  await connectDB();
  try {
    // "users" last, so that it is the newest and the New check page selects it first.
    for (const [name, seed] of [["users-clean", seedCleanUsers], ["users", seedUsers]] as const) {
      console.log((await seed()) ? `Created "${name}"` : `"${name}" already exists, left unchanged`);
    }
  } finally {
    await disconnectDB();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
