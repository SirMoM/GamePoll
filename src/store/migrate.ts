import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inTransaction } from "./transaction";

export interface Migration {
    version: number;
    name: string;
    sql: string;
}

/** Repo-root `migrations/`; the same relative path from `src/store` and `dist/store`. */
export const MIGRATIONS_DIR = join(__dirname, "..", "..", "migrations");

const FILE_PATTERN = /^(\d{3})-.+\.sql$/;

export function loadMigrations(dir: string = MIGRATIONS_DIR): Migration[] {
    return readdirSync(dir)
        .map((file) => ({ file, match: FILE_PATTERN.exec(file) }))
        .filter((f): f is { file: string; match: RegExpExecArray } => f.match !== null)
        .map(({ file, match }) => ({
            version: Number(match[1]),
            name: file,
            sql: readFileSync(join(dir, file), "utf8")
        }))
        .sort((a, b) => a.version - b.version);
}

/**
 * Applies every migration newer than `PRAGMA user_version`, each in its own
 * transaction together with the version bump. Returns the versions applied.
 */
export function migrate(db: DatabaseSync, migrations: Migration[] = loadMigrations()): number[] {
    const current = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
    const applied: number[] = [];
    for (const m of migrations.filter((m) => m.version > current)) {
        try {
            inTransaction(db, () => {
                db.exec(m.sql);
                db.exec(`PRAGMA user_version = ${m.version}`);
            });
        } catch (error) {
            throw new Error(`Migration ${m.name} failed: ${(error as Error).message}`);
        }
        applied.push(m.version);
    }
    return applied;
}
