import "dotenv/config";
import type { Config } from "drizzle-kit";

export default {
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url:
      process.env.DATABASE_URL ||
      "postgres://alaisai:change_me_now@localhost:5432/alaisai_cloud",
  },
  verbose: true,
  strict: true,
} satisfies Config;