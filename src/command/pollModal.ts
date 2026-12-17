import {
    AutocompleteInteraction,
    LabelBuilder,
    MessageFlags,
    ModalBuilder,
    ModalSubmitInteraction,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    TextInputBuilder,
    TextInputStyle
} from "discord.js";
import { PollService } from "../poll/PollService";
import { DEFAULT_START_TEXT } from "../poll/startTime";

/** The modal carries the role picked in `/gp <role>` in its custom id. */
const MODAL_PREFIX = "gp-create:";
const FIELD_TIME = "time";
const FIELD_EXTRAS = "extras";
const FIELD_EXPIRES = "expires";

const EXTRAS = [
    { value: "poem", label: "Poem" },
    { value: "lynn", label: "Lynn" },
    { value: "backup-only", label: "Backup-only" }
] as const;

const EXPIRES_NEVER = "never";
const EXPIRES_HOURS = [1, 3, 6, 12, 24, 48, 72];
const EXPIRES_DEFAULT = 3;

/** Common times the `time` autocomplete suggests. */
const COMMON_TIMES = ["18:00", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30", "22:00"];

export function pollModal(roleId: string): ModalBuilder {
    const time = new TextInputBuilder()
        .setCustomId(FIELD_TIME)
        .setStyle(TextInputStyle.Short)
        .setPlaceholder(DEFAULT_START_TEXT)
        .setMaxLength(100)
        .setRequired(false);
    const extras = new StringSelectMenuBuilder()
        .setCustomId(FIELD_EXTRAS)
        .setRequired(false)
        .setMinValues(0)
        .setMaxValues(EXTRAS.length)
        .addOptions(EXTRAS.map((e) => new StringSelectMenuOptionBuilder().setValue(e.value).setLabel(e.label)));
    const expires = new StringSelectMenuBuilder()
        .setCustomId(FIELD_EXPIRES)
        .setRequired(true)
        .addOptions(
            ...EXPIRES_HOURS.map((h) =>
                new StringSelectMenuOptionBuilder()
                    .setValue(String(h))
                    .setLabel(`${h}h`)
                    .setDefault(h === EXPIRES_DEFAULT)
            ),
            new StringSelectMenuOptionBuilder().setValue(EXPIRES_NEVER).setLabel("nie")
        );

    return new ModalBuilder()
        .setCustomId(MODAL_PREFIX + roleId)
        .setTitle("Neuer Poll")
        .addLabelComponents(
            new LabelBuilder().setLabel("Uhrzeit").setDescription("Leer = 20:00").setTextInputComponent(time),
            new LabelBuilder().setLabel("Extras").setStringSelectMenuComponent(extras),
            new LabelBuilder().setLabel("Läuft ab nach").setStringSelectMenuComponent(expires)
        );
}

export function isPollModal(customId: string): boolean {
    return customId.startsWith(MODAL_PREFIX);
}

/** Creates the Poll from a submitted modal and acknowledges silently. */
export async function submitPollModal(interaction: ModalSubmitInteraction, service: PollService): Promise<void> {
    if (!interaction.inGuild() || !interaction.channelId) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const extras = interaction.fields.getStringSelectValues(FIELD_EXTRAS);
    const expires = interaction.fields.getStringSelectValues(FIELD_EXPIRES)[0];
    await service.createPoll({
        guildId: interaction.guildId,
        channelId: interaction.channelId,
        roleId: interaction.customId.slice(MODAL_PREFIX.length),
        creatorId: interaction.user.id,
        startText: interaction.fields.getTextInputValue(FIELD_TIME),
        poem: extras.includes("poem"),
        lynn: extras.includes("lynn"),
        backupOnly: extras.includes("backup-only"),
        expiresAfterHours: expires === EXPIRES_NEVER ? null : Number(expires)
    });
    await interaction.deleteReply();
}

/** Suggests common times; the typed text stays a valid choice since suggestions are not enforced. */
export async function suggestTimes(interaction: AutocompleteInteraction): Promise<void> {
    const typed = interaction.options.getFocused().trim();
    const matches = COMMON_TIMES.filter((t) => t.startsWith(typed) || t.replace(":", "").startsWith(typed));
    await interaction.respond((matches.length ? matches : COMMON_TIMES).map((t) => ({ name: t, value: t })));
}
