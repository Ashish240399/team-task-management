/**
 * One-time admin seed (PRD §9). Usage: npm run seed
 * Reads MONGODB_URI, CREDENTIAL_ENC_KEY, SEED_ADMIN_USERNAME, SEED_ADMIN_PASSWORD, SEED_ADMIN_NAME from .env.local.
 */
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDb } from "../src/server/db";
import { Settings, User } from "../src/server/models";
import { encryptSecret } from "../src/lib/domain/credentials";

async function main() {
  const username = (process.env.SEED_ADMIN_USERNAME || "admin").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const key = process.env.CREDENTIAL_ENC_KEY;
  if (!password || password.length < 8) throw new Error("Set SEED_ADMIN_PASSWORD (8+ characters) in .env.local");
  if (!key) throw new Error("Set CREDENTIAL_ENC_KEY in .env.local");
  await connectDb();
  await Promise.all([User.syncIndexes(), Settings.updateOne({ key: "global" }, { $setOnInsert: { key: "global" } }, { upsert: true })]);
  if (await User.exists({ roles: "admin" })) {
    console.log("An admin already exists. Nothing to do.");
  } else {
    await User.create({
      name: process.env.SEED_ADMIN_NAME || "Team Lead",
      username,
      roles: ["admin"],
      passwordHash: await bcrypt.hash(password, 12),
      passwordEnc: encryptSecret(password, key),
    });
    console.log(`Admin "${username}" created. Sign in with the password from SEED_ADMIN_PASSWORD.`);
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
