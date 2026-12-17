import { ApplicationCommandType, MessageFlags, PermissionFlagsBits } from "discord.js";
import { ContextMenuCommand } from "./Command";

/** Message context menu **Apps → Poll absagen**. Visible to everyone; the service decides who may cancel. */
export const CancelPoll: ContextMenuCommand = {
    name: "Poll absagen",
    type: ApplicationCommandType.Message,

    run: async (interaction, service) => {
        // Acknowledge silently; nobody ever gets a reply.
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        await service.cancel({
            messageId: interaction.targetMessage.id,
            userId: interaction.user.id,
            canManageMessages: interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages) ?? false
        });
        await interaction.deleteReply();
    }
};
