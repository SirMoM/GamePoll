import { ActionRowBuilder, ButtonBuilder, ButtonStyle, Client, DiscordAPIError, EmbedBuilder, HexColorString } from "discord.js";
import { DiscordGateway, MessageGoneError, PollRender } from "../poll/ports";

/** Production DiscordGateway: turns a PollRender into discord.js payloads. */
export class DiscordJsGateway implements DiscordGateway {
    constructor(private readonly client: Client) {}

    async sendPoll(channelId: string, render: PollRender): Promise<string> {
        const channel = await this.client.channels.fetch(channelId);
        if (!channel?.isSendable()) throw new Error(`Channel ${channelId} is not sendable`);
        const message = await channel.send({
            content: render.content,
            allowedMentions: { roles: render.allowedMentions.roles },
            embeds: [embedOf(render)],
            components: [buttonsOf(render)]
        });
        return message.id;
    }

    async editPoll(channelId: string, messageId: string, render: PollRender): Promise<void> {
        try {
            const channel = await this.client.channels.fetch(channelId);
            if (!channel?.isTextBased()) throw new Error(`Channel ${channelId} is not text based`);
            await channel.messages.edit(messageId, { embeds: [embedOf(render)], components: [buttonsOf(render)] });
        } catch (error) {
            // 404: Unknown Message, or the whole channel is gone.
            if (error instanceof DiscordAPIError && error.status === 404) throw new MessageGoneError(messageId);
            throw error;
        }
    }
}

function embedOf(render: PollRender): EmbedBuilder {
    const { embed } = render;
    const builder = new EmbedBuilder()
        .setTitle(embed.title)
        .setColor(embed.color as HexColorString)
        .setFields(embed.fields);
    if (embed.thumbnail) builder.setThumbnail(embed.thumbnail);
    if (embed.footer) builder.setFooter({ text: embed.footer });
    return builder;
}

function buttonsOf(render: PollRender): ActionRowBuilder<ButtonBuilder> {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        render.buttons.map((b) =>
            new ButtonBuilder()
                .setCustomId(b.customId)
                .setLabel(b.label)
                .setStyle(b.style === "success" ? ButtonStyle.Success : ButtonStyle.Secondary)
                .setDisabled(b.disabled)
        )
    );
}
