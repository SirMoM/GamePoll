import { MessageFlags, RepliableInteraction } from "discord.js";

/**
 * Players never see bot text: acknowledge with an ephemeral "thinking" reply,
 * run `work`, then remove the reply again. If `work` throws, the reply stays
 * deferred and the dispatcher removes it.
 */
export async function ackSilently(interaction: RepliableInteraction, work: () => Promise<unknown> = async () => undefined): Promise<void> {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await work();
    await interaction.deleteReply();
}
