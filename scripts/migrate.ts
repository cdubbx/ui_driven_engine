import { migrate } from "../src/server/db/migrate";
import { closeDatabase } from "../src/server/db/pool";

migrate()
  .then((applied) => console.log(applied.length ? `Applied ${applied.join(", ")}` : "Database schema is current."))
  .catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Migration failed."); process.exitCode = 1; })
  .finally(closeDatabase);
