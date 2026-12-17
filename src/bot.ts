import { ActivityType, Client, Events, GatewayIntentBits, Guild } from "discord.js";
import { Commands, ContextMenuCommands } from "./command/Command";
import { gamesConfig, getGameConfigFromTag } from "./config/GamesConfig";
import { DiscordJsGateway } from "./discord/DiscordJsGateway";
import handleInteractionCreate from "./handleInteractionCreate";
import { logger as LOG } from "./logging/Logger";
import { systemClock } from "./poll/ports";
import { PollService } from "./poll/PollService";
import { databasePath, openDatabase } from "./store/database";
import { PollStore } from "./store/PollStore";

export const BOT_ID = "795980245400420363";

function registerCommands(guild: Guild): void {
    guild.commands.set([...Commands, ...ContextMenuCommands]).catch((error: Error) => LOG.error(`Registering commands in ${guild.id}: ${error.message}`));
}

export function botLoginAndSetup(): Client {
    LOG.info("Starting Bot: Beep beep! 🤖");
    const client = new Client({ intents: [GatewayIntentBits.Guilds] });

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

    client.once(Events.ClientReady, () => {
        LOG.info("Logged in!");
        client.user?.setActivity("dir zu. Du machst das großartig!", {
            type: ActivityType.Watching,
            url: "https://github.com/SirMoM/GamePoll"
        });
        // Commands are registered per guild.
        client.guilds.cache.forEach(registerCommands);
    });
    client.on(Events.GuildCreate, registerCommands);

    client.login(process.env.TOKEN).catch((error: Error) => {
        LOG.error(error);
    });
    return client;
}
