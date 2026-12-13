import type { ErrorRequestHandler, RequestHandler } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";

export const notFound: RequestHandler = (req, res) => {
  res.status(404).json({
    error: "Not Found",
    details: { method: req.method, path: req.originalUrl },
  });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  // A response that has started cannot be replaced; let Express close it.
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: "Validation failed",
      details: err.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({
      error: "Invalid value",
      details: { path: err.path, value: err.value, kind: err.kind },
    });
    return;
  }

  if (err instanceof SyntaxError && "type" in err && err.type === "entity.parse.failed") {
    res.status(400).json({ error: "Malformed JSON body", details: err.message });
    return;
  }

  console.error(err);
  res.status(500).json({ error: "Internal Server Error", details: null });
};
