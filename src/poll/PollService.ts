import { GameConfig } from "../config/GamesConfig";
import poems from "../config/poem.json";
import quotes from "../config/quotes.json";
import { PollStore } from "../store/PollStore";
import { Clock, DiscordGateway, MessageGoneError, PollRender } from "./ports";
import { nextAnswer } from "./answerRules";
import { renderPoll } from "./render";
import { DEFAULT_START_TEXT, parseStartTime } from "./startTime";
import { Answer, AnswerStatus, ClosedReason, Player, Poll } from "./types";

/** Game config by role id, read live on every render and click. */
export type GameLookup = (roleId: string) => GameConfig;

export interface PollServiceDeps {
    store: PollStore;
    clock: Clock;
    gateway: DiscordGateway;
    games: GameLookup;
    /** Embed title; defaults to "GamePoll" (production passes the general config title). */
    title?: string;
}

export interface CreatePollInput {
    guildId: string;
    channelId: string;
    roleId: string;
    creatorId: string;
    /** Free text as written; empty means DEFAULT_START_TEXT. */
    startText: string;
    backupOnly?: boolean;
    /** Appends a random poem to the message text (creation only). */
    poem?: boolean;
    /** Appends a random Lynn quote to the message text (creation only). */
    lynn?: boolean;
    /** Hours until Expiry; null = never. Defaults to DEFAULT_EXPIRY_HOURS. */
    expiresAfterHours?: number | null;
}

export interface AnswerClickInput {
    messageId: string;
    /** displayName: server nickname, else global name. */
    user: { id: string; username: string; displayName: string };
    button: AnswerStatus;
}

export interface CancelInput {
    messageId: string;
    userId: string;
    /** Whether the acting user has Manage Messages in the Poll's channel. */
    canManageMessages: boolean;
}

const HOUR = 60 * 60 * 1000;

function pick(texts: string[]): string {
    return texts[Math.floor(Math.random() * texts.length)];
}
export const DEFAULT_EXPIRY_HOURS = 3;
const DEFAULT_EXPIRY_MS = DEFAULT_EXPIRY_HOURS * HOUR;
export const SWEEP_INTERVAL_MS = 5 * 60 * 1000;

function isExpired(poll: Poll, now: number): boolean {
    return poll.expiresAt !== null && now >= poll.expiresAt;
}

/** Owns every Poll rule. discord.js handlers only translate interactions into these calls. */
export class PollService {
    private readonly store: PollStore;
    private readonly clock: Clock;
    private readonly gateway: DiscordGateway;
    private readonly games: GameLookup;
    private readonly title: string;

    constructor(deps: PollServiceDeps) {
        this.store = deps.store;
        this.clock = deps.clock;
        this.gateway = deps.gateway;
        this.games = deps.games;
        this.title = deps.title ?? "GamePoll";
    }

    async createPoll(input: CreatePollInput): Promise<Poll> {
        const now = this.clock.now();
        const startText = input.startText.trim() || DEFAULT_START_TEXT;
        const startAt = parseStartTime(startText, now);
        const hours = input.expiresAfterHours;
        const expiresAfter = hours === undefined ? DEFAULT_EXPIRY_MS : hours === null ? null : hours * HOUR;
        const draft: Poll = {
            messageId: "",
            guildId: input.guildId,
            channelId: input.channelId,
            roleId: input.roleId,
            creatorId: input.creatorId,
            startText,
            startAt,
            expiresAt: expiresAfter === null ? null : (startAt ?? now) + expiresAfter,
            backupOnly: input.backupOnly ?? false,
            createdAt: now,
            closedAt: null,
            closedReason: null
        };
        const render = this.render(draft);
        const extras = [input.poem && pick(poems), input.lynn && pick(quotes)].filter((t): t is string => !!t);
        const content = [render.content, ...extras].join("\n\n");
        const messageId = await this.gateway.sendPoll(input.channelId, { ...render, content });
        const poll = { ...draft, messageId };
        this.store.insertPoll(poll);
        return poll;
    }

    async answerClick(input: AnswerClickInput): Promise<void> {
        const poll = this.store.getPoll(input.messageId);
        if (!poll) return;
        if (poll.closedAt !== null) {
            await this.repairClosedButtons(poll);
            return;
        }
        const now = this.clock.now();
        if (isExpired(poll, now)) {
            await this.closePoll(poll, "expired");
            return;
        }
        const { id: userId, username, displayName } = input.user;
        const player: Player = { userId, username, displayName };

        const answers = this.store.answers(poll.messageId);
        const previous = answers.find((a) => a.userId === player.userId) ?? null;
        const from = previous?.status ?? null;
        const to = nextAnswer({
            from,
            button: input.button,
            backupOnly: poll.backupOnly,
            rosterCount: answers.filter((a) => a.status === "roster").length,
            rosterSize: this.games(poll.roleId).rosterSize
        });
        if (to === "unchanged") return;

        const eventId = this.store.transaction(() => {
            if (to) this.store.upsertAnswer(poll.messageId, player.userId, to, now);
            else this.store.deleteAnswer(poll.messageId, player.userId);
            const event = { messageId: poll.messageId, userId, at: now, fromStatus: from, toStatus: to };
            const id = this.store.appendAnswerEvent(event);
            this.store.upsertPlayer(player);
            return id;
        });

        try {
            await this.editWithRetry(poll);
        } catch (error) {
            this.undoClick(poll.messageId, userId, previous, eventId);
            throw error;
        }
    }

    /**
     * A click on a Closed Poll changes no data, but re-sends its disabled buttons:
     * a close edit that failed twice left them enabled, and this repairs it.
     */
    private async repairClosedButtons(poll: Poll): Promise<void> {
        if (poll.closedReason === "deleted") return;
        await this.editWithRetry(poll);
    }

    /** Restores the previous Answer and deletes the click's event row: the only exception to append-only. */
    private undoClick(messageId: string, userId: string, previous: Answer | null, eventId: number): void {
        this.store.transaction(() => {
            if (previous) this.store.upsertAnswer(messageId, userId, previous.status, previous.updatedAt);
            else this.store.deleteAnswer(messageId, userId);
            this.store.deleteAnswerEvent(eventId);
        });
    }

    /**
     * Edits the Poll message with one retry; a second failure propagates.
     * A message that is gone (404) soft-closes the Poll as `deleted` instead
     * (a Poll that is already Closed keeps its reason). During a click the
     * Answer and its event row are deliberately kept, not undone: nobody can
     * see a deleted message, so there is nothing to keep consistent with.
     */
    private async editWithRetry(poll: Poll): Promise<void> {
        for (let attempt = 1; ; attempt++) {
            try {
                await this.gateway.editPoll(poll.channelId, poll.messageId, this.render(poll));
                return;
            } catch (error) {
                if (error instanceof MessageGoneError) {
                    this.store.closePoll(poll.messageId, "deleted", this.clock.now());
                    return;
                }
                if (attempt === 2) throw error;
            }
        }
    }

    /**
     * Creator or Manage Messages only, open Polls only; anything else is silently ignored.
     * A Poll past its Expiry that the sweep has not reached yet closes as `expired`.
     */
    async cancel(input: CancelInput): Promise<void> {
        const poll = this.store.getPoll(input.messageId);
        if (!poll) return;
        if (poll.creatorId !== input.userId && !input.canManageMessages) return;
        await this.closePoll(poll, isExpired(poll, this.clock.now()) ? "expired" : "cancelled");
    }

    /**
     * Closes every expired open Poll and disables its buttons. Runs every
     * SWEEP_INTERVAL_MS and once at boot; late clicks are checked on their own,
     * so correctness never depends on it. One Poll's failure does not stop the
     * rest; failures are thrown together at the end.
     */
    async sweep(): Promise<void> {
        const failures: unknown[] = [];
        for (const poll of this.store.expiredOpenPolls(this.clock.now())) {
            try {
                await this.closePoll(poll, "expired");
            } catch (error) {
                failures.push(error);
            }
        }
        if (failures.length > 0) throw new AggregateError(failures, `sweep: ${failures.length} Poll(s) failed to close cleanly`);
    }

    /** Soft-closes the Poll of a deleted message as `deleted`; its rows are kept. */
    async messageDeleted(messageId: string): Promise<void> {
        const poll = this.store.getPoll(messageId);
        if (poll) await this.closePoll(poll, "deleted");
    }

    /**
     * Closes an open Poll for `reason` and, unless its message is gone, disables
     * its buttons. A Poll that is already Closed keeps its first reason.
     */
    private async closePoll(poll: Poll, reason: ClosedReason): Promise<void> {
        const now = this.clock.now();
        if (!this.store.closePoll(poll.messageId, reason, now)) return;
        if (reason === "deleted") return;
        const closed: Poll = { ...poll, closedAt: now, closedReason: reason };
        await this.editWithRetry(closed);
    }

    private render(poll: Poll): PollRender {
        const answers = poll.messageId ? this.store.answers(poll.messageId) : [];
        const players = new Map<string, Player>();
        for (const a of answers) {
            const p = this.store.getPlayer(a.userId);
            if (p) players.set(p.userId, p);
        }
        return renderPoll({ poll, answers, players, game: this.games(poll.roleId), title: this.title, now: this.clock.now() });
    }
}
