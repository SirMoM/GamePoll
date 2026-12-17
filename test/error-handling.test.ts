import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { HOUR, makeService, ROLE_ID, user } from "./helpers/fakes";

async function setup() {
    const ctx = makeService();
    const poll = await ctx.service.createPoll({
        guildId: "g1",
        channelId: "c1",
        roleId: ROLE_ID,
        creatorId: "creator",
        startText: "20:00"
    });
    return { ...ctx, poll };
}

describe("failed message edit", () => {
    test("an edit that fails once is retried and the click stands", async () => {
        const { service, store, gateway, poll } = await setup();
        const alice = user("Alice");
        gateway.failEdits(1);

        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });

        assert.equal(gateway.edits.length, 2);
        assert.equal(gateway.edits[1].render.buttons[0].label, gateway.edits[0].render.buttons[0].label);
        assert.equal(store.getAnswer(poll.messageId, alice.id)?.status, "roster");
        assert.equal(store.answerEvents(poll.messageId).length, 1);
    });

    test("an edit that fails twice undoes the click: the previous Answer is back and its event row is gone", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        const alice = user("Alice");
        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });
        const before = store.answers(poll.messageId);
        const eventsBefore = store.answerEvents(poll.messageId);
        clock.advance(60_000);
        gateway.failEdits(2);

        await assert.rejects(service.answerClick({ messageId: poll.messageId, user: alice, button: "backup" }));

        assert.equal(gateway.edits.length, 3);
        assert.deepEqual(store.answers(poll.messageId), before);
        assert.deepEqual(store.answerEvents(poll.messageId), eventsBefore);
    });

    test("an undone first join leaves the Player without an Answer", async () => {
        const { service, store, gateway, poll } = await setup();
        const alice = user("Alice");
        gateway.failEdits(2);

        await assert.rejects(service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" }));

        assert.deepEqual(store.answers(poll.messageId), []);
        assert.deepEqual(store.answerEvents(poll.messageId), []);
    });

    test("an edit that finds the message gone (404) soft-closes the Poll as deleted, without retrying, and the click's Answer stays", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        const alice = user("Alice");
        gateway.messageGone();
        clock.advance(60_000);

        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });

        assert.equal(gateway.edits.length, 1);
        const closed = store.getPoll(poll.messageId);
        assert.equal(closed?.closedReason, "deleted");
        assert.equal(closed?.closedAt, clock.now());
        // Deliberately not undone: nobody can see a deleted message.
        assert.equal(store.getAnswer(poll.messageId, alice.id)?.status, "roster");
        assert.equal(store.answerEvents(poll.messageId).length, 1);
    });
});

describe("failed close edit", () => {
    test("disabling the buttons of a swept Poll is retried once when the edit fails", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        clock.advance(24 * HOUR);
        gateway.failEdits(1);

        await service.sweep();

        assert.equal(store.getPoll(poll.messageId)?.closedReason, "expired");
        assert.equal(gateway.edits.length, 2);
        assert.ok(gateway.lastRender().buttons.every((b) => b.disabled));
    });

    test("a close edit that finds the message gone keeps the Poll's first close reason", async () => {
        const { service, store, gateway, poll } = await setup();
        gateway.messageGone();

        await service.cancel({ messageId: poll.messageId, userId: "creator", canManageMessages: false });

        assert.equal(gateway.edits.length, 1);
        assert.equal(store.getPoll(poll.messageId)?.closedReason, "cancelled");
    });
});

describe("close edits that keep failing", () => {
    test("one Poll whose close edit fails does not stop the sweep from closing the others", async () => {
        const { service, store, clock, gateway, poll: first } = await setup();
        const second = await service.createPoll({ guildId: "g1", channelId: "c1", roleId: ROLE_ID, creatorId: "c", startText: "20:00" });
        clock.advance(24 * HOUR);
        gateway.failEdits(2);

        await assert.rejects(service.sweep());

        assert.equal(store.getPoll(first.messageId)?.closedReason, "expired");
        assert.equal(store.getPoll(second.messageId)?.closedReason, "expired");
        const last = gateway.edits[gateway.edits.length - 1];
        assert.equal(last.messageId, second.messageId);
        assert.ok(last.render.buttons.every((b) => b.disabled));
    });

    test("a Poll Closed in the store whose buttons stayed enabled gets them disabled by the next click", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        clock.advance(24 * HOUR);
        gateway.failEdits(2);
        await assert.rejects(service.sweep());
        const callsBefore = gateway.calls.length;

        await service.answerClick({ messageId: poll.messageId, user: user("Anna"), button: "roster" });

        assert.equal(gateway.calls.length, callsBefore + 1);
        assert.ok(gateway.lastRender().buttons.every((b) => b.disabled));
        assert.deepEqual(store.answers(poll.messageId), []);
        assert.equal(store.getPoll(poll.messageId)?.closedReason, "expired");
    });
});
