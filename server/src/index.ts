import { createApp } from "./app.js";
import { config } from "./config.js";
import { connectDB, disconnectDB } from "./db.js";

try {
  await connectDB();
} catch (error) {
  // Only the error name: a driver message or stack can include the connection string.
  const reason = error instanceof Error ? error.name : "unknown error";
  console.error(`Could not connect to MongoDB (${reason})`);
  process.exit(1);
}

const server = createApp().listen(config.PORT, (error) => {
  // Express 5 passes listen errors (such as a busy port) to this callback.
  if (error) throw error;
  console.log(`Server listening on http://localhost:${config.PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => {
      void disconnectDB().then(() => process.exit(0));
    });
  });
}
