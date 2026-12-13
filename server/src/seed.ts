import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseDocuments } from "./lib/ejson.js";
import { SampleCollection } from "./models/SampleCollection.js";

const NAME = "users";

/** Creates the sample "users" collection. Returns false, changing nothing, if it already exists. */
export async function seedUsers(): Promise<boolean> {
  await SampleCollection.init();
  if (await SampleCollection.exists({ name: NAME })) return false;

  // server/samples, found from both src/ (tsx) and dist/ (node).
  const file = new URL("../samples/users.json", import.meta.url);
  const raw = JSON.parse(await readFile(file, "utf8")) as unknown[];
  await SampleCollection.create({
    name: NAME,
    description: "Messy example users for trying out schema checks",
    documents: parseDocuments(raw),
  });
  return true;
}

async function main(): Promise<void> {
  // Imported here so that using seedUsers() does not require a .env file.
  const { connectDB, disconnectDB } = await import("./db.js");
  await connectDB();
  try {
    const created = await seedUsers();
    console.log(created ? `Created "${NAME}"` : `"${NAME}" already exists, left unchanged`);
  } finally {
    await disconnectDB();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
