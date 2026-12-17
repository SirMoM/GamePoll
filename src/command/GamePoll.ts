import { ApplicationCommandOptionType, ApplicationCommandType, MessageFlags } from "discord.js";
import { Command } from "./Command";

/** `/gp <role> time:<…>`: creates a standard Poll. The modal path and time autocomplete come with #37. */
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
            description: "The time you want to play",
            required: true
        }
    ],

    run: async (interaction, service) => {
        if (!interaction.inGuild()) return;
        // Acknowledge silently; the Poll is a channel message, not the interaction reply.
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        await service.createPoll({
            guildId: interaction.guildId,
            channelId: interaction.channelId,
            roleId: interaction.options.getRole("role", true).id,
            creatorId: interaction.user.id,
            startText: interaction.options.getString("time", true)
        });
        await interaction.deleteReply();
    }
};
