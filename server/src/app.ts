import express from "express";
import { fileURLToPath } from "node:url";
import { errorHandler, notFound } from "./middleware/errors.js";
import { collections } from "./routes/collections.js";
import { runs } from "./routes/runs.js";

// The built client, found from both src/ (tsx) and dist/ (node).
const clientDist = fileURLToPath(new URL("../../client/dist", import.meta.url));

export function createApp() {
  const app = express();

  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api/collections", collections);
  app.use("/api/runs", runs);

  if (process.env.NODE_ENV === "production") {
    // Unknown API paths stay JSON 404s instead of falling through to the client.
    app.use("/api", notFound);
    app.use(express.static(clientDist));
    // Client-side routes all load index.html.
    app.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") {
        next();
        return;
      }
      res.sendFile("index.html", { root: clientDist });
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
