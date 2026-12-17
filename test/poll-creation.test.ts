import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { HOUR, makeService, ROLE_ID } from "./helpers/fakes";
import poems from "../src/config/poem.json";
import quotes from "../src/config/quotes.json";

// The fake clock starts at 2026-12-17 17:00 UTC = 18:00 German time (CET, UTC+1).

function createInput(overrides: Record<string, unknown> = {}) {
    return { guildId: "g1", channelId: "c1", roleId: ROLE_ID, creatorId: "creator", startText: "20:00", ...overrides };
}

describe("create Poll: Start time and Expiry", () => {
    test("a recognized HH:MM sets the Start time in German time and Expiry counts 3h from it", async () => {
        const { service, store, gateway } = makeService();

        await service.createPoll(createInput({ startText: "20:00" }));

        const stored = store.getPoll(gateway.sends[0].messageId);
        assert.equal(stored?.startText, "20:00");
        assert.equal(stored?.startAt, Date.UTC(2026, 11, 17, 19, 0));
        assert.equal(stored?.expiresAt, Date.UTC(2026, 11, 17, 22, 0));
    });

    async function created(startText: string, at?: number) {
        const ctx = makeService();
        if (at !== undefined) ctx.clock.set(at);
        await ctx.service.createPoll(createInput({ startText }));
        const poll = ctx.store.getPoll(ctx.gateway.sends[0].messageId);
        assert.ok(poll);
        return { ...ctx, poll };
    }

    for (const [text, hour, minute] of [
        ["21", 20, 0],
        ["2130", 20, 30],
        ["9:05", 8, 5],
        [" 22:15 ", 21, 15]
    ] as const) {
        test(`'${text}' is recognized as a time of day`, async () => {
            const { poll } = await created(text);
            assert.equal(poll.startAt, Date.UTC(2026, 11, 18, hour, minute) - (hour < 17 ? 0 : 24 * HOUR));
            assert.equal(poll.startText, text.trim());
        });
    }

    test("a time that has already passed today means tomorrow", async () => {
        const { poll } = await created("17:30");
        assert.equal(poll.startAt, Date.UTC(2026, 11, 18, 16, 30));
        assert.equal(poll.expiresAt, Date.UTC(2026, 11, 18, 19, 30));
    });

    test("tomorrow respects a DST change in German time", async () => {
        // 2027-03-27 21:00 CET; the clocks spring forward that night, so 20:00 tomorrow is 18:00 UTC.
        const { poll } = await created("20:00", Date.UTC(2027, 2, 27, 20, 0));
        assert.equal(poll.startAt, Date.UTC(2027, 2, 28, 18, 0));
    });

    for (const text of ["nächsten Montag 21 Uhr", "24:00", "20:60", "123", "20.00", "8pm"]) {
        test(`'${text}' is free text: no Start time, Expiry counts from creation`, async () => {
            const { poll, clock } = await created(text);
            assert.equal(poll.startText, text);
            assert.equal(poll.startAt, null);
            assert.equal(poll.expiresAt, clock.now() + 3 * HOUR);
        });
    }

    test("an empty time means 20:00", async () => {
        const { poll } = await created("  ");
        assert.equal(poll.startText, "20:00");
        assert.equal(poll.startAt, Date.UTC(2026, 11, 17, 19, 0));
    });
});

describe("create Poll: expires after", () => {
    test("expires after 24h counts from the Start time", async () => {
        const { service, store, gateway } = makeService();
        await service.createPoll(createInput({ startText: "20:00", expiresAfterHours: 24 }));
        assert.equal(store.getPoll(gateway.sends[0].messageId)?.expiresAt, Date.UTC(2026, 11, 18, 19, 0));
    });

    test("expires after 1h counts from creation for free text", async () => {
        const { service, store, gateway, clock } = makeService();
        await service.createPoll(createInput({ startText: "irgendwann", expiresAfterHours: 1 }));
        assert.equal(store.getPoll(gateway.sends[0].messageId)?.expiresAt, clock.now() + HOUR);
    });

    test("'never' stores no Expiry", async () => {
        const { service, store, gateway } = makeService();
        await service.createPoll(createInput({ startText: "20:00", expiresAfterHours: null }));
        assert.equal(store.getPoll(gateway.sends[0].messageId)?.expiresAt, null);
    });
});

describe("create Poll: extras", () => {
    test("Poem and Lynn append a poem and a quote to the message text", async () => {
        const { service, gateway } = makeService();
        await service.createPoll(createInput({ poem: true, lynn: true }));
        const content = gateway.sends[0].render.content;
        assert.ok(poems.some((p) => content.includes(p)), "a poem is in the message");
        assert.ok(quotes.some((q) => content.includes(q)), "a quote is in the message");
    });

    test("without extras the message has neither poem nor quote", async () => {
        const { service, gateway } = makeService();
        await service.createPoll(createInput());
        const content = gateway.sends[0].render.content;
        assert.ok(!poems.some((p) => content.includes(p)));
        assert.ok(!quotes.some((q) => content.includes(q)));
    });
});
