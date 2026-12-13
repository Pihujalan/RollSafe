import { describe, expect, it } from "vitest";
import { assertTestDatabase } from "./testDatabase.js";

// Made-up connection strings. Nothing here connects.
describe("assertTestDatabase", () => {
  it.each([
    "mongodb://localhost:27017/rollsafe_test",
    "mongodb://user:secret@a.example:27017,b.example:27017/rollsafe_test?authSource=admin",
    "mongodb+srv://user:secret@cluster.example.net/rollsafe_test",
  ])("accepts a database ending in _test (%#)", (uri) => {
    expect(() => assertTestDatabase(uri)).not.toThrow();
  });

  it.each([
    "mongodb://user:secret@localhost:27017/rollsafe",
    "mongodb://user:secret@localhost:27017/rollsafe?appName=x_test",
    "mongodb://user:secret@localhost:27017/?authSource=admin",
    "mongodb://user:secret@host_test/rollsafe",
    "mongodb://user:secret@localhost:27017/rollsafe_test_old",
    "not a connection string_test",
  ])("throws without repeating the URI (%#)", (uri) => {
    expect(() => assertTestDatabase(uri)).toThrow("TEST_MONGO_URI");
    expect(() => assertTestDatabase(uri)).not.toThrow("secret");
  });
});
