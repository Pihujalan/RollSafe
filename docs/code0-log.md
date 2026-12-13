# Code0 log

Tasks done with the Code0 VS Code extension (powered by Claude) on RollSafe, oldest first. Code0's allowance ran out around 12:36 AM IST on 14 December; later work is not logged here.

---

## 2026-12-12: Scaffold the MERN monorepo

<details>
<summary>Prompt</summary>

> Set up a TypeScript MERN project called RollSafe as an npm workspaces monorepo with two packages: server and client.
>
> Server: Node 22, Express 5, Mongoose, zod for validation, tsx for dev. Add:
> - src/config.ts that reads PORT and MONGO_URI from .env, with a .env.example
> - src/db.ts that connects to MongoDB
> - GET /api/health returning { status: "ok" }
> - a central error handler that returns JSON { error, details } for zod validation errors, Mongoose CastError, bad JSON bodies, unknown routes (404) and anything else (500)
> - folders src/routes, src/models, src/lib, all empty for now
>
> Client: React 19 + Vite + TypeScript, just the default page for now.
>
> Root: docker-compose.yml with a mongo:7 service on 27017, a .gitignore (node_modules, dist, .env), and scripts dev, build, typecheck that work on Windows.
>
> Do not add any features yet. Explain each file you create in one line.

</details>

**How Code0 helped**

- Planned the work first. After the plan was approved (**Run all** in the Code0 panel), built the root, server and client packages.
- Chose `concurrently` for a Windows-safe `dev` script and Node's built-in `.env` loader instead of `dotenv`.

**Outcome**

- Type-check and build passed for both packages.
- Code0 did not test `npm run dev`, the endpoints, the MongoDB connection or Docker.
- `npm install` reported 2 critical vulnerabilities, not yet investigated at that point.

### What I verified myself

- I ran `npm run dev`; both the client (5173) and the server (4000) started.
- I saw "Connected to MongoDB" in the terminal.
- I ran `git check-ignore` and checked the commit file list: `server/.env` was not committed, only `.env.example`.

---

## 2026-12-13: Debug the MongoDB Atlas connection

<details>
<summary>Prompt</summary>

> The SRV DNS lookup fails on this machine, so instead of adding DNS code, switch to Atlas's standard (non-SRV) connection string below. Set it as MONGO_URI in server/.env: take the username and password from the current MONGO_URI and put them as user:password@ right after "mongodb://", and add rollsafe as the database name between the "/" and the "?". Never print the password or the full string. Then start the server, call GET /api/health, confirm MongoDB connected, and stop the server.
> Then add an entry to docs/code0-log.md about debugging this Atlas connection: the error, how you traced it to Node querying 127.0.0.1 for the SRV record, and the fix. Leave out the password and connection string. Leave a heading "What I verified myself" with a blank line under it for me to fill in.
>
> [connection string left out]

</details>

**How Code0 helped**

- **First error:** with an `mongodb+srv://` string the server exited before listening. Node's SRV and TXT lookups returned `ECONNREFUSED`, while the same SRV lookup through Windows succeeded. Node was querying `127.0.0.1` for DNS. Pointing it at the adapter's DNS servers, as a one-off test, connected. Why Node picks up `127.0.0.1` on this machine was not established.
- **Fix:** switched `MONGO_URI` to Atlas's standard (non-SRV) string. No DNS code was added.
- **Second error:** every host then rejected the TLS handshake (alert 80). The current IP address was not on the Atlas access list; it was added by hand, not by Code0.

**Outcome**

MongoDB connected and `GET /api/health` returned 200.

### What I verified myself

- After the DNS fix, the connection failed with a TLS error. My IP had changed since the night before and wasn't on the Atlas access list. I added my current IP in Atlas and the server connected.
- I agreed with switching to the standard connection string instead of adding DNS code, because it needs no code change.

---

## 2026-12-13: Build the core schema check

<details>
<summary>Prompt</summary>

> Build the core logic of RollSafe in server/src/lib. No routes or UI yet.
>
> RollSafe checks whether a Mongoose schema change is safe for the data already in a collection, in both directions.
>
> 1. src/lib/spec.ts: a zod schema for a "field spec", the JSON format users paste instead of Mongoose code. A spec is { fields: { [name]: FieldSpec } } where FieldSpec has:
>    type: "string" | "number" | "boolean" | "date" | "objectId" | "array" | "object"
>    optional: required (boolean), default (any), enum (array), min, max, minLength, maxLength
>    for "array": of (a FieldSpec for the items); for "object": fields (nested FieldSpecs).
>    Export the TypeScript types inferred from it.
>
> 2. src/lib/specToSchema.ts: turn a spec into a real Mongoose Schema (strict mode on). Use Mongoose's own validators, don't write a custom validator.
>
> 3. src/lib/diff.ts: diffSpecs(oldSpec, newSpec) returns a list of changes with path, kind (added, removed, typeChanged, requiredAdded, requiredRemoved, enumNarrowed, enumWidened, limitTightened, limitLoosened, defaultChanged) and a risk level (safe, warn, danger). Handle nested paths like "address.city".
>
> 4. src/lib/check.ts:
>    checkDocs(spec, docs) validates each document with Mongoose without writing to any database. For each doc report:
>      - errors: Mongoose validation or cast errors (path, kind, message)
>      - dropped: fields that strict mode would silently remove
>      - changed: fields whose value Mongoose would cast or fill with a default (path, before, after)
>    runCheck(oldSpec, newSpec, docs) returns:
>      - diff: diffSpecs result
>      - forward: checkDocs(newSpec, docs), meaning "do existing documents survive the new schema?"
>      - rollback: take each doc as the new schema would save it (casts and defaults applied), then checkDocs(oldSpec, thoseDocs), meaning "if we roll back the code, does data written by the new version still work?"
>      - summary counts and a verdict: "block" if any forward or rollback errors, "warn" if any dropped/changed values or danger-level diff items, otherwise "safe".
>    Cap docs at 500 and return a clear error if there are more.
>
> 5. Tests with vitest in server/src/lib/__tests__, covering at least:
>    - adding a required field with no default: forward fails
>    - the same field with a default: forward passes, value shows as changed
>    - narrowing an enum when some docs use the removed value: forward fails on exactly those docs
>    - changing a string field to number where some docs hold "abc": forward cast error on those docs
>    - adding a new field: rollback reports it as dropped by the old schema
>    - removing a field: forward reports it as dropped
>    - nested path change inside an object field
>    - invalid spec JSON is rejected by the zod schema
>    Add "test" scripts to server and root package.json.
>
> Keep functions small and typed. Explain in a few lines why each result kind (errors, dropped, changed) matters to someone about to deploy.
> After finishing, append an entry to docs/code0-log.md with: the date, the task, the prompt I gave you, how you helped, the files you changed, and the final outcome. Leave a heading "What I verified myself" with a blank line under it for me to fill in.

</details>

<details>
<summary>Change requested to the plan</summary>

> One change to the plan: in checkDocs, don't report a value as "changed" when a string was only cast to a Date or ObjectId that represents the same value (same ISO time, same hex id). Still report other casts, like "42" to 42, and defaults. Add a test for it. Everything else is approved as planned.

</details>

**How Code0 helped**

- Planned, then built the spec format, spec-to-Mongoose conversion, schema diff and two-way document check.
- Its PR Reviewer agent found problems, which were fixed: field names such as `toString` or `validate` skipped, crashed or hung the check; objects inside nested arrays were not validated; some ignored options were accepted; objects in arrays lost their `_id`.
- Decisions: documents that fail forward are left out of the rollback check; a required field inside an optional object applies only when the object is present; date strings count as unchanged only if ISO 8601.

**Outcome**

58 of 58 tests, type-check and build passed. Nothing was tried against real collection data.

### What I verified myself

- I asked about Code0's design choices, then read and approved its plan.
- I watched the test run finish with 58/58 passing.
- I ran `npm audit --omit=dev` and found 2 critical issues in the `mongodb` driver, which comes in through Mongoose.

---

## 2026-12-13: Upgrade to Mongoose 9 to fix critical vulnerabilities

<details>
<summary>Prompt</summary>

> npm audit --omit=dev reports critical vulnerabilities in the mongodb driver that mongoose depends on; the fix is mongoose 9.13.4 or later. Upgrade mongoose in the server package to the latest 9.x. Check its migration notes for anything that affects our code (validate(), strict mode, casting, sub-schemas, new mongoose.Mongoose(), connect options), and fix what breaks. Then run npm test, npm run typecheck, npm run build and npm audit --omit=dev, start the server, call GET /api/health to confirm MongoDB still connects, and stop it. Do not change any test's expected values to make it pass: if a test fails because Mongoose 9 behaves differently, stop and tell me which test and why. Tell me what changed in our code because of the upgrade. Add an entry for this task to docs/code0-log.md.

</details>

**How Code0 helped**

- Confirmed the audit finding, checked the Mongoose 9 migration guide against the code and upgraded from 8.24.13 to 9.13.4. No source code or test needed changing.
- The guide does not cover `validate()`, strict mode or connect options, so those rest on the tests and a live start.

**Outcome**

58 of 58 tests passed, none edited. `npm audit --omit=dev`: 0 vulnerabilities; 3 development-only findings remained. The server connected to MongoDB.

### What I verified myself

- I ran `npm test` myself (58/58) and spotted Mongoose reserved-name warnings that the summary didn't mention.

---

## 2026-12-13: Silence Mongoose's reserved-name warnings

<details>
<summary>Prompt</summary>

> During npm test, Mongoose 9 prints "reserved schema pathname" warnings for field names like errors, isNew, init and get, shown before names.test. First confirm where they come from and whether names.test checks that documents with those field names still validate correctly. If it does, pass suppressReservedKeysWarning: true in specToSchema only, with a code comment saying why it is safe and which test covers it. If it does not, tell me before changing anything. Add a known-limitations line to the docs about user fields that share Mongoose's reserved names. Do not change any test's expected values. Run npm test and confirm the warnings are gone and 58 of 58 still pass. Add an entry to docs/code0-log.md with "What I verified myself" left blank.

</details>

**How Code0 helped**

- Traced the warnings to `Schema.path()`, confirmed the tests show those field names still validate, then suppressed the warning in one place with a comment.
- Found one more reserved name, `remove`, and added it to the test.

**Outcome**

58 of 58 tests passed with no warnings. The coverage uses required number fields only, not other types or rollback.

### What I verified myself


---

## 2026-12-13: Build the REST API

<details>
<summary>Prompt</summary>

> Add the RollSafe API on top of server/src/lib. Use the existing central error handler for every error. Note that checkDocs and runCheck are async, so await them.
>
> Models in src/models:
> - SampleCollection: name (unique, 2-60 chars), description (optional), documents (array of plain objects, 1-500 items), timestamps.
> - Run: collectionId (ref), oldSpec, newSpec, result (the runCheck output), verdict, timestamps. Index on collectionId + createdAt.
>
> Routes in src/routes, every body and :id validated with zod:
> - POST /api/collections, GET /api/collections (without the documents array, with a count instead), GET /api/collections/:id, DELETE /api/collections/:id (also deletes its runs)
> - POST /api/runs { collectionId, oldSpec, newSpec }: validate both specs, load the collection, call runCheck, save and return the Run
> - GET /api/runs?collectionId=..., newest first, limit 50; GET /api/runs/:id
> Return 404 for missing ids, 400 with details for bad input, 409 for duplicate collection names, 413 for bodies over 1 MB.
>
> When a collection is created, parse its documents as MongoDB Extended JSON using EJSON from the bson package that already comes with mongoose (no new dependency), so Atlas and Compass exports with {"$oid": ...} and {"$date": ...} values work.
>
> Add server/src/seed.ts and an npm script "seed" that creates a "users" sample collection of about 30 realistic but messy documents (some missing fields, some numbers stored as strings, one unexpected role value), plus example old/new specs in server/samples/ that show a dangerous change.
>
> Integration tests with vitest + supertest + mongodb-memory-server for: create collection, duplicate name, bad id, an Extended JSON upload, run a safe change, run a blocking change, list runs. Do not change any existing test's expected values.
>
> At the end, run the full npm audit (including dev tools) and tell me what each vulnerability is and whether a non-breaking fix exists. Do not run npm audit fix --force.
>
> After finishing, append an entry to docs/code0-log.md with: the date, the task, the prompt I gave you, how you helped, the files you changed, and the final outcome. Leave a heading "What I verified myself" with a blank line under it for me to fill in.

</details>

<details>
<summary>Change requested to the plan</summary>

> One change: GET /api/runs should leave out the full result and return only _id, collectionId, verdict, result.summary and timestamps. GET /api/runs/:id still returns the whole run. Also add the 16 MB run-result limit to docs/known-limitations.md.

</details>

<details>
<summary>Follow-up after the tests were blocked</summary>

> Don't try MongoDB 7, Docker or Community Server. Keep mongodb-memory-server as the default, since it will run in CI on Linux. Add one switch: if TEST_MONGO_URI is set, the integration tests connect to it instead of starting mongodb-memory-server. Add a guard that throws before connecting unless the database name in that URI ends with _test, so the tests can never drop collections in the real rollsafe database, and a test for that guard. On my machine, add TEST_MONGO_URI to server/.env using the same Atlas connection as MONGO_URI but with the database rollsafe_test. Never print or log either URI. Raise test timeouts if Atlas is slow. Then run the integration tests and finish the remaining tasks from the plan: the audit report, the 16 MB limitation line, the log entry and the reviewer checks.

</details>

**How Code0 helped**

- Planned, then built the models, routes, Extended JSON upload, seed data and integration tests.
- Stopped to ask when Windows Smart App Control blocked the in-memory MongoDB binary, then added the `TEST_MONGO_URI` switch and its safety guard.
- Its Security Reviewer and PR Reviewer agents found problems, which were fixed: small requests could exhaust server memory (size limits added); some Extended JSON was silently altered (now rejected); some bad input returned 500.

**Outcome**

119 of 119 tests passed against Atlas; type-check and build passed. The in-memory test path had not yet run successfully, and `npm run seed` was not run. `npm audit` showed 6 development-only findings (5 critical, 1 moderate). Code0 reported that `npm audit fix` covered part of them, which the next entry corrects.

### What I verified myself

- In Atlas Data Explorer, I saw the 1 seeded document in `rollsafe.samplecollections`.
- In the browser, `/api/collections/abc` returned 400 "Validation failed" (it needs a 24-character hex id), and `/api/collections/507f1f77bcf86cd799439011` returned 404 Not Found.

---

## 2026-12-13: Apply the audit fix and record limitations

<details>
<summary>Prompt</summary>

> Run npm audit fix without --force, then npm test, npm run typecheck and npm run build. Leave Vitest 5 for later. Add to docs/known-limitations.md: the remaining dev-only audit findings that need Vitest 5 (not shipped to production), that an ObjectId and the same id as text look identical in a saved result, and that deleting a collection while a run is being created can leave that run behind. Add a log entry with "What I verified myself" left blank.

</details>

**How Code0 helped**

- Ran `npm audit fix` without `--force`, checked why it fixed nothing and **corrected its own previous claim**: the remaining findings all need major upgrades.
- Recorded them and two other limitations in [known-limitations.md](known-limitations.md).

**Outcome**

6 development-only findings remained; 0 in production dependencies. 119 of 119 tests, type-check and build passed.

### What I verified myself


---

## 2026-12-14: Build the React client

<details>
<summary>Prompt</summary>

> Build the RollSafe React client in client/ using react-router and plain CSS, no UI library. Use design/rollsafe-mock.html as the visual reference: copy its look (colours, fonts, white header with green accent, summary card, panels, field map, document fingerprint grid, Forward/Rollback switch, tabs, tables, dialog), but not its JavaScript or fake data. Wire everything to our real API and types.
>
> Pages:
> 1. Collections (/): list from GET /api/collections with name, description and document count, plus a search box. An "Add collection" form: name, description, and a textarea or .json file upload for the documents array (Extended JSON allowed). Show the API's error details inline.
> 2. New check (/check): pick a collection, two side-by-side textareas for the old and new spec in our real spec format ({"fields": {...}}), a "Load example" button that fills them from server/samples, a live valid-JSON indicator, and a Run button disabled while running. On success, go to the result page.
> 3. Result (/runs/:id): from GET /api/runs/:id. A full-width summary card: verdict flag (safe/warn/block), a one-line reason built from the real summary, and counts for documents sampled, changed fields and affected documents. Do not build the mock's dark flowing-lines panel. Then the Forward/Rollback switch and two panels: the Field map (built from the real diff: added, removed, type change, unchanged, with risk colours; clicking a field opens the dialog with how many documents it affects) and the Document fingerprint (one cell per document from the real results, usable for up to 500 documents, rollback-skipped shown as skipped; hover shows a one-line reason, click opens the dialog with that document's errors, dropped fields and changed values). In the document dialog, also show that document's original JSON (from GET /api/collections/:id), with dropped fields struck through in red and changed values shown as old → new next to the field. Below the panels, tabs for Schema diff, Document errors, Dropped fields and Changed values. Add a "Copy report" button that copies a short Markdown summary (verdict, counts, the top 5 schema diff items with risk, and the first 3 affected documents with their reason) for pasting into a pull request comment.
> 4. History (/history): runs from GET /api/runs, newest first, filterable by collection, showing collection, verdict, forward and rollback counts from the summary, and a link to the result.
>
> Put all fetch calls in client/src/api.ts with typed responses, read the base URL from VITE_API_URL, and use the Vite dev proxy for /api. Every page needs loading, empty and error states, and must work on a phone-width screen. Remove the mock's "synthetic data" footer. Run typecheck and build. Then append an entry to docs/code0-log.md with the date, the task, the prompt, how you helped, the files you changed and the outcome, with a "What I verified myself" heading left blank.

</details>

**How Code0 helped**

- Planned, then built the four pages from the design mock, wired to the real API and types.
- Its PR Reviewer agent asked for two fixes, both made: the field dialog showed 0 affected documents for a field inside a dropped parent, and the rollback view did not show fields already dropped. Several smaller issues were fixed too.
- Left as is: focus is lost after going from the field dialog to a document.
- Decisions: the copied report never includes document values; History merges one request per collection.

**Outcome**

Type-check and build passed; 119 server and 12 client tests passed. **Not tried in a browser** at this point, and the fixes made after the review were not reviewed again.

### What I verified myself

- I reviewed and approved the plan. I kept History merging one request per collection, because making `collectionId` optional would have meant editing a test that expects 400.
- The copied report leaves out document values, so it can't publish sample data. Types are shared with `import type`, so client and server can't drift.
- I ran the example check in the browser: BLOCK, 30/30 documents failing, 3 changed fields.
- I clicked through the document dialogs (#1, #30), the rollback view, the rollback dialog (#28, skipped with a reason), History and the errors table.
