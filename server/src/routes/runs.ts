import { Router } from "express";
import { ZodError } from "zod";
import { runCheck, type Doc } from "../lib/check.js";
import { NotFoundError } from "../lib/httpErrors.js";
import { isTooMuchWork, MAX_CHECKS } from "../lib/limits.js";
import { Run } from "../models/Run.js";
import { SampleCollection } from "../models/SampleCollection.js";
import { idParams, runBody, runsQuery } from "./schemas.js";

const LIST_LIMIT = 50;
const LIST_FIELDS = "collectionId verdict result.summary createdAt updatedAt";

export const runs = Router();

runs.post("/", async (req, res) => {
  const { collectionId, oldSpec, newSpec } = runBody.parse(req.body);
  const sample = await SampleCollection.findById(collectionId).lean();
  if (!sample) throw new NotFoundError("Collection", collectionId);

  if (isTooMuchWork(oldSpec, newSpec, sample.documents)) {
    const message = `Too large to check: fields times documents and array items exceeds ${MAX_CHECKS}`;
    throw new ZodError([{ code: "custom", path: ["newSpec"], message, input: undefined }]);
  }

  const result = await runCheck(oldSpec, newSpec, sample.documents as Doc[]);
  const run = await Run.create({
    collectionId,
    oldSpec,
    newSpec,
    // Stored as plain JSON: MongoDB would otherwise turn a missing "before" into null.
    result: JSON.parse(JSON.stringify(result)) as unknown,
    verdict: result.verdict,
  });
  res.status(201).json(run);
});

runs.get("/", async (req, res) => {
  const { collectionId } = runsQuery.parse(req.query);
  if (!(await SampleCollection.exists({ _id: collectionId }))) {
    throw new NotFoundError("Collection", collectionId);
  }
  const list = await Run.find({ collectionId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(LIST_LIMIT)
    .select(LIST_FIELDS)
    .lean();
  res.json(list);
});

runs.get("/:id", async (req, res) => {
  const { id } = idParams.parse(req.params);
  const run = await Run.findById(id).lean();
  if (!run) throw new NotFoundError("Run", id);
  res.json(run);
});
