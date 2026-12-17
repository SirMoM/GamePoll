import { ApplicationCommandOptionType, ApplicationCommandType, MessageFlags } from "discord.js";
import { Command } from "./Command";
import { pollModal } from "./pollModal";

/**
 * `/gp <role>` opens the Poll modal; `/gp <role> time:<…>` creates a standard Poll
 * (no extras, Expiry 3h) directly. The `time` autocomplete is answered by suggestTimes.
 */
export const GamePoll: Command = {
    name: "gp",
    description: "Starts a game poll",
    type: ApplicationCommandType.ChatInput,
    options: [
        {
            type: ApplicationCommandOptionType.Role,
            name: "role",
            description: "The role to ping",
            required: true
        },
        {
            type: ApplicationCommandOptionType.String,
            name: "time",
            description: "The time you want to play (skips the form)",
            required: false,
            autocomplete: true
        }
    ],

    run: async (interaction, service) => {
        if (!interaction.inGuild()) return;
        const roleId = interaction.options.getRole("role", true).id;
        const time = interaction.options.getString("time");
        if (time === null) {
            // A modal must be the first response: no deferReply before it.
            await interaction.showModal(pollModal(roleId));
            return;
        }
        // Acknowledge silently; the Poll is a channel message, not the interaction reply.
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        await service.createPoll({
            guildId: interaction.guildId,
            channelId: interaction.channelId,
            roleId,
            creatorId: interaction.user.id,
            startText: time
        });
        await interaction.deleteReply();
    }
};
