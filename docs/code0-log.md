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



