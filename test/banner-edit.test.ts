import { strict as assert } from "node:assert";
import { describe, test } from "node:test";
import { Client } from "discord.js";
import { DiscordJsGateway } from "../src/discord/DiscordJsGateway";
import { HOUR, makeService, ROLE_ID, user } from "./helpers/fakes";

/** A discord.js Client stand-in that records `messages.edit` payloads. */
function recordingClient() {
    const edits: { messageId: string; payload: Record<string, unknown> }[] = [];
    const channel = {
        isTextBased: () => true,
        messages: {
            edit: async (messageId: string, payload: Record<string, unknown>) => {
                edits.push({ messageId, payload });
            }
        }
    };
    const client = { channels: { fetch: async () => channel } } as unknown as Client;
    return { client, edits };
}

describe("banner on edits", () => {
    test("every edit hands the gateway a banner whose relative time counts from the edit", async () => {
        const { service, clock, gateway } = makeService();
        const poll = await service.createPoll({ guildId: "g1", channelId: "c1", roleId: ROLE_ID, creatorId: "c", startText: "20:00" });
        assert.equal(gateway.lastRender().banner.relative, "in 2 Stunden");

        clock.advance(HOUR + 15 * 60_000);
        await service.answerClick({ messageId: poll.messageId, user: user("Anna"), button: "roster" });

        assert.equal(gateway.lastRender().banner.relative, "in 45 Minuten");
    });

    test("the production gateway replaces the banner attachment on every edit", async () => {
        const { service, gateway: fake } = makeService();
        await service.createPoll({ guildId: "g1", channelId: "c1", roleId: ROLE_ID, creatorId: "c", startText: "20:00" });
        const { client, edits } = recordingClient();

        await new DiscordJsGateway(client).editPoll("c1", "m1", fake.lastRender());

        assert.equal(edits.length, 1);
        const { payload } = edits[0];
        assert.deepEqual(payload.attachments, [], "old attachments are dropped");
        assert.equal((payload.files as unknown[]).length, 1, "a freshly rendered banner is attached");
    });
});
