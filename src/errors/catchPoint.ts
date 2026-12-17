import { logger as LOG } from "../logging/Logger";

/** Readable one-liner for the journal: the stack if there is one. */
export function describeError(error: unknown): string {
    if (error instanceof AggregateError) return [error.message, ...error.errors.map(describeError)].join("\n");
    return error instanceof Error ? error.stack ?? error.message : String(error);
}

/**
 * One of the two catch points (spec #33 §6): the interactionCreate dispatcher and the sweep.
 * Runs `work`, logs any error to the journal and carries on. Everything else crashes the process.
 */
export async function catchAndLog(where: string, work: () => Promise<unknown>): Promise<void> {
    try {
        await work();
    } catch (error) {
        LOG.error(`${where}: ${describeError(error)}`);
    }
}
