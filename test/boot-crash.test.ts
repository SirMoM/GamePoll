import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

test("a store that cannot be opened at boot goes through the crash handler (log, alert, exit 1)", (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "gamepoll-boot-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    // A file where the DB directory should be: mkdir fails synchronously while opening the store.
    writeFileSync(join(cwd, "not-a-dir"), "");
    const entry = resolve(__dirname, "../src/index.ts");
    const result = spawnSync(process.execPath, ["--require", "ts-node/register/transpile-only", entry], {
        cwd,
        env: { PATH: process.env.PATH, GAMEPOLL_DB_PATH: join(cwd, "not-a-dir", "gamepoll.db"), NODE_PATH: resolve(__dirname, "../node_modules") },
        encoding: "utf8",
        timeout: 30_000
    });

    const output = result.stdout + result.stderr;
    assert.equal(result.status, 1, output);
    assert.match(output, /Crash \(uncaughtException\)/);
    assert.match(output, /Crash DM skipped/);
});
