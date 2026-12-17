import { Client } from "discord.js";
import { logger as LOG } from "../logging/Logger";
import { describeError } from "./catchPoint";

const DISCORD_API = "https://discord.com/api/v10";
const DM_TIMEOUT_MS = 5000;

/**
 * DMs the owner through the Discord REST API with a plain fetch, so it works
 * even when the gateway client is the thing that broke.
 */
export async function dmOwner(text: string, token: string, userId: string): Promise<void> {
    const headers = { Authorization: `Bot ${token}`, "Content-Type": "application/json" };
    const post = async (path: string, body: unknown): Promise<Response> => {
        const response = await fetch(`${DISCORD_API}${path}`, {
            method: "POST",
            headers,
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(DM_TIMEOUT_MS)
        });
        if (!response.ok) throw new Error(`POST ${path}: HTTP ${response.status}`);
        return response;
    };
    const channel = (await (await post("/users/@me/channels", { recipient_id: userId })).json()) as { id: string };
    await post(`/channels/${channel.id}/messages`, { content: text.slice(0, 2000), allowed_mentions: { parse: [] } });
}

/**
 * Anything that escapes the two catch points ends here: log, DM `ALERT_USER_ID`,
 * exit non-zero and let systemd restart the bot. SIGTERM/SIGINT exit cleanly.
 * Installed before boot, so a failing store open or migration also alerts;
 * `client` is read lazily because it does not exist yet at that point.
 */
export function installCrashHandler(client: () => Client | undefined): void {
    let exiting = false;

    const crash = (reason: string) => (error: unknown) => {
        if (exiting) return;
        exiting = true;
        const detail = describeError(error);
        LOG.error(`Crash (${reason}): ${detail}`);
        alertOwner(`GamePoll crashed (${reason}):\n${detail}`)
            .catch((dmError) => LOG.error(`Crash DM failed: ${describeError(dmError)}`))
            .finally(() => process.exit(1));
    };

    const stop = (signal: string) => () => {
        if (exiting) return;
        exiting = true;
        LOG.info(`${signal}: shutting down`);
        void Promise.resolve(client()?.destroy()).finally(() => process.exit(0));
    };

    process.on("uncaughtException", crash("uncaughtException"));
    process.on("unhandledRejection", crash("unhandledRejection"));
    process.on("SIGTERM", stop("SIGTERM"));
    process.on("SIGINT", stop("SIGINT"));
}

async function alertOwner(text: string): Promise<void> {
    const token = process.env.TOKEN;
    const userId = process.env.ALERT_USER_ID;
    if (!token || !userId) {
        LOG.warn("Crash DM skipped: TOKEN or ALERT_USER_ID not set");
        return;
    }
    await dmOwner(text, token, userId);
}
