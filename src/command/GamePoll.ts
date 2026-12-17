import { ApplicationCommandOptionType, ApplicationCommandType } from "discord.js";
import { Command } from "./Command";
import { pollModal } from "./pollModal";
import { ackSilently } from "./silentAck";

/**
 * `/gp <role>` opens the Poll modal; `/gp <role> time:<…>` creates a standard Poll
 * (no extras, default Expiry) directly. The `time` autocomplete is answered by suggestTimes.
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
        // The Poll is a channel message, not the interaction reply.
        const { guildId, channelId } = interaction;
        await ackSilently(interaction, () =>
            service.createPoll({ guildId, channelId, roleId, creatorId: interaction.user.id, startText: time })
        );
    }
};
