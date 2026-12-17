import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { migrate } from "./migrate";

export const DEFAULT_DB_PATH = "/var/lib/gamepoll/gamepoll.db";

export function databasePath(env: NodeJS.ProcessEnv = process.env): string {
    // `||`, not `??`: an empty GAMEPOLL_DB_PATH= line in .env also means the default.
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
    return env.GAMEPOLL_DB_PATH || DEFAULT_DB_PATH;
}

/** Opens (creating if needed) the store and brings its schema up to date. `:memory:` for tests. */
export function openDatabase(path: string = databasePath()): DatabaseSync {
    return openAndMigrate(path).db;
}

/** openDatabase that also reports the migration versions it applied (`npm run migrate`). */
export function openAndMigrate(path: string = databasePath()): { db: DatabaseSync; applied: number[] } {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
    db.exec("PRAGMA foreign_keys = ON");
    db.exec("PRAGMA busy_timeout = 5000");
    return { db, applied: migrate(db) };
}
