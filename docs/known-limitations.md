# Known limitations

- Fields may use Mongoose's reserved names (`collection`, `emit`, `errors`, `get`, `init`, `isModified`, `isNew`, `listeners`, `populated`, `remove`, `removeListener`, `save`): RollSafe still validates them (tested with required number fields), but a passing check does not mean your own code can safely use them, because a field such as `save` or `get` can hide the Mongoose method of the same name. Some other names, such as `validate`, `toObject` and `toString`, are rejected.
- A run is stored as one MongoDB document, which is limited to 16 MB. A spec with very many fields checked against many documents can produce a larger result; it cannot be saved, and `POST /api/runs` returns 500.
- `npm audit` reports findings in development tools only, which are not shipped to production (`npm audit --omit=dev` found 0 on 2026-12-13). Those in `vitest`, `@vitest/mocker` and `tinypool` need Vitest 5. Those in `mongodb-memory-server`, `mongodb-memory-server-core` and their copy of the `mongodb` driver need `mongodb-memory-server` 12. Both are major upgrades, not yet done.
- In a saved run result, an ObjectId and the same id written as text look identical, so a change between the two can show the same `before` and `after`.
- Deleting a collection while a run for it is being created can leave that run behind.
- There is no authentication or rate limiting. Anyone who can reach the app can add, read and delete collections and runs, so sample data should be made up or anonymised.
- The screens have no automated tests; only the client's result logic is tested.
