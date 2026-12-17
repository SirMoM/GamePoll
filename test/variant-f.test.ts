import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { renderPoll } from "../src/poll/render";
import { Answer, Poll } from "../src/poll/types";
import { game, HOUR, makeService, ROLE_ID, user } from "./helpers/fakes";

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
        assert.deepEqual(r.banner, { game: "Valorant", time: "20:00", relative: null, color: "#FA4454" });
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

// Closing and start_at parsing arrive with #37–#39; until then these states are
// reachable only through the pure render function.
const NOW = Date.UTC(2026, 11, 17, 17, 0); // 18:00 in Germany
function poll(overrides: Partial<Poll> = {}): Poll {
    return {
        messageId: "m1", guildId: "g1", channelId: CHANNEL, roleId: ROLE_ID, creatorId: "creator",
        startText: "20:00", startAt: null, expiresAt: NOW + 3 * HOUR, backupOnly: false,
        createdAt: NOW, closedAt: null, closedReason: null, ...overrides
    };
}
function render(p: Poll, answers: Answer[] = []) {
    return renderPoll({ poll: p, answers, players: new Map(), game: game({ name: "Valorant" }), title: "GamePoll", now: NOW });
}

describe("Variant F on a Closed Poll", () => {
    test("both buttons are disabled", () => {
        const r = render(poll({ closedAt: NOW, closedReason: "expired" }));
        assert.deepEqual(r.buttons.map((b) => b.disabled), [true, true]);
    });
});

describe("Variant F with a recognized Start time", () => {
    test("content carries a short-time and a relative Discord timestamp", () => {
        const startAt = Date.UTC(2026, 11, 17, 19, 0); // 20:00 in Germany
        const r = render(poll({ startAt }));
        assert.equal(r.content, `<@&${ROLE_ID}> <t:${startAt / 1000}:t> · <t:${startAt / 1000}:R>`);
    });

    test("the banner shows the start in German time with a relative time", () => {
        const r = render(poll({ startText: "2000", startAt: Date.UTC(2026, 11, 17, 19, 0) }));
        assert.deepEqual(r.banner, { game: "Valorant", time: "20:00", relative: "in 2 Stunden", color: "#FF1493" });
    });

    test("the banner time stays German in summer time, and a start within the hour counts minutes", () => {
        const now = Date.UTC(2026, 6, 1, 17, 0); // 19:00 CEST
        const r = renderPoll({ poll: poll({ startAt: now + 45 * 60 * 1000 }), answers: [], players: new Map(), game: game(), title: "t", now });
        assert.equal(r.banner.time, "19:45");
        assert.equal(r.banner.relative, "in 45 Minuten");
    });
});
