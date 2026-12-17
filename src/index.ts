import { Client } from "discord.js";
import { botLoginAndSetup } from "./bot";
import { config } from "dotenv";
import { installCrashHandler } from "./errors/crash";

// Load .env file and config process
config();

// Before boot: opening the store and migrating can fail too, and that must alert as well.
let bot: Client | undefined;
installCrashHandler(() => bot);
bot = botLoginAndSetup();
