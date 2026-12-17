import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { game, makeService, ROLE_ID, user } from "./helpers/fakes";

const CHANNEL = "c1";

function createInput(overrides: Record<string, unknown> = {}) {
    return { guildId: "g1", channelId: CHANNEL, roleId: ROLE_ID, creatorId: "creator", startText: "20:00", ...overrides };
}

async function setup(opts: Parameters<typeof makeService>[0] = {}) {
    const ctx = makeService(opts);
    const poll = await ctx.service.createPoll(createInput());
    return { ...ctx, poll };
}

describe("Variant F buttons", () => {
    test("carry the Roster count against the cap and the Backup count", async () => {
        const { service, gateway, poll } = await setup({ game: game({ rosterSize: 5 }) });

        await service.answerClick({ messageId: poll.messageId, user: user("Alice"), button: "roster" });
        await service.answerClick({ messageId: poll.messageId, user: user("Bob"), button: "roster" });
        await service.answerClick({ messageId: poll.messageId, user: user("Cleo"), button: "backup" });

        assert.deepEqual(
            gateway.lastRender().buttons.map((b) => [b.label, b.disabled]),
            [
                ["Bin dabei · 2/5", false],
                ["Ich weiß nicht · 1", false]
            ]
        );
    });

    test("show ∞ as the cap when the Roster is unlimited", async () => {
        const { gateway } = await setup({ game: game({ rosterSize: -1 }) });

        assert.deepEqual(
            gateway.lastRender().buttons.map((b) => b.label),
            ["Bin dabei · 0/∞", "Ich weiß nicht · 0"]
        );
    });
});

describe("Variant F content", () => {
    test("pings the role and shows an unrecognized Start time exactly as written", async () => {
        const { service, gateway } = makeService();
        await service.createPoll(createInput({ startText: "nächsten Montag 21 Uhr" }));

        const r = gateway.lastRender();
        assert.equal(r.content, `<@&${ROLE_ID}> nächsten Montag 21 Uhr`);
        assert.deepEqual(r.allowedMentions, { roles: [ROLE_ID] });
    });
});

describe("Variant F banner and embed", () => {
    test("the banner carries game, Start text as the large time and the game colour; the embed has Roster | Backup inline", async () => {
        const { service, gateway, poll } = await setup({ game: game({ name: "Valorant", color: "#FA4454", rosterSize: 5, thumbnails: ["https://example.test/v.png"] }) });
        await service.answerClick({ messageId: poll.messageId, user: user("Alice"), button: "backup" });

        const r = gateway.lastRender();
        // Fake clock: 18:00 German time, so "20:00" is recognized and two hours away.
        assert.deepEqual(r.banner, { game: "Valorant", time: "20:00", relative: "in 2 Stunden", color: "#FA4454" });
        assert.deepEqual(
            r.embed.fields.map((f) => [f.name, f.inline]),
            [
                ["Roster (0/5)", true],
                ["Backup (1)", true]
            ]
        );
        assert.equal(r.embed.color, "#FA4454");
        assert.equal(r.embed.thumbnail, "https://example.test/v.png");
    });
});

describe("Variant F footer", () => {
    test("shows the Expiry as the embed timestamp, and no 'sucked' while the Backup is empty", async () => {
        const { service, gateway, poll } = await setup();
        await service.answerClick({ messageId: poll.messageId, user: user("Alice"), button: "roster" });

        const { embed } = gateway.lastRender();
        assert.equal(embed.footer, "Läuft ab");
        assert.equal(embed.timestamp, poll.expiresAt);
    });

    test("names the most recent Player still on the Backup by display name", async () => {
        const { service, gateway, poll, clock } = await setup();
        const ali = user("Alice", "Ali");
        const bob = user("Bob", "Bobby");

        await service.answerClick({ messageId: poll.messageId, user: ali, button: "backup" });
        clock.advance(1000);
        await service.answerClick({ messageId: poll.messageId, user: bob, button: "backup" });
        assert.equal(gateway.lastRender().embed.footer, "Bobby sucked! • Läuft ab");

        clock.advance(1000);
        await service.answerClick({ messageId: poll.messageId, user: bob, button: "roster" });
        assert.equal(gateway.lastRender().embed.footer, "Ali sucked! • Läuft ab");
    });
});

describe("Variant F with a recognized Start time", () => {
    test("content carries a short-time and a relative Discord timestamp", async () => {
        const { gateway, poll } = await setup();
        const s = (poll.startAt as number) / 1000;
        assert.equal(poll.startAt, Date.UTC(2026, 11, 17, 19, 0)); // 20:00 in Germany
        assert.equal(gateway.lastRender().content, `<@&${ROLE_ID}> <t:${s}:t> · <t:${s}:R>`);
    });

    test("the banner time stays German in summer time, and a start within the hour counts minutes", async () => {
        const { service, gateway, clock } = makeService();
        clock.set(Date.UTC(2026, 6, 1, 17, 0)); // 19:00 CEST
        await service.createPoll(createInput({ startText: "19:45" }));

        const { banner } = gateway.lastRender();
        assert.equal(banner.time, "19:45");
        assert.equal(banner.relative, "in 45 Minuten");
    });
});

describe("Variant F on a Closed Poll", () => {
    test("buttons are disabled and the footer says Abgelaufen, without an Expiry timestamp", async () => {
        const { service, gateway, poll, clock } = await setup();
        clock.set(poll.expiresAt as number);

        await service.answerClick({ messageId: poll.messageId, user: user("Late"), button: "roster" });

        const r = gateway.lastRender();
        assert.deepEqual(r.buttons.map((b) => b.disabled), [true, true]);
        assert.equal(r.embed.footer, "Abgelaufen");
        assert.equal(r.embed.timestamp, null);
    });
});
