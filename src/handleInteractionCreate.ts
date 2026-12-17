import {
    ButtonInteraction,
    ChatInputCommandInteraction,
    Client,
    Events,
    GuildMember,
    Interaction,
    MessageContextMenuCommandInteraction
} from "discord.js";
import { Commands, ContextMenuCommands } from "./command/Command";
import { isPollModal, submitPollModal, suggestTimes } from "./command/pollModal";
import { logger as LOG } from "./logging/Logger";
import { buttonFromCustomId } from "./poll/buttons";
import { PollService } from "./poll/PollService";

/** Thin dispatch: translate interactions into Poll service calls and acknowledge them. */
export default (client: Client, service: PollService): void => {
    client.on(Events.InteractionCreate, (interaction: Interaction) => void dispatch(interaction, service));
};

async function dispatch(interaction: Interaction, service: PollService): Promise<void> {
    try {
        if (interaction.isChatInputCommand()) {
            LOG.info(`Handle slash-Command ${interaction.commandName}`);
            await handleSlashCommand(interaction, service);
        } else if (interaction.isAutocomplete()) {
            if (interaction.commandName === "gp") await suggestTimes(interaction);
        } else if (interaction.isModalSubmit()) {
            LOG.info(`Handle modal ${interaction.customId}`);
            if (isPollModal(interaction.customId)) await submitPollModal(interaction, service);
        } else if (interaction.isMessageContextMenuCommand()) {
            LOG.info(`Handle context menu ${interaction.commandName}`);
            await handleContextMenu(interaction, service);
        } else if (interaction.isButton()) {
            LOG.info(`Handle button ${interaction.customId}`);
            await handleButton(interaction, service);
        }
    } catch (error) {
        LOG.error(error instanceof Error ? error.stack ?? error.message : String(error));
    }
}

async function handleSlashCommand(interaction: ChatInputCommandInteraction, service: PollService): Promise<void> {
    const command = Commands.find((c) => c.name === interaction.commandName);
    if (!command) return;
    await command.run(interaction, service);
}

async function handleContextMenu(
    interaction: MessageContextMenuCommandInteraction,
    service: PollService
): Promise<void> {
    const command = ContextMenuCommands.find((c) => c.name === interaction.commandName);
    if (!command) return;
    await command.run(interaction, service);
}

async function handleButton(interaction: ButtonInteraction, service: PollService): Promise<void> {
    await interaction.deferUpdate();
    const button = buttonFromCustomId(interaction.customId);
    if (!button) return;
    const member = interaction.member;
    await service.answerClick({
        messageId: interaction.message.id,
        user: {
            id: interaction.user.id,
            username: interaction.user.username,
            // server nickname, else global name (else username)
            displayName: member instanceof GuildMember ? member.displayName : interaction.user.displayName
        },
        button
    });
}
