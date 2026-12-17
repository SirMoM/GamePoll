import { GameConfig } from "../config/GamesConfig";
import poems from "../config/poem.json";
import quotes from "../config/quotes.json";
import { PollStore } from "../store/PollStore";
import { Clock, DiscordGateway, PollRender } from "./ports";
import { nextAnswer } from "./answerRules";
import { renderPoll } from "./render";
import { DEFAULT_START_TEXT, parseStartTime } from "./startTime";
import { AnswerStatus, Player, Poll } from "./types";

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
    /** Free text as written; empty means 20:00. */
    startText: string;
    backupOnly?: boolean;
    /** Appends a random poem to the message text (creation only). */
    poem?: boolean;
    /** Appends a random Lynn quote to the message text (creation only). */
    lynn?: boolean;
    /** Hours until Expiry; null = never. Defaults to 3. */
    expiresAfterHours?: number | null;
}

export interface AnswerClickInput {
    messageId: string;
    /** displayName: server nickname, else global name. */
    user: { id: string; username: string; displayName: string };
    button: AnswerStatus;
}

const HOUR = 60 * 60 * 1000;

function pick(texts: string[]): string {
    return texts[Math.floor(Math.random() * texts.length)];
}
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
        const now = this.clock.now();
        const { id: userId, username, displayName } = input.user;
        const player: Player = { userId, username, displayName };

        const answers = this.store.answers(poll.messageId);
        const from = answers.find((a) => a.userId === player.userId)?.status ?? null;
        const to = nextAnswer({
            from,
            button: input.button,
            backupOnly: poll.backupOnly,
            rosterCount: answers.filter((a) => a.status === "roster").length,
            rosterSize: this.games(poll.roleId).rosterSize
        });
        if (to === "unchanged") return;

        this.store.transaction(() => {
            if (to) this.store.upsertAnswer(poll.messageId, player.userId, to, now);
            else this.store.deleteAnswer(poll.messageId, player.userId);
            const event = { messageId: poll.messageId, userId, at: now, fromStatus: from, toStatus: to };
            this.store.appendAnswerEvent(event);
            this.store.upsertPlayer(player);
        });

        await this.gateway.editPoll(poll.channelId, poll.messageId, this.render(poll));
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
