import type { ErrorRequestHandler, RequestHandler } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { TooManyDocsError } from "../lib/check.js";
import { InvalidDocumentError } from "../lib/ejson.js";
import { NotFoundError } from "../lib/httpErrors.js";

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

  if (err instanceof InvalidDocumentError) {
    res.status(400).json({
      error: "Validation failed",
      details: [{ path: err.path, message: err.message }],
    });
    return;
  }

  if (err instanceof TooManyDocsError) {
    res.status(400).json({
      error: "Validation failed",
      details: [{ path: "documents", message: err.message }],
    });
    return;
  }

  if (err instanceof NotFoundError) {
    res.status(404).json({ error: "Not Found", details: { resource: err.resource, id: err.id } });
    return;
  }

  if (err instanceof mongoose.mongo.MongoServerError && err.code === 11000) {
    res.status(409).json({ error: "Already exists", details: err.keyValue });
    return;
  }

  if (err instanceof Error && "type" in err && err.type === "entity.too.large") {
    res.status(413).json({ error: "Payload Too Large", details: { limit: "1 MB" } });
    return;
  }

  // Express and its body parser mark other bad requests (such as an unsupported charset or
  // a badly encoded URL) with their own 4xx status.
  if (err instanceof Error && "status" in err) {
    const status = Number(err.status);
    if (status >= 400 && status < 500) {
      res.status(status).json({ error: "Bad Request", details: err.message });
      return;
    }
  }

  console.error(err);
  res.status(500).json({ error: "Internal Server Error", details: null });
};
