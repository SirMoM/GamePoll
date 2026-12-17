import { ActivityType, Client, Events, GatewayIntentBits, Guild, Partials } from "discord.js";
import { Commands, ContextMenuCommands } from "./command/Command";
import { gamesConfig, getGameConfigFromTag } from "./config/GamesConfig";
import { DiscordJsGateway } from "./discord/DiscordJsGateway";
import { catchAndLog } from "./errors/catchPoint";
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
    client.on(Events.MessageDelete, (message) => void catchAndLog("messageDelete", () => service.messageDeleted(message.id)));
    client.on(Events.MessageBulkDelete, (messages) => {
        for (const id of messages.keys()) void catchAndLog("messageBulkDelete", () => service.messageDeleted(id));
    });

    client.once(Events.ClientReady, () => {
        // SirMoM/vps ansible/gamepoll-deploy.yml waits for "Logged in!" in the journal: keep the wording.
        LOG.info("Logged in!");
        client.user?.setActivity("dir zu. Du machst das großartig!", {
            type: ActivityType.Watching,
            url: "https://github.com/SirMoM/GamePoll"
        });
        // Commands are registered per guild.
        client.guilds.cache.forEach(registerCommands);
        // Once at boot (closes Polls that expired during downtime), then every 5 min.
        void catchAndLog("sweep", () => service.sweep());
        setInterval(() => void catchAndLog("sweep", () => service.sweep()), SWEEP_INTERVAL_MS);
    });
    client.on(Events.GuildCreate, registerCommands);

    // A failed login rejects unhandled and crashes the bot (crash DM, systemd restart).
    void client.login(process.env.TOKEN);
    return client;
}
