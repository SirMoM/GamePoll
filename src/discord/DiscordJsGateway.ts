import {
    ActionRowBuilder,
    AttachmentBuilder,
    ButtonBuilder,
    ButtonStyle,
    Client,
    DiscordAPIError,
    EmbedBuilder,
    GuildBasedChannel,
    HexColorString,
    PermissionFlagsBits
} from "discord.js";
import { logger as LOG } from "../logging/Logger";
import { DiscordGateway, MessageGoneError, PollRender } from "../poll/ports";
import { renderBanner } from "./banner";

/** Production DiscordGateway: turns a PollRender into discord.js payloads. */
export class DiscordJsGateway implements DiscordGateway {
    constructor(private readonly client: Client) {}

    async sendPoll(channelId: string, render: PollRender): Promise<string> {
        const channel = await this.client.channels.fetch(channelId);
        if (!channel?.isSendable()) throw new Error(`Channel ${channelId} is not sendable`);
        if (!channel.isDMBased()) await assertRolesPing(channel, render.allowedMentions.roles);
        // The banner is a plain attachment, never referenced by the embed: an embed image would
        // sit below the fields, an unreferenced attachment shows between content and embed.
        const files = await bannerFiles(render);
        const message = await channel.send({
            content: render.content,
            allowedMentions: { roles: render.allowedMentions.roles },
            files,
            embeds: [embedOf(render)],
            components: [buttonsOf(render)]
        });
        return message.id;
    }

    async editPoll(channelId: string, messageId: string, render: PollRender): Promise<void> {
        try {
            const channel = await this.client.channels.fetch(channelId);
            if (!channel?.isTextBased()) throw new Error(`Channel ${channelId} is not text based`);
            // The banner's relative time goes stale, so every edit re-renders it and replaces the
            // old file (`attachments: []` drops it). A failed render keeps the old banner instead.
            const files = await bannerFiles(render);
            const banner = files.length > 0 ? { attachments: [], files } : {};
            await channel.messages.edit(messageId, { embeds: [embedOf(render)], components: [buttonsOf(render)], ...banner });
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
    if (embed.timestamp !== null) builder.setTimestamp(embed.timestamp);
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

/**
 * The ping is a hard requirement: a role mention notifies only if the role is
 * mentionable or the bot may "Mention @everyone, @here, and All Roles" in the channel.
 * Refuse to post a Poll that would ping nobody.
 */
async function assertRolesPing(channel: GuildBasedChannel, roleIds: string[]): Promise<void> {
    const me = channel.guild.members.me ?? (await channel.guild.members.fetchMe());
    if (channel.permissionsFor(me).has(PermissionFlagsBits.MentionEveryone)) return;
    for (const id of roleIds) {
        const role = await channel.guild.roles.fetch(id);
        if (!role?.mentionable) {
            throw new Error(`Role ${role?.name ?? id} is not mentionable and the bot lacks Mention Everyone in #${channel.name}`);
        }
    }
}

/** A Poll without its banner beats no Poll: a failed render is logged, not thrown. */
async function bannerFiles(render: PollRender): Promise<AttachmentBuilder[]> {
    try {
        return [new AttachmentBuilder(await renderBanner(render.banner), { name: "banner.png" })];
    } catch (e) {
        LOG.error(`Banner render failed, the message goes out without a new banner: ${e instanceof Error ? e.message : e}`);
        return [];
    }
}
