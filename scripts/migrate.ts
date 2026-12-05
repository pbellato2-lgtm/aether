import "dotenv/config";
import path from "node:path";
import { createDatabase, runMigrations } from "@aether/db";
import { loadConfig } from "../apps/api/src/config.js";

const config = await loadConfig(process.env);
const db = await createDatabase({
  mode: config.databaseMode,
  connectionString: config.databaseUrl ?? undefined,
  dataDir:
    config.databaseMode === "embedded" ? path.join(config.dataDir, "pglite") : undefined,
});

try {
  const result = await runMigrations(db, {
    migrationsDir: config.migrationsDir ?? undefined,
  });
  console.log(
    JSON.stringify(
      {
        database: config.databaseMode,
        applied: result.applied,
        skipped: result.skipped,
      },
      null,
      2,
    ),
  );
} finally {
  await db.close();
}
