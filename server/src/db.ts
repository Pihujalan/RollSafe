import mongoose from "mongoose";
import { config } from "./config.js";

export async function connectDB(): Promise<void> {
  await mongoose.connect(config.MONGO_URI);
  console.log("Connected to MongoDB");
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}
