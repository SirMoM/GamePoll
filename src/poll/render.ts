import { GameConfig } from "../config/GamesConfig";
import { BUTTON_IDS } from "./buttons";
import { PollRender } from "./ports";
import { START_TIME_ZONE } from "./startTime";
import { Answer, Player, Poll } from "./types";

/**
 * Pure rendering of a Poll and its Answers. The service hands the gateway a
 * complete render every time.
 */
export interface RenderInput {
    poll: Poll;
    answers: Answer[];
    /** Cached Players by user id, for names that cannot be mentions (footer). */
    players: ReadonlyMap<string, Player>;
    game: GameConfig;
    title: string;
    /** Epoch ms the render is for; relative times count from here. */
    now: number;
}

/** Shown in the embed of a cancelled Poll. */
export const CANCELLED_MARK = "❌ Abgesagt:";
const BACKUP_ONLY_ROSTER_NAME = "Ｂａｃｋｕｐ";

function list(userIds: string[]): string {
    return userIds.length ? userIds.map((id) => `<@${id}>`).join("\n") : "...";
}

export function renderPoll({ poll, answers, players, game, title, now }: RenderInput): PollRender {
    const roster = answers.filter((a) => a.status === "roster").map((a) => a.userId);
    const backupAnswers = answers.filter((a) => a.status === "backup");
    const backup = backupAnswers.map((a) => a.userId);
    const cap = game.rosterSize < 0 ? "∞" : String(game.rosterSize);
    const closed = poll.closedReason !== null;
    const rosterName = poll.backupOnly ? BACKUP_ONLY_ROSTER_NAME : "Roster";

    return {
        content: `<@&${poll.roleId}> ${startLine(poll)}`,
        allowedMentions: { roles: [poll.roleId] },
        banner: {
            game: game.name,
            time: poll.startAt === null ? poll.startText : germanTime(poll.startAt),
            relative: poll.startAt === null ? null : relative(poll.startAt - now),
            color: game.color
        },
        embed: {
            title: poll.closedReason === "cancelled" ? `${CANCELLED_MARK} ${title}` : title,
            color: game.color,
            thumbnail: game.thumbnails[0] ?? null,
            fields: [
                { name: `${rosterName} (${roster.length}/${cap})`, value: list(roster), inline: true },
                { name: `Backup (${backup.length})`, value: list(backup), inline: true }
            ],
            footer: footerText(poll, backupAnswers, players),
            timestamp: closed ? null : poll.expiresAt
        },
        buttons: [
            { customId: BUTTON_IDS.roster, label: `${poll.backupOnly ? BACKUP_ONLY_ROSTER_NAME : "Bin dabei"} · ${roster.length}/${cap}`, style: "success", disabled: closed },
            { customId: BUTTON_IDS.backup, label: `Ich weiß nicht · ${backup.length}`, style: "secondary", disabled: closed }
        ]
    };
}

const CLOSED_TEXT = { expired: "Abgelaufen", cancelled: "Abgesagt", deleted: "Gelöscht" } as const;

/** "X sucked!" names the most recent Player still on the Backup; then the Expiry state. */
function footerText(poll: Poll, backup: Answer[], players: ReadonlyMap<string, Player>): string {
    const expiry = poll.closedReason ? CLOSED_TEXT[poll.closedReason] : poll.expiresAt === null ? "Läuft nicht ab" : "Läuft ab";
    const latest = backup.reduce<Answer | null>((a, b) => (a && a.updatedAt > b.updatedAt ? a : b), null);
    if (!latest) return expiry;
    const name = players.get(latest.userId)?.displayName ?? "Jemand";
    return `${name} sucked! • ${expiry}`;
}

/** Discord timestamps render in each viewer's timezone; free text stays as written. */
function startLine(poll: Poll): string {
    if (poll.startAt === null) return poll.startText;
    const s = Math.floor(poll.startAt / 1000);
    return `<t:${s}:t> · <t:${s}:R>`;
}

const GERMAN_TIME = new Intl.DateTimeFormat("de-DE", { timeZone: START_TIME_ZONE, hour: "2-digit", minute: "2-digit" });

/** The banner is an image, so its time is fixed to German time (the timestamp in the content is local). */
function germanTime(ms: number): string {
    return GERMAN_TIME.format(ms);
}

function relative(ms: number): string {
    const mins = Math.round(ms / 60_000);
    if (mins <= 0) return "jetzt";
    if (mins < 60) return `in ${mins} ${mins === 1 ? "Minute" : "Minuten"}`;
    const h = Math.round(mins / 60);
    return `in ${h} ${h === 1 ? "Stunde" : "Stunden"}`;
}
