import { config } from "dotenv";
import { databasePath, openAndMigrate } from "./store/database";

// `npm run migrate`: applies pending migrations and exits non-zero on failure.
config();
const path = databasePath();
const { db, applied } = openAndMigrate(path);
db.close();
// SirMoM/vps ansible/gamepoll-deploy.yml greps this output for "Applied migrations": keep the wording.
console.log(applied.length ? `Applied migrations ${applied.join(", ")} to ${path}` : `${path} is up to date`);
