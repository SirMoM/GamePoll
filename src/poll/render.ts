import { GameConfig } from "../config/GamesConfig";
import { BUTTON_IDS } from "./buttons";
import { PollRender } from "./ports";
import { Answer, Poll } from "./types";

/**
 * Pure rendering of a Poll and its Answers. The service hands the gateway a
 * complete render every time. Placeholder look; Variant F (#36) replaces it.
 */
export interface RenderInput {
    poll: Poll;
    answers: Answer[];
    game: GameConfig;
    title: string;
}

/** Shown in the embed of a cancelled Poll. */
export const CANCELLED_MARK = "❌ Abgesagt:";
const BACKUP_ONLY_ROSTER_NAME = "Ｂａｃｋｕｐ";

function list(userIds: string[]): string {
    return userIds.length ? userIds.map((id) => `<@${id}>`).join("\n") : "...";
}

export function renderPoll({ poll, answers, game, title }: RenderInput): PollRender {
    const roster = answers.filter((a) => a.status === "roster").map((a) => a.userId);
    const backup = answers.filter((a) => a.status === "backup").map((a) => a.userId);
    const cap = game.rosterSize < 0 ? "∞" : String(game.rosterSize);
    const closed = poll.closedReason !== null;
    const rosterName = poll.backupOnly ? BACKUP_ONLY_ROSTER_NAME : "Roster";

    return {
        content: `<@&${poll.roleId}> um ${poll.startText}!`,
        allowedMentions: { roles: [poll.roleId] },
        embed: {
            title: poll.closedReason === "cancelled" ? `${CANCELLED_MARK} ${title}` : title,
            color: game.color,
            thumbnail: game.thumbnails[0] ?? null,
            fields: [
                { name: `${rosterName} (${roster.length}/${cap})`, value: list(roster), inline: true },
                { name: `Backup (${backup.length})`, value: list(backup), inline: true }
            ],
            footer: null
        },
        buttons: [
            { customId: BUTTON_IDS.roster, label: poll.backupOnly ? BACKUP_ONLY_ROSTER_NAME : "Bin dabei", style: "success", disabled: closed },
            { customId: BUTTON_IDS.backup, label: "Ich weiß nicht (Backup)", style: "secondary", disabled: closed }
        ]
    };
}
