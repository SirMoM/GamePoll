import { botLoginAndSetup } from "./bot";
import { config } from "dotenv";
import { installCrashHandler } from "./errors/crash";

// Load .env file and config process
config();

const bot = botLoginAndSetup();
installCrashHandler(bot);
