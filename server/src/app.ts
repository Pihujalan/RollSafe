import express from "express";
import { errorHandler, notFound } from "./middleware/errors.js";
import { collections } from "./routes/collections.js";
import { runs } from "./routes/runs.js";

export function createApp() {
  const app = express();

  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api/collections", collections);
  app.use("/api/runs", runs);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
