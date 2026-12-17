import { strict as assert } from "node:assert";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { migrate } from "../src/store/migrate";
import { databasePath, openDatabase } from "../src/store/database";

function tableNames(db: DatabaseSync): string[] {
    const rows = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .all() as { name: string }[];
    return rows.map((r) => r.name);
}

function userVersion(db: DatabaseSync): number {
    return (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
}

test("migrating an empty database creates the Poll tables and sets the version", () => {
    const db = new DatabaseSync(":memory:");

    const applied = migrate(db);

    assert.deepEqual(tableNames(db), ["answer", "answer_event", "player", "poll"]);
    assert.ok(applied.length >= 1);
    assert.equal(userVersion(db), applied[applied.length - 1]);
});

test("re-running migrations is a no-op and keeps data", () => {
    const db = new DatabaseSync(":memory:");
    migrate(db);
    db.prepare("INSERT INTO player (user_id, username, display_name) VALUES ('u1', 'alice', 'Alice')").run();
    const version = userVersion(db);

    const applied = migrate(db);

    assert.deepEqual(applied, []);
    assert.equal(userVersion(db), version);
    assert.equal((db.prepare("SELECT count(*) AS n FROM player").get() as { n: number }).n, 1);
});

test("a failing migration is rolled back and leaves the version unchanged", () => {
    const db = new DatabaseSync(":memory:");
    migrate(db);
    const version = userVersion(db);

    assert.throws(() =>
        migrate(db, [{ version: version + 1, name: "broken", sql: "CREATE TABLE half (id INTEGER); SELECT nope FROM missing;" }])
    );

    assert.equal(userVersion(db), version);
    assert.ok(!tableNames(db).includes("half"));
});

test("opening the store creates the database file and its directory, migrated", () => {
    const dir = mkdtempSync(join(tmpdir(), "gamepoll-"));
    const path = join(dir, "nested", "gamepoll.db");
    try {
        const db = openDatabase(path);
        db.close();

        assert.ok(existsSync(path));
        const reopened = new DatabaseSync(path);
        assert.deepEqual(tableNames(reopened), ["answer", "answer_event", "player", "poll"]);
        reopened.close();
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test("the database path comes from GAMEPOLL_DB_PATH, defaulting to /var/lib/gamepoll", () => {
    assert.equal(databasePath({}), "/var/lib/gamepoll/gamepoll.db");
    assert.equal(databasePath({ GAMEPOLL_DB_PATH: "/tmp/x.db" }), "/tmp/x.db");
});
