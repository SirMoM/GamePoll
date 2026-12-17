/** Domain records as the Poll service sees them. Timestamps are epoch milliseconds. */

export type AnswerStatus = "roster" | "backup";
export type ClosedReason = "expired" | "deleted" | "cancelled";

export interface Poll {
    messageId: string;
    guildId: string;
    channelId: string;
    roleId: string;
    creatorId: string;
    startText: string;
    startAt: number | null;
    /** null = never expires */
    expiresAt: number | null;
    backupOnly: boolean;
    createdAt: number;
    closedAt: number | null;
    closedReason: ClosedReason | null;
}

export interface Answer {
    userId: string;
    status: AnswerStatus;
    updatedAt: number;
}

export interface AnswerEvent {
    id: number;
    messageId: string;
    userId: string;
    at: number;
    fromStatus: AnswerStatus | null;
    toStatus: AnswerStatus | null;
}

export interface Player {
    userId: string;
    username: string;
    /** Server nickname, else global name. */
    displayName: string;
}
