import { GameConfig } from "../config/GamesConfig";
import { PollStore } from "../store/PollStore";
import { Clock, DiscordGateway, MessageGoneError, PollRender } from "./ports";
import { nextAnswer } from "./answerRules";
import { renderPoll } from "./render";
import { Answer, AnswerStatus, Player, Poll } from "./types";

/** Game config by role id, read live on every render and click. */
export type GameLookup = (roleId: string) => GameConfig;

export interface PollServiceDeps {
    store: PollStore;
    clock: Clock;
    gateway: DiscordGateway;
    games: GameLookup;
    /** Embed title; defaults to the general config title. */
    title?: string;
}

export interface CreatePollInput {
    guildId: string;
    channelId: string;
    roleId: string;
    creatorId: string;
    startText: string;
    backupOnly?: boolean;
}

export interface AnswerClickInput {
    messageId: string;
    /** displayName: server nickname, else global name. */
    user: { id: string; username: string; displayName: string };
    button: AnswerStatus;
}

const HOUR = 60 * 60 * 1000;
export const DEFAULT_EXPIRY_MS = 3 * HOUR;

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
        const draft: Poll = {
            messageId: "",
            guildId: input.guildId,
            channelId: input.channelId,
            roleId: input.roleId,
            creatorId: input.creatorId,
            startText: input.startText,
            startAt: null,
            expiresAt: now + DEFAULT_EXPIRY_MS,
            backupOnly: input.backupOnly ?? false,
            createdAt: now,
            closedAt: null,
            closedReason: null
        };
        const messageId = await this.gateway.sendPoll(input.channelId, this.render(draft));
        const poll = { ...draft, messageId };
        this.store.insertPoll(poll);
        return poll;
    }

    async answerClick(input: AnswerClickInput): Promise<void> {
        const poll = this.store.getPoll(input.messageId);
        if (!poll) return;
        const now = this.clock.now();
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
     * A message that is gone (404) soft-closes the Poll as `deleted` instead.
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

    private render(poll: Poll): PollRender {
        return renderPoll({
            poll,
            answers: poll.messageId ? this.store.answers(poll.messageId) : [],
            game: this.games(poll.roleId),
            title: this.title
        });
    }
}
