import { DatabaseSync } from "node:sqlite";
import { Answer, AnswerEvent, AnswerStatus, ClosedReason, Player, Poll } from "../poll/types";

type Row = Record<string, unknown>;

function toPoll(r: Row): Poll {
    return {
        messageId: r.message_id as string,
        guildId: r.guild_id as string,
        channelId: r.channel_id as string,
        roleId: r.role_id as string,
        creatorId: r.creator_id as string,
        startText: r.start_text as string,
        startAt: (r.start_at as number | null) ?? null,
        expiresAt: (r.expires_at as number | null) ?? null,
        backupOnly: r.backup_only === 1,
        createdAt: r.created_at as number,
        closedAt: (r.closed_at as number | null) ?? null,
        closedReason: (r.closed_reason as ClosedReason | null) ?? null
    };
}

/** All SQL lives here. Poll rows are never deleted. */
export class PollStore {
    constructor(readonly db: DatabaseSync) {}

    /** Runs `fn` in one transaction; rolls back if it throws. */
    transaction<T>(fn: () => T): T {
        this.db.exec("BEGIN");
        try {
            const result = fn();
            this.db.exec("COMMIT");
            return result;
        } catch (error) {
            this.db.exec("ROLLBACK");
            throw error;
        }
    }

    insertPoll(p: Poll): void {
        this.db
            .prepare(
                `INSERT INTO poll (message_id, guild_id, channel_id, role_id, creator_id, start_text,
                    start_at, expires_at, backup_only, created_at, closed_at, closed_reason)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(p.messageId, p.guildId, p.channelId, p.roleId, p.creatorId, p.startText,
                p.startAt, p.expiresAt, p.backupOnly ? 1 : 0, p.createdAt, p.closedAt, p.closedReason);
    }

    getPoll(messageId: string): Poll | null {
        const row = this.db.prepare("SELECT * FROM poll WHERE message_id = ?").get(messageId) as Row | undefined;
        return row ? toPoll(row) : null;
    }

    /** Closes an open Poll. Returns false (and changes nothing) if it was already Closed. */
    closePoll(messageId: string, reason: ClosedReason, at: number): boolean {
        const result = this.db
            .prepare("UPDATE poll SET closed_at = ?, closed_reason = ? WHERE message_id = ? AND closed_at IS NULL")
            .run(at, reason, messageId);
        return Number(result.changes) > 0;
    }

    /** Open Polls whose Expiry is at or before `now`. */
    expiredOpenPolls(now: number): Poll[] {
        const rows = this.db
            .prepare("SELECT * FROM poll WHERE closed_at IS NULL AND expires_at IS NOT NULL AND expires_at <= ? ORDER BY expires_at")
            .all(now) as Row[];
        return rows.map(toPoll);
    }

    /** Answers in the order Players reached their current list. */
    answers(messageId: string): Answer[] {
        const rows = this.db
            .prepare("SELECT user_id, status, updated_at FROM answer WHERE message_id = ? ORDER BY updated_at, rowid")
            .all(messageId) as Row[];
        return rows.map((r) => ({
            userId: r.user_id as string,
            status: r.status as AnswerStatus,
            updatedAt: r.updated_at as number
        }));
    }

    getAnswer(messageId: string, userId: string): Answer | null {
        return this.answers(messageId).find((a) => a.userId === userId) ?? null;
    }

    upsertAnswer(messageId: string, userId: string, status: AnswerStatus, at: number): void {
        this.db
            .prepare(
                `INSERT INTO answer (message_id, user_id, status, updated_at) VALUES (?, ?, ?, ?)
                 ON CONFLICT (message_id, user_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`
            )
            .run(messageId, userId, status, at);
    }

    deleteAnswer(messageId: string, userId: string): void {
        this.db.prepare("DELETE FROM answer WHERE message_id = ? AND user_id = ?").run(messageId, userId);
    }

    appendAnswerEvent(e: Omit<AnswerEvent, "id">): number {
        const result = this.db
            .prepare("INSERT INTO answer_event (message_id, user_id, at, from_status, to_status) VALUES (?, ?, ?, ?, ?)")
            .run(e.messageId, e.userId, e.at, e.fromStatus, e.toStatus);
        return Number(result.lastInsertRowid);
    }

    /** Only for undoing a click whose message edit failed; answer_event is otherwise append-only. */
    deleteAnswerEvent(id: number): void {
        this.db.prepare("DELETE FROM answer_event WHERE id = ?").run(id);
    }

    answerEvents(messageId: string): AnswerEvent[] {
        const rows = this.db.prepare("SELECT * FROM answer_event WHERE message_id = ? ORDER BY id").all(messageId) as Row[];
        return rows.map((r) => ({
            id: r.id as number,
            messageId: r.message_id as string,
            userId: r.user_id as string,
            at: r.at as number,
            fromStatus: (r.from_status as AnswerStatus | null) ?? null,
            toStatus: (r.to_status as AnswerStatus | null) ?? null
        }));
    }

    upsertPlayer(p: Player): void {
        this.db
            .prepare(
                `INSERT INTO player (user_id, username, display_name) VALUES (?, ?, ?)
                 ON CONFLICT (user_id) DO UPDATE SET username = excluded.username, display_name = excluded.display_name`
            )
            .run(p.userId, p.username, p.displayName);
    }

    getPlayer(userId: string): Player | null {
        const r = this.db.prepare("SELECT * FROM player WHERE user_id = ?").get(userId) as Row | undefined;
        if (!r) return null;
        return { userId: r.user_id as string, username: r.username as string, displayName: r.display_name as string };
    }
}
