import {
    ButtonInteraction,
    Client,
    Events,
    GuildMember,
    Interaction
} from "discord.js";
import { Commands, ContextMenuCommands } from "./command/Command";
import { GamePoll } from "./command/GamePoll";
import { isPollModal, submitPollModal, suggestTimes } from "./command/pollModal";
import { ackSilently } from "./command/silentAck";
import { catchAndLog, describeError } from "./errors/catchPoint";
import { logger as LOG } from "./logging/Logger";
import { buttonFromCustomId } from "./poll/buttons";
import { PollService } from "./poll/PollService";

/**
 * Thin dispatch: translate interactions into Poll service calls and acknowledge them.
 * One of the two catch points: errors are logged and the bot carries on.
 */
export default (client: Client, service: PollService): void => {
    client.on(Events.InteractionCreate, (interaction: Interaction) => {
        void catchAndLog(`interaction ${interaction.id}`, () => dispatch(interaction, service));
    });
};

async function dispatch(interaction: Interaction, service: PollService): Promise<void> {
    try {
        await route(interaction, service);
    } catch (error) {
        await settleSilently(interaction, true).catch((ackError) =>
            LOG.error(`Acknowledging failed interaction ${interaction.id}: ${describeError(ackError)}`)
        );
        throw error;
    }
    await settleSilently(interaction, false);
}

async function route(interaction: Interaction, service: PollService): Promise<void> {
    if (interaction.isChatInputCommand()) {
        LOG.info(`Handle slash-Command ${interaction.commandName}`);
        await runCommand(Commands, interaction, service);
    } else if (interaction.isAutocomplete()) {
        if (interaction.commandName === GamePoll.name) await suggestTimes(interaction);
    } else if (interaction.isModalSubmit()) {
        LOG.info(`Handle modal ${interaction.customId}`);
        if (isPollModal(interaction.customId)) await submitPollModal(interaction, service);
    } else if (interaction.isMessageContextMenuCommand()) {
        LOG.info(`Handle context menu ${interaction.commandName}`);
        await runCommand(ContextMenuCommands, interaction, service);
    } else if (interaction.isButton()) {
        LOG.info(`Handle button ${interaction.customId}`);
        await handleButton(interaction, service);
    }
}

/**
 * Players never see bot text: every interaction (click, command, context menu,
 * modal, late or unknown) ends acknowledged without a visible reply.
 */
async function settleSilently(interaction: Interaction, failed: boolean): Promise<void> {
    if (interaction.isAutocomplete()) {
        if (!interaction.responded) await interaction.respond([]);
        return;
    }
    if (!interaction.isRepliable() || interaction.replied) return;
    if (interaction.isMessageComponent() || (interaction.isModalSubmit() && interaction.isFromMessage())) {
        if (!interaction.deferred) await interaction.deferUpdate();
        return;
    }
    // Commands, context menus, modals: an ephemeral "thinking" reply that is removed again.
    if (!interaction.deferred) {
        await ackSilently(interaction);
    } else if (failed) {
        await interaction.deleteReply();
    }
}

/** Finds the command by name and runs it; unknown names are ignored. */
async function runCommand<I extends { commandName: string }>(
    commands: { name: string; run: (interaction: I, service: PollService) => Promise<void> }[],
    interaction: I,
    service: PollService
): Promise<void> {
    await commands.find((c) => c.name === interaction.commandName)?.run(interaction, service);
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
