import { DatabaseSync } from "node:sqlite";
import { Clock, DiscordGateway, MessageGoneError, PollRender } from "../../src/poll/ports";
import { GameLookup, PollService } from "../../src/poll/PollService";
import { PollStore } from "../../src/store/PollStore";
import { openDatabase } from "../../src/store/database";
import { GameConfig } from "../../src/config/GamesConfig";

export class FakeClock implements Clock {
    constructor(private ms: number = Date.UTC(2026, 11, 17, 17, 0)) {}
    now(): number {
        return this.ms;
    }
    advance(ms: number): void {
        this.ms += ms;
    }
    set(ms: number): void {
        this.ms = ms;
    }
}

export type GatewayCall =
    | { kind: "send"; channelId: string; messageId: string; render: PollRender }
    | { kind: "edit"; channelId: string; messageId: string; render: PollRender };

/** Records every call. Edits can be told to fail (`failEdits`) or to find the message gone (`messageGone`). */
export class FakeGateway implements DiscordGateway {
    readonly calls: GatewayCall[] = [];
    private nextId = 1000;
    private editFailures = 0;
    private gone = false;

    /** The next `n` edits throw a transient error (still recorded as attempted). */
    failEdits(n: number): void {
        this.editFailures = n;
    }

    /** Every edit from now on finds the message deleted (Discord 404 Unknown Message). */
    messageGone(): void {
        this.gone = true;
    }

    async sendPoll(channelId: string, render: PollRender): Promise<string> {
        const messageId = String(this.nextId++);
        this.calls.push({ kind: "send", channelId, messageId, render });
        return messageId;
    }

    async editPoll(channelId: string, messageId: string, render: PollRender): Promise<void> {
        this.calls.push({ kind: "edit", channelId, messageId, render });
        if (this.gone) throw new MessageGoneError(messageId);
        if (this.editFailures > 0) {
            this.editFailures--;
            throw new Error("fake: edit failed");
        }
    }

    get sends() {
        return this.calls.filter((c) => c.kind === "send");
    }
    get edits() {
        return this.calls.filter((c) => c.kind === "edit");
    }
    lastRender(): PollRender {
        const last = this.calls[this.calls.length - 1];
        if (!last) throw new Error("gateway was never called");
        return last.render;
    }
}

export const ROLE_ID = "714530296296505344";

export function game(overrides: Partial<GameConfig> = {}): GameConfig {
    return { name: "Testspiel", tag: ROLE_ID, thumbnails: ["https://example.test/t.png"], rosterSize: -1, color: "#FF1493", ...overrides };
}

/** A service on a fresh `:memory:` store. `games` is mutable so tests can change config live. */
export function makeService(opts: { game?: GameConfig } = {}) {
    const db: DatabaseSync = openDatabase(":memory:");
    const store = new PollStore(db);
    const clock = new FakeClock();
    const gateway = new FakeGateway();
    const games: { current: GameConfig } = { current: opts.game ?? game() };
    const lookup: GameLookup = () => games.current;
    const service = new PollService({ store, clock, gateway, games: lookup });
    return { service, store, clock, gateway, games, db };
}

let userSeq = 0;
export function user(name: string, nickname?: string) {
    userSeq++;
    return { id: `u${userSeq}-${name}`, username: name.toLowerCase(), displayName: nickname ?? name };
}

export const HOUR = 60 * 60 * 1000;
