[![CI](https://github.com/Pihujalan/RollSafe/actions/workflows/ci.yml/badge.svg)](https://github.com/Pihujalan/RollSafe/actions/workflows/ci.yml)

# RollSafe

RollSafe checks whether a Mongoose schema change is safe for the data you already have, **before you deploy it**, and whether you can still roll back afterwards.

**Live app (Azure):** https://rollsafe-pihu-hhd3a3dsgda5ddba.centralindia-01.azurewebsites.net

**Contents:** [The problem](#the-problem) · [What it does](#what-it-does) · [Features](#features) · [User workflow](#user-workflow) · [Screenshots](#screenshots) · [Technologies](#technologies) · [Try the example](#try-the-example) · [Schema format](#schema-format) · [Architecture](#architecture) · [Validation and error handling](#validation-and-error-handling) · [API](#api) · [Setup](#setup) · [Deployment](#deployment-azure) · [Environment variables](#environment-variables) · [Scripts](#scripts) · [Tests and CI](#tests-and-ci) · [Known limitations](#known-limitations) · [Code0](#ai-development-experience-code0)

## The problem

Changing a Mongoose schema does not change the documents already stored. A new required field, a narrower `enum` or a changed type can make old documents fail to save after a deploy, strict mode can drop fields without an error, and data written by the new code may not be accepted if you roll back. RollSafe finds these problems on sample data before you deploy.

## What it does

You give it a set of sample documents, the current schema and the proposed schema. It validates every document with real Mongoose validators, in both directions:

- **Forward:** do existing documents survive the new schema?
- **Rollback:** take each document as the new schema would save it. Does the old code still accept it?

Each document can have three kinds of finding:

| Finding | Meaning | Why it matters |
| --- | --- | --- |
| Error | A validation or cast failure | The document cannot be saved after the deploy |
| Dropped field | Strict mode removes it | Data is lost with no error |
| Changed value | A cast or default rewrites it | Data is altered with no error |

The verdict is **block** if any document has an error in either direction, **warn** if fields are dropped, values are changed or the schema diff has a dangerous change, and **safe** otherwise.

The checks run in memory. The sample documents are never modified.

## Features

- **Collections:** add sample documents by pasting JSON or uploading a `.json` file. MongoDB Extended JSON is accepted, so Atlas and Compass exports with `$oid` and `$date` work.
- **New check:** edit both schemas side by side with live JSON validation, or load one of four built-in examples.
- **Result:** a verdict with a one-line reason, a forward and rollback switch, a field map of the schema diff, a one-cell-per-document "fingerprint" grid, and tables of errors, dropped fields and changed values. Open any document to see its original JSON with the findings marked.
- **Copy report:** a short Markdown summary for a pull request comment. It names fields and error kinds, never document values.
- **History:** past checks, filterable by collection.

## User workflow

1. **Add a collection:** on **Collections**, choose **Add collection**, give it a name, and paste or upload a JSON array of sample documents.
2. **Start a check:** choose **New check**, pick the collection, and enter the current and proposed schemas, or load an example.
3. **Read the result:** see the verdict, switch between **Forward** and **Rollback**, and open a document to see its findings.
4. **Share or revisit:** **Copy report** to paste into a pull request, or find the check again under **History**.

## Screenshots

To try the live app, open **New check**, press **Example: block**, **Example: warn**, **Example: safe** or **Example: mixed**, then **Run check**.

| Collections | New check |
| --- | --- |
| ![Collections page](docs/screenshots/collections.png) | ![New check page](docs/screenshots/new-check.png) |

![Result page](docs/screenshots/result.png)

| Document findings | Phone width |
| --- | --- |
| ![Document dialog](docs/screenshots/document.png) | ![Result page on a phone](docs/screenshots/mobile.png) |

## Technologies

| Layer | Used |
| --- | --- |
| Database | MongoDB (Atlas or local), Mongoose 9 |
| Server | Node.js 22+, Express 5, zod, TypeScript |
| Client | React 19, React Router 7, Vite 7, plain CSS |
| Testing and CI | Vitest, supertest, mongodb-memory-server, GitHub Actions |
| Hosting and deploy | Azure App Service (Linux, Node 22), GitHub Actions (build and deploy on push to `main`), MongoDB Atlas |

## Try the example

1. Seed the sample collections, `users` (30 messy documents) and `users-clean` (10 tidy ones): `npm run seed`
2. Open **New check**, press an example button, then **Run check**. Each button fills both schemas and selects its collection.

| Button | Collection | What the proposed schema changes | Verdict |
| --- | --- | --- | --- |
| **Example: block** | `users` | Requires `country`, turns `postcode` into a number and removes two `role` values. All 30 documents fail forward | **block** |
| **Example: warn** | `users` | Removes `age`, so strict mode drops it from 28 documents and one value is rewritten | **warn** |
| **Example: safe** | `users-clean` | Adds an optional `country` and allows one more `role` value | **safe** |
| **Example: mixed** | `users` | Narrows `role` to `admin` and `user`: 6 documents fail, 6 have values rewritten and 18 pass | **block** |

The safe example has its own collection because no change to `age` can be safe for `users`, where one document holds `"not given"`.

## Schema format

Schemas are written as JSON rather than Mongoose code, so nothing you paste is executed.

```json
{
  "fields": {
    "name": { "type": "string", "required": true, "maxLength": 80 },
    "role": { "type": "string", "enum": ["admin", "user"], "default": "user" },
    "tags": { "type": "array", "of": { "type": "string" } },
    "address": { "type": "object", "fields": { "city": { "type": "string" } } }
  }
}
```

- **Types:** `string`, `number`, `boolean`, `date`, `objectId`, `array` (needs `of`), `object` (needs `fields`).
- **Options:** `required`, `default`, `enum` (string and number), `min` and `max` (number and date), `minLength` and `maxLength` (string).
- An option that Mongoose would silently ignore is rejected, so a spec never promises a check it will not run.

## Architecture

An npm workspaces monorepo in TypeScript.

```
React 19 + Vite  ──  /api  ──▶  Express 5  ──▶  MongoDB (Mongoose 9)
   client/                       server/
```

| Path | Contents |
| --- | --- |
| `server/src/lib/` | The core: spec validation (zod), spec to Mongoose schema, schema diff, document check, Extended JSON parsing, size limits |
| `server/src/routes/`, `models/` | REST API; `SampleCollection` and `Run` models |
| `server/samples/` | Seed documents and example old and new specs |
| `client/src/` | Pages, components and the result logic (`lib/results.ts`); it imports the server's result types |

In development, Vite serves the client and proxies `/api` to the server. With `NODE_ENV=production`, Express serves both the API and the built client from one origin.

The core uses a private Mongoose instance that is never connected, so a check cannot read from or write to a database.

## Validation and error handling

- Every request body, id and query is validated with zod. Uploaded documents are checked before they are parsed.
- One Express error handler returns every error in the same JSON shape, and does not send internal details for a 500.
- Each page has loading, empty and error states, and shows the API's validation details.

## API

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Returns `{ "status": "ok" }` |
| `POST /api/collections` | Create from `{ name, description?, documents }` |
| `GET /api/collections` | List, with a document count |
| `GET /api/collections/:id` | One collection with its documents |
| `DELETE /api/collections/:id` | Delete it and its runs |
| `POST /api/runs` | Check `{ collectionId, oldSpec, newSpec }` and save the result |
| `GET /api/runs?collectionId=` | Newest 50 runs, summaries only |
| `GET /api/runs/:id` | One full run |

Errors are JSON `{ error, details }`, with status 400, 404, 409 (duplicate name), 413, 415 or 500.

### Limits

| Limit | Value |
| --- | --- |
| Request body | 1 MB |
| Documents per collection | 500 |
| Fields per spec | 200 |
| Field name length | 100 characters |
| `enum` values | 1,000 |
| All `default` values in a spec | 1,000 characters |
| Spec fields × (documents, objects and array items) per run | 200,000 |

Documents nested more than 90 levels, unsupported Extended JSON types and keys such as `__proto__` are rejected.

## Setup

**You need** Node.js 22 or later, and MongoDB: either [Atlas](https://www.mongodb.com/atlas) or a local one (`docker compose up -d` starts MongoDB 7).

```bash
git clone https://github.com/Pihujalan/RollSafe.git
cd RollSafe
npm install
cp server/.env.example server/.env   # then set MONGO_URI
npm run seed                         # optional sample data
npm run dev
```

Open http://localhost:5173. The API listens on http://localhost:4000.

If you use Atlas, add your IP address under **Network Access**.

### Production build

```bash
npm run build
NODE_ENV=production npm start
```

In PowerShell: `$env:NODE_ENV = "production"; npm start`

The app is then served at http://localhost:4000 (or `PORT`). `NODE_ENV=production` is what makes Express serve the client.

## Deployment (Azure)

The app runs on Azure App Service (Linux, Node 22 LTS, Central India) as `rollsafe-pihu`. The live link is at the top of this page.

[The deploy workflow](.github/workflows/main_rollsafe-pihu.yml) runs on every push to `main`: `npm ci`, `npm run build` and `npm prune --omit=dev`, then it uploads the result and deploys it, signing in to Azure with OIDC.

| Setting | Value |
| --- | --- |
| App setting `MONGO_URI` | The Atlas connection string, kept in Azure and not in the repository |
| App setting `NODE_ENV` | `production` |
| App setting `SCM_DO_BUILD_DURING_DEPLOYMENT` | `false`, because the workflow already builds |
| Startup command | `npm start` |

Atlas **Network Access** must allow the App Service. It is currently open to all addresses for the evaluation.

One fix was needed: the generated workflow uploaded unbuilt code, so the site returned 503 until the three build steps were added.

## Environment variables

| Variable | Where | Required | Purpose |
| --- | --- | --- | --- |
| `MONGO_URI` | server | Yes | MongoDB connection string |
| `PORT` | server | No (default 4000) | Port to listen on |
| `NODE_ENV` | server | In production | `production` serves the built client |
| `TEST_MONGO_URI` | server, tests only | No | Test database; its name must end with `_test` |
| `VITE_API_URL` | client, at build time | No | Leave empty to use the same origin. The server does not enable CORS |

The server reads `server/.env` if it exists; otherwise set the variables in the environment. Never commit `.env`.

## Scripts

Run these from the repository root.

| Command | Does |
| --- | --- |
| `npm run dev` | Server and client with reload |
| `npm run build` | Build the client, then the server |
| `npm start` | Run the built server |
| `npm run typecheck` | Type-check both packages |
| `npm test` | Run all tests |
| `npm run seed` | Create the sample `users` and `users-clean` collections |

## Tests and CI

140 tests with Vitest:

- **Server (124):** the core logic, the four examples, and API tests with supertest against a real MongoDB, including hostile input.
- **Client (16):** the result logic. The screens have no automated tests.

The API tests use `mongodb-memory-server` by default. To use your own database instead, set `TEST_MONGO_URI`. **The tests delete data**, so they refuse any database whose name does not end in `_test`.

[GitHub Actions](.github/workflows/ci.yml) runs `npm ci`, typecheck, build and tests on every push and pull request.

After deployment, the live site was checked: `/`, `/history`, `/check`, `/api/health` and `/api/collections` returned 200.

## Known limitations

See [docs/known-limitations.md](docs/known-limitations.md). The most important one: there is **no authentication**, so anyone who can reach the app can add, read and delete collections. Use made-up or anonymised sample data.

## AI development experience (Code0)

I used the [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0) to plan, build, debug and review the app. For larger tasks it wrote a plan for me to approve before changing files, and its reviewer agents checked the result.

I used Code0 throughout the build. Seven tasks are logged in [docs/code0-log.md](docs/code0-log.md), and these five show it best:

| Task | How Code0 helped | What I verified myself | Outcome |
| --- | --- | --- | --- |
| Project scaffold | Planned and built the monorepo | I ran `npm run dev`, saw both apps start and MongoDB connect, and checked that `server/.env` was not committed | Working skeleton |
| Core schema check | Built the diff and two-way document check; its reviewer found crashes on reserved field names and unchecked nested arrays | I asked about the design choices, approved the plan, saw 58/58 tests pass and ran the production audit | 58 tests passed |
| Mongoose 9 security upgrade | Confirmed the critical audit finding in the MongoDB driver, checked the Mongoose 9 migration guide against the code and upgraded 8.24.13 to 9.13.4 with no code or test changes | I ran `npm test` myself (58/58) and spotted Mongoose reserved-name warnings the summary didn't mention | 0 production vulnerabilities, 58 tests passed |
| REST API | Built routes, models and integration tests; its reviewers found a memory exhaustion risk and silently altered uploads | In Atlas I saw the seeded collection; in the browser a bad id returned 400 and a missing one 404 | 119 tests passed |
| React client | Built the four pages from a design mock; its reviewer found two wrong results in dialogs | I ran the example check in the browser (BLOCK, 30/30 failing) and clicked through the dialogs, rollback view and History | Build and tests passed |

Prompts and details for every Code0 task are in [docs/code0-log.md](docs/code0-log.md).
