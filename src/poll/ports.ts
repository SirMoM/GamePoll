/**
 * Ports the Poll service is constructed with. Production adapters live in
 * src/discord/; tests use test/helpers/fakes.ts.
 */

export interface Clock {
    /** Epoch milliseconds. */
    now(): number;
}

export interface RenderedField {
    name: string;
    value: string;
    inline: boolean;
}

export interface RenderedButton {
    customId: string;
    label: string;
    style: "success" | "secondary";
    disabled: boolean;
}

/** What the banner image shows; the gateway draws it (src/discord/banner.ts). */
export interface BannerSpec {
    game: string;
    /** Large time: German HH:MM when the Start time was recognized, else the Start text as written. */
    time: string;
    /** "in 2 Stunden", counted at render time; null without a recognized Start time. */
    relative: string | null;
    color: string;
}

/** A complete, discord.js-free description of a Poll message. */
export interface PollRender {
    content: string;
    /** A PNG attachment above the embed, re-rendered and replaced on every edit. */
    banner: BannerSpec;
    allowedMentions: { roles: string[] };
    embed: {
        title: string;
        color: string;
        thumbnail: string | null;
        fields: RenderedField[];
        footer: string | null;
        /** Epoch ms shown after the footer, in each viewer's local time (the Expiry). */
        timestamp: number | null;
    };
    buttons: RenderedButton[];
}

/** Thrown by `editPoll` when the Poll message no longer exists (Discord 404 Unknown Message). */
export class MessageGoneError extends Error {
    constructor(readonly messageId: string) {
        super(`Poll message ${messageId} is gone`);
        this.name = "MessageGoneError";
    }
}

export interface DiscordGateway {
    /** Posts a new Poll message and returns its message id. */
    sendPoll(channelId: string, render: PollRender): Promise<string>;
    /**
     * Replaces the Poll message's banner, embed and buttons (content and ping are left alone).
     * Throws MessageGoneError if the message was deleted; any other error counts as transient.
     */
    editPoll(channelId: string, messageId: string, render: PollRender): Promise<void>;
}

export const systemClock: Clock = { now: () => Date.now() };
