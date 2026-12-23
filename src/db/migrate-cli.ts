import { createDatabase } from "./index";
import { runMigrations } from "./migrate";

async function main() {
  const handle = createDatabase();
  try {
    await runMigrations(handle.db);
    process.stdout.write("Migrations completed successfully.\n");
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`Migration failed: ${String(err)}\n`);
  process.exit(1);
});
