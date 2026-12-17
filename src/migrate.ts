import { config } from "dotenv";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { databasePath } from "./store/database";
import { migrate } from "./store/migrate";

// `npm run migrate`: applies pending migrations and exits non-zero on failure.
config();
const path = databasePath();
mkdirSync(dirname(path), { recursive: true });
const db = new DatabaseSync(path);
const applied = migrate(db);
db.close();
console.log(applied.length ? `Applied migrations ${applied.join(", ")} to ${path}` : `${path} is up to date`);
