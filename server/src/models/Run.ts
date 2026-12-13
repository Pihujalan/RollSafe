import { model, Schema } from "mongoose";

const runSchema = new Schema(
  {
    collectionId: { type: Schema.Types.ObjectId, ref: "SampleCollection", required: true },
    oldSpec: { type: Schema.Types.Mixed, required: true },
    newSpec: { type: Schema.Types.Mixed, required: true },
    result: { type: Schema.Types.Mixed, required: true },
    verdict: { type: String, enum: ["block", "warn", "safe"], required: true },
  },
  { timestamps: true, minimize: false },
);

runSchema.index({ collectionId: 1, createdAt: -1 });

export const Run = model("Run", runSchema);
