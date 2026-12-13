import { Router } from "express";
import { parseDocuments } from "../lib/ejson.js";
import { NotFoundError } from "../lib/httpErrors.js";
import { Run } from "../models/Run.js";
import { SampleCollection } from "../models/SampleCollection.js";
import { collectionBody, idParams } from "./schemas.js";

export const collections = Router();

collections.post("/", async (req, res) => {
  const body = collectionBody.parse(req.body);
  const documents = parseDocuments(body.documents);
  const created = await SampleCollection.create({ ...body, documents });
  res.status(201).json(created);
});

collections.get("/", async (_req, res) => {
  // Project first, so the sort does not have to hold every document array.
  const list = await SampleCollection.aggregate([
    {
      $project: {
        name: 1,
        description: 1,
        createdAt: 1,
        updatedAt: 1,
        count: { $size: "$documents" },
      },
    },
    { $sort: { createdAt: -1 } },
  ]);
  res.json(list);
});

collections.get("/:id", async (req, res) => {
  const { id } = idParams.parse(req.params);
  const found = await SampleCollection.findById(id).lean();
  if (!found) throw new NotFoundError("Collection", id);
  res.json(found);
});

collections.delete("/:id", async (req, res) => {
  const { id } = idParams.parse(req.params);
  if (!(await SampleCollection.exists({ _id: id }))) throw new NotFoundError("Collection", id);
  // Runs go first, so a failure part-way leaves the collection there to delete again.
  await Run.deleteMany({ collectionId: id });
  await SampleCollection.deleteOne({ _id: id });
  res.status(204).end();
});
