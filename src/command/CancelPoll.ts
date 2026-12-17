import { ApplicationCommandType, PermissionFlagsBits } from "discord.js";
import { ContextMenuCommand } from "./Command";
import { ackSilently } from "./silentAck";

/** Message context menu **Apps → Poll absagen**. Visible to everyone; the service decides who may cancel. */
export const CancelPoll: ContextMenuCommand = {
    name: "Poll absagen",
    type: ApplicationCommandType.Message,

    run: (interaction, service) =>
        ackSilently(interaction, () =>
            service.cancel({
                messageId: interaction.targetMessage.id,
                userId: interaction.user.id,
                canManageMessages: interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages) ?? false
            })
        )
};
