import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { game, HOUR, makeService, ROLE_ID, user } from "./helpers/fakes";

const GUILD = "g1";
const CHANNEL = "c1";

function createInput(overrides: Record<string, unknown> = {}) {
    return { guildId: GUILD, channelId: CHANNEL, roleId: ROLE_ID, creatorId: "creator", startText: "20:00", ...overrides };
}

describe("create Poll", () => {
    test("sends the Poll message pinging the role and persists the Poll with a 3h Expiry", async () => {
        const { service, store, clock, gateway } = makeService();

        const poll = await service.createPoll(createInput({ startText: "später" }));

        assert.equal(gateway.sends.length, 1);
        const sent = gateway.sends[0];
        assert.equal(sent.channelId, CHANNEL);
        assert.match(sent.render.content, new RegExp(`<@&${ROLE_ID}>`));
        assert.match(sent.render.content, /später/);
        assert.deepEqual(sent.render.allowedMentions, { roles: [ROLE_ID] });

        const stored = store.getPoll(sent.messageId);
        assert.deepEqual(stored, poll);
        assert.equal(stored?.guildId, GUILD);
        assert.equal(stored?.creatorId, "creator");
        assert.equal(stored?.createdAt, clock.now());
        assert.equal(stored?.expiresAt, clock.now() + 3 * HOUR);
        assert.equal(stored?.startAt, null);
        assert.equal(stored?.closedReason, null);
    });
});

describe("answer click", () => {
    async function setup(opts: Parameters<typeof makeService>[0] = {}, pollInput: Record<string, unknown> = {}) {
        const ctx = makeService(opts);
        const poll = await ctx.service.createPoll(createInput(pollInput));
        return { ...ctx, poll };
    }

    function rosterField(render: { embed: { fields: { name: string; value: string }[] } }) {
        return render.embed.fields[0];
    }
    function backupField(render: { embed: { fields: { name: string; value: string }[] } }) {
        return render.embed.fields[1];
    }

    test("'Bin dabei' puts the Player on the Roster, records the join and caches the Player", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        const alice = user("Alice", "Ali");

        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });

        assert.deepEqual(store.answers(poll.messageId), [{ userId: alice.id, status: "roster", updatedAt: clock.now() }]);
        assert.deepEqual(
            store.answerEvents(poll.messageId).map((e) => [e.userId, e.fromStatus, e.toStatus, e.at]),
            [[alice.id, null, "roster", clock.now()]]
        );
        assert.deepEqual(store.getPlayer(alice.id), { userId: alice.id, username: "alice", displayName: "Ali" });

        assert.equal(gateway.edits.length, 1);
        const edit = gateway.edits[0];
        assert.equal(edit.messageId, poll.messageId);
        assert.equal(edit.channelId, CHANNEL);
        assert.equal(rosterField(edit.render).name, "Roster (1/∞)");
        assert.equal(rosterField(edit.render).value, `<@${alice.id}>`);
        assert.equal(backupField(edit.render).name, "Backup (0)");
    });

    test("clicking the same button again removes the Answer and records the leave", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        const alice = user("Alice");
        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });
        clock.advance(1000);

        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });

        assert.deepEqual(store.answers(poll.messageId), []);
        assert.deepEqual(
            store.answerEvents(poll.messageId).map((e) => [e.fromStatus, e.toStatus]),
            [[null, "roster"], ["roster", null]]
        );
        assert.equal(rosterField(gateway.lastRender()).name, "Roster (0/∞)");
        assert.equal(rosterField(gateway.lastRender()).value, "...");
    });

    test("clicking the other button moves the Answer, so a Player is on at most one list", async () => {
        const { service, store, clock, gateway, poll } = await setup();
        const alice = user("Alice");
        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });
        clock.advance(1000);

        await service.answerClick({ messageId: poll.messageId, user: alice, button: "backup" });

        assert.deepEqual(store.answers(poll.messageId), [{ userId: alice.id, status: "backup", updatedAt: clock.now() }]);
        assert.deepEqual(
            store.answerEvents(poll.messageId).map((e) => [e.fromStatus, e.toStatus]),
            [[null, "roster"], ["roster", "backup"]]
        );
        assert.equal(rosterField(gateway.lastRender()).value, "...");
        assert.equal(backupField(gateway.lastRender()).name, "Backup (1)");
        assert.equal(backupField(gateway.lastRender()).value, `<@${alice.id}>`);
    });

    test("'Bin dabei' on a full Roster lands on the Backup", async () => {
        const { service, store, gateway, poll } = await setup({ game: game({ rosterSize: 1 }) });
        const [alice, bob] = [user("Alice"), user("Bob")];
        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });

        await service.answerClick({ messageId: poll.messageId, user: bob, button: "roster" });

        assert.deepEqual(store.answers(poll.messageId).map((a) => [a.userId, a.status]), [[alice.id, "roster"], [bob.id, "backup"]]);
        assert.deepEqual(store.answerEvents(poll.messageId).at(-1)?.toStatus, "backup");
        assert.equal(rosterField(gateway.lastRender()).name, "Roster (1/1)");
        assert.equal(backupField(gateway.lastRender()).value, `<@${bob.id}>`);
    });

    test("a Backup Player clicking 'Bin dabei' on a full Roster stays on the Backup, nothing recorded", async () => {
        const { service, store, gateway, poll } = await setup({ game: game({ rosterSize: 1 }) });
        const [alice, bob] = [user("Alice"), user("Bob")];
        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });
        await service.answerClick({ messageId: poll.messageId, user: bob, button: "backup" });
        const events = store.answerEvents(poll.messageId).length;
        const edits = gateway.edits.length;

        await service.answerClick({ messageId: poll.messageId, user: bob, button: "roster" });

        assert.deepEqual(store.getAnswer(poll.messageId, bob.id)?.status, "backup");
        assert.equal(store.answerEvents(poll.messageId).length, events);
        assert.equal(gateway.edits.length, edits);
    });

    test("nobody is promoted from the Backup when a Roster spot frees up", async () => {
        const { service, store, poll } = await setup({ game: game({ rosterSize: 1 }) });
        const [alice, bob] = [user("Alice"), user("Bob")];
        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });
        await service.answerClick({ messageId: poll.messageId, user: bob, button: "roster" });

        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });

        assert.deepEqual(store.answers(poll.messageId).map((a) => [a.userId, a.status]), [[bob.id, "backup"]]);
    });

    test("roster size is read live from config, and a shrinking cap evicts nobody", async () => {
        const { service, store, games, gateway, poll } = await setup({ game: game({ rosterSize: 3 }) });
        const [alice, bob, carol] = [user("Alice"), user("Bob"), user("Carol")];
        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });
        await service.answerClick({ messageId: poll.messageId, user: bob, button: "roster" });

        games.current = game({ rosterSize: 1 });
        await service.answerClick({ messageId: poll.messageId, user: carol, button: "roster" });

        assert.deepEqual(
            store.answers(poll.messageId).map((a) => [a.userId, a.status]),
            [[alice.id, "roster"], [bob.id, "roster"], [carol.id, "backup"]]
        );
        assert.equal(rosterField(gateway.lastRender()).name, "Roster (2/1)");
    });

    test("on a Backup-only Poll every answer lands on the Backup", async () => {
        const { service, store, poll } = await setup({}, { backupOnly: true });
        const alice = user("Alice");

        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });

        assert.deepEqual(store.getAnswer(poll.messageId, alice.id)?.status, "backup");
        assert.equal(store.getPoll(poll.messageId)?.backupOnly, true);
    });

    test("the Player's names are overwritten on every Answer change", async () => {
        const { service, store, poll } = await setup();
        const alice = user("Alice", "Ali");
        await service.answerClick({ messageId: poll.messageId, user: alice, button: "roster" });

        await service.answerClick({ messageId: poll.messageId, user: { ...alice, username: "alice2", displayName: "Alicia" }, button: "backup" });

        assert.deepEqual(store.getPlayer(alice.id), { userId: alice.id, username: "alice2", displayName: "Alicia" });
    });

    test("a click on a message without a Poll row is ignored", async () => {
        const { service, store, gateway } = await setup();
        const alice = user("Alice");
        const callsBefore = gateway.calls.length;

        await service.answerClick({ messageId: "legacy-message", user: alice, button: "roster" });

        assert.equal(gateway.calls.length, callsBefore);
        assert.deepEqual(store.answers("legacy-message"), []);
        assert.equal(store.getPlayer(alice.id), null);
    });
});
