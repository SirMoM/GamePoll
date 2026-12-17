import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { HOUR, makeService, ROLE_ID, user } from "./helpers/fakes";

const CHANNEL = "c1";

async function setup() {
    const ctx = makeService();
    const poll = await ctx.service.createPoll({
        guildId: "g1",
        channelId: CHANNEL,
        roleId: ROLE_ID,
        creatorId: "creator",
        startText: "heute Abend"
    });
    return { ...ctx, poll };
}

describe("late click", () => {
    test("a click past the Expiry changes nothing, closes the Poll as expired and disables its buttons", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        const anna = user("Anna");
        await service.answerClick({ messageId: poll.messageId, user: anna, button: "roster" });
        clock.advance(3 * HOUR);
        const editsBefore = gateway.edits.length;

        await service.answerClick({ messageId: poll.messageId, user: user("Ben"), button: "roster" });

        assert.deepEqual(store.answers(poll.messageId).map((a) => a.userId), [anna.id]);
        assert.equal(store.answerEvents(poll.messageId).length, 1);
        const closed = store.getPoll(poll.messageId);
        assert.equal(closed?.closedReason, "expired");
        assert.equal(closed?.closedAt, clock.now());
        assert.equal(gateway.edits.length, editsBefore + 1);
        const render = gateway.lastRender();
        assert.ok(render.buttons.every((b) => b.disabled));
        assert.match(render.embed.fields[0].value, new RegExp(anna.id));
    });
});

describe("ignored clicks", () => {
    test("a click on a Closed Poll changes no data and only re-sends the disabled buttons", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        clock.advance(3 * HOUR);
        await service.answerClick({ messageId: poll.messageId, user: user("Anna"), button: "roster" });
        const closedAt = store.getPoll(poll.messageId)?.closedAt;
        const callsBefore = gateway.calls.length;
        clock.advance(HOUR);

        await service.answerClick({ messageId: poll.messageId, user: user("Ben"), button: "backup" });

        assert.equal(gateway.calls.length, callsBefore + 1);
        assert.equal(gateway.calls[callsBefore].kind, "edit");
        assert.ok(gateway.lastRender().buttons.every((b) => b.disabled));
        assert.deepEqual(store.answers(poll.messageId), []);
        assert.deepEqual(store.answerEvents(poll.messageId), []);
        assert.equal(store.getPoll(poll.messageId)?.closedAt, closedAt);
    });

    test("a click on a Poll Closed as deleted edits nothing", async () => {
        const { service, store, gateway, poll } = await setup();
        await service.messageDeleted(poll.messageId);
        const callsBefore = gateway.calls.length;

        await service.answerClick({ messageId: poll.messageId, user: user("Ben"), button: "roster" });

        assert.equal(gateway.calls.length, callsBefore);
        assert.deepEqual(store.answers(poll.messageId), []);
    });

    test("a click on a message with no Poll row changes nothing", async () => {
        const { service, store, gateway } = makeService();

        await service.answerClick({ messageId: "pre-update-message", user: user("Anna"), button: "roster" });

        assert.equal(gateway.calls.length, 0);
        assert.equal(store.getPoll("pre-update-message"), null);
        assert.deepEqual(store.answerEvents("pre-update-message"), []);
    });
});

describe("sweep", () => {
    test("closes expired open Polls as expired and disables their buttons, leaving the rest open", async () => {
        const { service, store, clock, gateway, poll: old } = await setup();
        clock.advance(2 * HOUR);
        const fresh = await service.createPoll({ guildId: "g1", channelId: CHANNEL, roleId: ROLE_ID, creatorId: "c", startText: "später" });
        clock.advance(HOUR);
        const callsBefore = gateway.calls.length;

        await service.sweep();

        assert.equal(store.getPoll(old.messageId)?.closedReason, "expired");
        assert.equal(store.getPoll(fresh.messageId)?.closedAt, null);
        const edits = gateway.calls.slice(callsBefore);
        assert.equal(edits.length, 1);
        assert.equal(edits[0].kind, "edit");
        assert.equal(edits[0].messageId, old.messageId);
        assert.ok(edits[0].render.buttons.every((b) => b.disabled));
    });

    test("leaves Polls that never expire and Polls already Closed alone", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        // createPoll has no "never" option yet (#37), so the Poll is stored directly.
        store.insertPoll({ ...poll, messageId: "never", expiresAt: null });
        clock.advance(3 * HOUR);
        await service.sweep();
        const closedAt = store.getPoll(poll.messageId)?.closedAt;
        const callsBefore = gateway.calls.length;
        clock.advance(HOUR);

        await service.sweep();

        assert.equal(gateway.calls.length, callsBefore);
        assert.equal(store.getPoll(poll.messageId)?.closedAt, closedAt);
        assert.equal(store.getPoll("never")?.closedAt, null);
    });
});

describe("Poll message deleted", () => {
    test("closes the Poll as deleted, keeps its rows and edits nothing", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        const anna = user("Anna");
        await service.answerClick({ messageId: poll.messageId, user: anna, button: "roster" });
        clock.advance(HOUR);
        const callsBefore = gateway.calls.length;

        await service.messageDeleted(poll.messageId);

        const closed = store.getPoll(poll.messageId);
        assert.equal(closed?.closedReason, "deleted");
        assert.equal(closed?.closedAt, clock.now());
        assert.deepEqual(store.answers(poll.messageId).map((a) => a.userId), [anna.id]);
        assert.equal(store.answerEvents(poll.messageId).length, 1);
        assert.equal(gateway.calls.length, callsBefore);
    });

    test("keeps the closed_reason of an already Closed Poll and ignores unknown messages", async () => {
        const { service, store, clock, poll } = await setup();
        clock.advance(3 * HOUR);
        await service.sweep();

        await service.messageDeleted(poll.messageId);
        await service.messageDeleted("not-a-poll");

        assert.equal(store.getPoll(poll.messageId)?.closedReason, "expired");
        assert.equal(store.getPoll("not-a-poll"), null);
    });
});
