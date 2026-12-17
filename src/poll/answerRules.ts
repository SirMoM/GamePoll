import { AnswerStatus } from "./types";

export interface AnswerContext {
    /** The Player's current Answer, if any. */
    from: AnswerStatus | null;
    button: AnswerStatus;
    backupOnly: boolean;
    rosterCount: number;
    /** From the game config; negative = unlimited. */
    rosterSize: number;
}

/**
 * The Answer a click leads to: a status, `null` to leave, or `"unchanged"`.
 * Same button leaves; the other button moves. "Bin dabei" on a full Roster or a
 * Backup-only Poll lands on the Backup. Nothing is promoted or evicted.
 */
export function nextAnswer(c: AnswerContext): AnswerStatus | null | "unchanged" {
    if (c.from === c.button) return null;
    const rosterFull = c.rosterSize >= 0 && c.rosterCount >= c.rosterSize;
    const to: AnswerStatus = c.button === "roster" && (c.backupOnly || rosterFull) ? "backup" : c.button;
    return to === c.from ? "unchanged" : to;
}
