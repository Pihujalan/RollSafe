# Code-Zero log

A record of each task given to Code-Zero (powered by Claude) on RollSafe, newest last.

---

## 2026-12-12: Scaffold the RollSafe MERN monorepo

### Prompt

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

### How Code-Zero helped

- Confirmed the repo was empty (`master`, no commits).
- Treated the request as planned work because it adds config, two packages and several design choices. Wrote a plan and submitted it for approval in the CodeZero panel.
- Choices made in the plan, still open to change before approval:
  - Use `concurrently` for a Windows-safe `dev` script.
  - Load `.env` with Node 22's built-in loader instead of `dotenv`.
  - Add an extra `app.ts` and `middleware/errors.ts`.
  - Put a `.gitkeep` in each empty folder.
  - Return `details: null` on 500 errors.
  - Leave out ESLint and a Vite `/api` proxy.
- Planned checks: `npm install`, `npm run typecheck`, `npm run build`.

### Files created

- `C:\Users\Hp\.code0\plans\rollsafe-monorepo-scaffold.md`: the plan. It is outside the repo.
- No project files yet. They are created once the plan is approved.

### Outcome

Plan submitted with 4 tasks: root files, server package, client package, install & verify. It is waiting for human approval. Nothing is built or verified yet.

### What I verified myself

---

## 2026-12-12: Build the approved scaffold plan

### Prompt

No typed prompt: **Run all** was pressed on the approved plan in the CodeZero panel.

### How Code-Zero helped

- Built the four tasks in order: root files, server, client, install and verify.
- The run request said RollSafe was not checked out. It was, so the build went ahead in this folder.
- Added `@types/node` to the client, and used two simple placeholder icons instead of the official Vite and React logos.

### Files created

- `package.json`: workspaces and the `dev`, `build`, `typecheck` scripts.
- `package-lock.json`: exact dependency versions, written by `npm install`.
- `tsconfig.base.json`: shared strict TypeScript settings.
- `docker-compose.yml`: MongoDB 7 on port 27017 with a named volume.
- `.gitignore`: ignores `node_modules`, `dist`, `.env`, logs and TypeScript build info.
- `server/package.json`: server dependencies and scripts.
- `server/tsconfig.json`: server compiler settings.
- `server/.env.example`: sample `PORT` and `MONGO_URI`.
- `server/src/config.ts`: loads `.env` and validates the settings.
- `server/src/db.ts`: connects to and disconnects from MongoDB.
- `server/src/middleware/errors.ts`: the 404 and central error handlers.
- `server/src/app.ts`: builds the Express app and the health route.
- `server/src/index.ts`: connects to the database, starts the server, shuts down cleanly.
- `server/src/routes/.gitkeep`: keeps the empty routes folder.
- `server/src/models/.gitkeep`: keeps the empty models folder.
- `server/src/lib/.gitkeep`: keeps the empty lib folder.
- `client/package.json`: client dependencies and scripts.
- `client/index.html`: the page Vite serves.
- `client/vite.config.ts`: Vite with the React plugin.
- `client/tsconfig.json`: points to the two configs below.
- `client/tsconfig.app.json`: compiler settings for the app code.
- `client/tsconfig.node.json`: compiler settings for the Vite config.
- `client/src/main.tsx`: mounts React into the page.
- `client/src/App.tsx`: the default counter page.
- `client/src/App.css`: styles for that page.
- `client/src/index.css`: global styles.
- `client/src/vite-env.d.ts`: Vite type declarations.
- `client/public/vite.svg`: placeholder favicon and logo.
- `client/src/assets/react.svg`: placeholder React logo.

### Outcome

- `npm install`: succeeded, but reports 2 critical vulnerabilities, not yet investigated.
- `npm run typecheck`: both packages passed.
- `npm run build`: both packages built.
- Not tested: `npm run dev`, the endpoints, the MongoDB connection and Docker.
- Nothing is committed.

### What I verified myself

- I ran `npm run dev`; both the client (5173) and the server (4000) started.
- I saw "Connected to MongoDB" in the terminal.
- I ran `git check-ignore` and checked the commit file list: `server/.env` was not committed, only `.env.example`.

---

## 2026-12-13: Debug the MongoDB Atlas connection

### Prompt

> The SRV DNS lookup fails on this machine, so instead of adding DNS code, switch to Atlas's standard (non-SRV) connection string below. Set it as MONGO_URI in server/.env: take the username and password from the current MONGO_URI and put them as user:password@ right after "mongodb://", and add rollsafe as the database name between the "/" and the "?". Never print the password or the full string. Then start the server, call GET /api/health, confirm MongoDB connected, and stop the server.
> Then add an entry to docs/code0-log.md about debugging this Atlas connection: the error, how you traced it to Node querying 127.0.0.1 for the SRV record, and the fix. Leave out the password and connection string. Leave a heading "What I verified myself" with a blank line under it for me to fill in.
>
> [connection string left out]

### The error

With an SRV (`mongodb+srv://`) Atlas string, the server exited with code 1 before it started listening. Its output pointed to DNS.

### How it was traced

1. Looked up the records from Node: the SRV and TXT lookups both returned `ECONNREFUSED`.
2. Looked up the SRV record through Windows (`Resolve-DnsName`): it succeeded and returned 3 records, so the record itself was fine.
3. Asked Node which DNS server it uses (`dns.getServers()`): `127.0.0.1`, where the queries were refused. The Wi-Fi adapter is set to `8.8.8.8` and `8.8.4.4`.
4. Started the server once with Node pointed at those two servers, with no file changes: MongoDB connected and `/api/health` returned 200.

Node version: 24.16.0. Why Node picks up `127.0.0.1` on this machine was not established.

### The fix

Switched `MONGO_URI` in `server/.env` to Atlas's standard (non-SRV) string, which needs no SRV lookup. No DNS code was added. `server/.env` is ignored by git.

### The second error

After the switch, the DNS error was gone but the server still exited with code 1: the driver could not select a server. All three hosts resolved, but each rejected the TLS handshake with `tlsv1 alert internal error` (alert 80), before any password was sent.

**Cause:** the current IP address was not on the Atlas Network Access list.

**Fix:** added the current IP address to the access list in Atlas. No code or connection string change was needed.

The SRV test above had connected earlier, so the IP address probably changed in between. This was not checked.

### Outcome

**The connection works.** On retry with the standard connection string:

- MongoDB connected.
- `GET /api/health` returned `200 {"status":"ok"}`.
- The server was stopped afterwards.

### How Code-Zero helped

Ran the lookups and the connection tests without displaying the password, updated `server/.env`, and wrote this entry. The IP address was added to the access list by hand, not by Code-Zero.

### Files changed

- `server/.env`: new `MONGO_URI`.
- `docs/code0-log.md`: this entry.

### What I verified myself

- After the DNS fix, the connection failed with a TLS error. My IP had changed since the night before and wasn't on the Atlas access list. I added my current IP in Atlas and the server connected.
- I agreed with switching to the standard connection string instead of adding DNS code, because it needs no code change.

---

## 2026-12-13: Build the RollSafe core logic

### Prompt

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

Change requested before approval:

> One change to the plan: in checkDocs, don't report a value as "changed" when a string was only cast to a Date or ObjectId that represents the same value (same ISO time, same hex id). Still report other casts, like "42" to 42, and defaults. Add a test for it. Everything else is approved as planned.

### How Code-Zero helped

- Wrote a plan, added the requested change to it, and built it after approval.
- Had the PR Reviewer agent check the change, then fixed what it found:
  - Fields named like object or Mongoose internals (`toString`, `validate`) were skipped, crashed the check or hung it. They are now rejected.
  - Objects inside arrays of arrays were not validated. The check now uses Mongoose's async `validate()`, so `checkDocs` and `runCheck` return promises.
  - `default` on array items, and `required` on an inner array, were silently ignored. They are now rejected.
  - Objects in arrays now keep their `_id`, as Mongoose does by default, so real data is not reported as dropping it.

### Choices that affect results

- Documents that fail the new schema are left out of the rollback check.
- A required field inside an optional object is only enforced when the object is present.
- A date string is treated as the same value only if it is ISO 8601: a date, or a date-time with `Z` or an offset.

### Files changed

- `server/src/lib/spec.ts`, `specToSchema.ts`, `diff.ts`, `check.ts`: new.
- `server/src/lib/__tests__/check.test.ts`, `diff.test.ts`, `spec.test.ts`, `names.test.ts`: new.
- `server/tsconfig.build.json`: new, keeps tests out of the build.
- `server/package.json`: added `vitest` and the `test` script.
- `package.json`: added the `test` script.
- `package-lock.json`: updated by `npm install`.
- `server/src/lib/.gitkeep`: removed.
- `docs/code0-log.md`: this entry.

### Outcome

- `npm run test`: 58 of 58 tests passed.
- `npm run typecheck` and `npm run build`: passed for both packages.
- `npm install` reports 5 vulnerabilities (1 moderate, 4 critical), not yet investigated.
- Not done: routes and UI. Nothing was tried against real collection data, and nothing is committed.

### What I verified myself


---

## 2026-12-13: Upgrade Mongoose to 9 for the driver vulnerabilities

### Prompt

> npm audit --omit=dev reports critical vulnerabilities in the mongodb driver that mongoose depends on; the fix is mongoose 9.13.4 or later. Upgrade mongoose in the server package to the latest 9.x. Check its migration notes for anything that affects our code (validate(), strict mode, casting, sub-schemas, new mongoose.Mongoose(), connect options), and fix what breaks. Then run npm test, npm run typecheck, npm run build and npm audit --omit=dev, start the server, call GET /api/health to confirm MongoDB still connects, and stop it. Do not change any test's expected values to make it pass: if a test fails because Mongoose 9 behaves differently, stop and tell me which test and why. Tell me what changed in our code because of the upgrade. Add an entry for this task to docs/code0-log.md.

### How Code-Zero helped

- Confirmed the audit finding before changing anything.
- Read the Mongoose 9 migration guide and compared it with our code. The guide does not cover `validate()`, strict mode, `new mongoose.Mongoose()` or connect options, so those rest on the tests and the live start.
- Upgraded mongoose from 8.24.13 to 9.13.4 (mongodb driver 6.20.0 to 7.9.1).
- No source code or test needed changing.

### Files changed

- `server/package.json`: `mongoose` is now `^9.13.4`.
- `package-lock.json`: updated by `npm install`.
- `docs/code0-log.md`: this entry.

### Outcome

- `npm test`: 58 of 58 tests passed, none edited.
- `npm run typecheck` and `npm run build`: passed for both packages.
- `npm audit --omit=dev`: 0 vulnerabilities.
- Server: MongoDB connected, `GET /api/health` returned `200 {"status":"ok"}`, then it was stopped.
- A full `npm audit`, which includes development tools, still reports 3 vulnerabilities (1 moderate, 2 critical), not yet investigated.
- Not committed.

### What I verified myself


---

## 2026-12-13: Silence Mongoose's reserved-name warnings

### Prompt

> During npm test, Mongoose 9 prints "reserved schema pathname" warnings for field names like errors, isNew, init and get, shown before names.test. First confirm where they come from and whether names.test checks that documents with those field names still validate correctly. If it does, pass suppressReservedKeysWarning: true in specToSchema only, with a code comment saying why it is safe and which test covers it. If it does not, tell me before changing anything. Add a known-limitations line to the docs about user fields that share Mongoose's reserved names. Do not change any test's expected values. Run npm test and confirm the warnings are gone and 58 of 58 still pass. Add an entry to docs/code0-log.md with "What I verified myself" left blank.

### How Code-Zero helped

- Traced the warnings to Mongoose's `Schema.path()`, reached when `names.test` runs `specToSchema`.
- Confirmed `names.test` checks the printed names: a missing value and a bad value fail and a good value passes, at the top level, inside an object and inside an array of objects.
- Found that Mongoose also reserves `remove`, which the test did not try, and added it to the test's list of names.

### Files changed

- `server/src/lib/specToSchema.ts`: `suppressReservedKeysWarning: true`, with a comment.
- `server/src/lib/__tests__/names.test.ts`: added `remove` to the names tried. No expected value changed.
- `docs/known-limitations.md`: new.
- `docs/code0-log.md`: this entry.

### Outcome

- `npm test`: 58 of 58 tests passed, with no warnings.
- `npm run typecheck`: passed for both packages.
- Limit of the coverage: the test uses required number fields only, not other field types or rollback.
- Not committed.

### What I verified myself



