import { DatabaseSync } from "node:sqlite";

/** Runs `fn` in one transaction on `db`; rolls back and rethrows if it throws. */
export function inTransaction<T>(db: DatabaseSync, fn: () => T): T {
    db.exec("BEGIN");
    try {
        const result = fn();
        db.exec("COMMIT");
        return result;
    } catch (error) {
        db.exec("ROLLBACK");
        throw error;
    }
}
