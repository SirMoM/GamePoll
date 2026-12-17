import { strict as assert } from "node:assert";
import { test } from "node:test";
import { renderBanner } from "../src/discord/banner";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test("the banner renders a non-empty PNG", async () => {
    const png = await renderBanner({ game: "Valorant", time: "20:00", relative: "in 2 Stunden", color: "#FA4454" });

    assert.ok(png.length > 1000, `PNG too small: ${png.length} bytes`);
    assert.deepEqual(png.subarray(0, 8), PNG_MAGIC);
});

test("a long free-text Start time and no relative time still render", async () => {
    const png = await renderBanner({ game: "Spiele", time: "nächsten Montag so gegen 21 Uhr vielleicht", relative: null, color: "#fff" });

    assert.deepEqual(png.subarray(0, 8), PNG_MAGIC);
});
