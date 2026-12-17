import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { makeService, ROLE_ID, user } from "./helpers/fakes";

const CREATOR = "creator";

async function setup() {
    const ctx = makeService();
    const poll = await ctx.service.createPoll({
        guildId: "g1",
        channelId: "c1",
        roleId: ROLE_ID,
        creatorId: CREATOR,
        startText: "20:00"
    });
    return { ...ctx, poll };
}

describe("cancel", () => {
    test("the creator cancels an open Poll: closed as cancelled, buttons disabled, 'Abgesagt' shown, no new ping", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        const alice = user("Alice");
        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });
        clock.advance(60_000);

        await service.cancel({ messageId: poll.messageId, userId: CREATOR, canManageMessages: false });

        const stored = store.getPoll(poll.messageId);
        assert.equal(stored?.closedReason, "cancelled");
        assert.equal(stored?.closedAt, clock.now());
        // Data is kept.
        assert.deepEqual(store.answers(poll.messageId).map((a) => a.userId), [alice.id]);

        const last = gateway.calls[gateway.calls.length - 1];
        assert.equal(last.kind, "edit");
        assert.equal(last.messageId, poll.messageId);
        assert.ok(last.render.buttons.every((b) => b.disabled));
        assert.match(JSON.stringify(last.render.embed), /Abgesagt/);
        // editPoll never touches content, so no re-ping; exactly one message was ever sent.
        assert.equal(gateway.sends.length, 1);
    });

    test("a moderator with Manage Messages cancels someone else's Poll", async () => {
        const { service, store, poll } = await setup();

        await service.cancel({ messageId: poll.messageId, userId: "mod", canManageMessages: true });

        assert.equal(store.getPoll(poll.messageId)?.closedReason, "cancelled");
    });

    test("anyone else is silently ignored: the Poll stays open and the message is untouched", async () => {
        const { service, store, gateway, poll } = await setup();
        const callsBefore = gateway.calls.length;

        await service.cancel({ messageId: poll.messageId, userId: "stranger", canManageMessages: false });

        const stored = store.getPoll(poll.messageId);
        assert.equal(stored?.closedReason, null);
        assert.equal(stored?.closedAt, null);
        assert.equal(gateway.calls.length, callsBefore);
    });

    for (const reason of ["expired", "deleted"] as const) {
        test(`a Poll Closed as ${reason} keeps its closed_reason and is not edited`, async () => {
            const { service, store, clock, gateway, poll } = await setup();
            const closedAt = clock.now();
            store.closePoll(poll.messageId, reason, closedAt);
            clock.advance(60_000);
            const callsBefore = gateway.calls.length;

            await service.cancel({ messageId: poll.messageId, userId: CREATOR, canManageMessages: true });

            const stored = store.getPoll(poll.messageId);
            assert.equal(stored?.closedReason, reason);
            assert.equal(stored?.closedAt, closedAt);
            assert.equal(gateway.calls.length, callsBefore);
        });
    }

    test("cancelling a Poll past its Expiry that the sweep has not reached closes it as expired", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        clock.set(poll.expiresAt! + 60_000);

        await service.cancel({ messageId: poll.messageId, userId: CREATOR, canManageMessages: false });

        const stored = store.getPoll(poll.messageId);
        assert.equal(stored?.closedReason, "expired");
        assert.equal(stored?.closedAt, clock.now());
        const render = gateway.lastRender();
        assert.ok(render.buttons.every((b) => b.disabled));
        assert.doesNotMatch(JSON.stringify(render.embed), /Abgesagt/);
    });

    test("cancelling twice edits the message only once", async () => {
        const { service, gateway, poll } = await setup();

        await service.cancel({ messageId: poll.messageId, userId: CREATOR, canManageMessages: false });
        await service.cancel({ messageId: poll.messageId, userId: CREATOR, canManageMessages: false });

        assert.equal(gateway.edits.length, 1);
    });

    test("a message with no Poll row is ignored", async () => {
        const { service, gateway } = await setup();
        const callsBefore = gateway.calls.length;

        await service.cancel({ messageId: "not-a-poll", userId: CREATOR, canManageMessages: true });

        assert.equal(gateway.calls.length, callsBefore);
    });
});
