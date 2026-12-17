/** Start times are read in German time, like the banner shows them. */
export const START_TIME_ZONE = "Europe/Berlin";

/** What an empty time field means. */
export const DEFAULT_START_TEXT = "20:00";

/** Recognizes `HH:MM`, `HH` and `HHMM` only; anything else is free text. */
function timeOfDay(text: string): { hour: number; minute: number } | null {
    const match = /^(\d{1,2}):(\d{2})$/.exec(text) ?? /^(\d{1,2})()$/.exec(text) ?? /^(\d{2})(\d{2})$/.exec(text);
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = match[2] === "" ? 0 : Number(match[2]);
    if (hour > 23 || minute > 59) return null;
    return { hour, minute };
}

/** Offset of the zone from UTC at `at`, in ms. */
function zoneOffset(at: number, timeZone: string): number {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric"
    }).formatToParts(at);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return asUtc - Math.floor(at / 1000) * 1000;
}

/** The instant of a wall-clock time in the zone on the zone's calendar day `dayOf` falls on, shifted by `addDays`. */
function wallClock(dayOf: number, addDays: number, hour: number, minute: number, timeZone: string): number {
    const local = new Date(dayOf + zoneOffset(dayOf, timeZone));
    const guess = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + addDays, hour, minute);
    const first = guess - zoneOffset(guess, timeZone);
    return guess - zoneOffset(first, timeZone);
}

/**
 * The instant a Start time names, or null when it is not a plain time of day.
 * A time that has already passed today means tomorrow.
 */
export function parseStartTime(text: string, now: number, timeZone: string = START_TIME_ZONE): number | null {
    const time = timeOfDay(text.trim());
    if (!time) return null;
    const today = wallClock(now, 0, time.hour, time.minute, timeZone);
    if (today >= now) return today;
    return wallClock(now, 1, time.hour, time.minute, timeZone);
}

