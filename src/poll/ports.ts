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

/** A complete, discord.js-free description of a Poll message. */
export interface PollRender {
    content: string;
    allowedMentions: { roles: string[] };
    embed: {
        title: string;
        color: string;
        thumbnail: string | null;
        fields: RenderedField[];
        footer: string | null;
    };
    buttons: RenderedButton[];
}

export interface DiscordGateway {
    /** Posts a new Poll message and returns its message id. */
    sendPoll(channelId: string, render: PollRender): Promise<string>;
    /** Replaces the Poll message's embed and buttons (content and ping are left alone). */
    editPoll(channelId: string, messageId: string, render: PollRender): Promise<void>;
}

export const systemClock: Clock = { now: () => Date.now() };
