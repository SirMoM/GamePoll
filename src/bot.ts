import { ActivityType, Client, Events, GatewayIntentBits, Guild, Partials } from "discord.js";
import { Commands, ContextMenuCommands } from "./command/Command";
import { gamesConfig, getGameConfigFromTag } from "./config/GamesConfig";
import { DiscordJsGateway } from "./discord/DiscordJsGateway";
import handleInteractionCreate from "./handleInteractionCreate";
import { logger as LOG } from "./logging/Logger";
import { systemClock } from "./poll/ports";
import { PollService, SWEEP_INTERVAL_MS } from "./poll/PollService";
import { databasePath, openDatabase } from "./store/database";
import { PollStore } from "./store/PollStore";

export const BOT_ID = "795980245400420363";

function registerCommands(guild: Guild): void {
    guild.commands.set([...Commands, ...ContextMenuCommands]).catch((error: Error) => LOG.error(`Registering commands in ${guild.id}: ${error.message}`));
}

/** Minimal catch point; #40 owns error handling. */
async function logFailure(what: string, work: Promise<void>): Promise<void> {
    try {
        await work;
    } catch (error) {
        LOG.error(`${what}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    }
}

export function botLoginAndSetup(): Client {
    LOG.info("Starting Bot: Beep beep! 🤖");
    // GuildMessages + Partials.Message: messageDelete also fires for Poll messages not in the cache.
    const client = new Client({
        intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
        partials: [Partials.Message]
    });

    // Opening the store also runs pending migrations (safety net for `npm run migrate`).
    const path = databasePath();
    const db = openDatabase(path);
    LOG.info(`Store: ${path}`);
    const service = new PollService({
        store: new PollStore(db),
        clock: systemClock,
        gateway: new DiscordJsGateway(client),
        games: getGameConfigFromTag,
        title: gamesConfig.generalConfig.title
    });
    handleInteractionCreate(client, service);
    client.on(Events.MessageDelete, (message) => void logFailure("messageDelete", service.messageDeleted(message.id)));
    client.on(Events.MessageBulkDelete, (messages) => {
        for (const id of messages.keys()) void logFailure("messageBulkDelete", service.messageDeleted(id));
    });

    client.once(Events.ClientReady, () => {
        LOG.info("Logged in!");
        client.user?.setActivity("dir zu. Du machst das großartig!", {
            type: ActivityType.Watching,
            url: "https://github.com/SirMoM/GamePoll"
        });
        // Commands are registered per guild.
        client.guilds.cache.forEach(registerCommands);
        // Once at boot (closes Polls that expired during downtime), then every 5 min.
        void logFailure("sweep", service.sweep());
        setInterval(() => void logFailure("sweep", service.sweep()), SWEEP_INTERVAL_MS);
    });
    client.on(Events.GuildCreate, registerCommands);

    client.login(process.env.TOKEN).catch((error: Error) => {
        LOG.error(error);
    });
    return client;
}
