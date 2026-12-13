import { createApp } from "./app.js";
import { config } from "./config.js";
import { connectDB, disconnectDB } from "./db.js";

await connectDB();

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
