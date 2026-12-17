import { AnswerStatus } from "./types";

/** Custom ids kept from pre-store Polls so old messages still route here (and are ignored). */
export const BUTTON_IDS: Record<AnswerStatus, string> = {
    roster: "imIn",
    backup: "backup"
};

export function buttonFromCustomId(customId: string): AnswerStatus | null {
    if (customId === BUTTON_IDS.roster) return "roster";
    if (customId === BUTTON_IDS.backup) return "backup";
    return null;
}
