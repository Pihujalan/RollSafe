import { model, Schema } from "mongoose";
import { MAX_DOCS, type Doc } from "../lib/check.js";

const sampleCollectionSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      minLength: 2,
      maxLength: 60,
    },
    description: { type: String },
    documents: {
      type: [Schema.Types.Mixed],
      required: true,
      validate: (docs: Doc[]) => docs.length >= 1 && docs.length <= MAX_DOCS,
    },
  },
  // minimize off: empty objects in a sample are data, and must not be removed on save.
  { timestamps: true, minimize: false },
);

export const SampleCollection = model("SampleCollection", sampleCollectionSchema);
