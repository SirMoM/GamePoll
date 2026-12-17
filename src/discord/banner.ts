import { createCanvas, GlobalFonts, SKRSContext2D } from "@napi-rs/canvas";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { BannerSpec } from "../poll/ports";

/**
 * Draws the Variant F banner (prototype/ui-improvements, variant F) as a PNG.
 * Fonts come from the Ubuntu/Debian package `fonts-dejavu-core`; override the
 * directory with GAMEPOLL_FONT_DIR.
 */
const FONT_DIR = process.env.GAMEPOLL_FONT_DIR ?? "/usr/share/fonts/truetype/dejavu";
const FONTS = { sans: "DejaVuSans-Bold.ttf", mono: "DejaVuSansMono-Bold.ttf" } as const;
const SANS = "GamePoll Sans";
const MONO = "GamePoll Mono";

const WIDTH = 1200;
const HEIGHT = 400; // 3:1 like the prototype
const PAD = 70;

let fontsLoaded = false;
function loadFonts(): void {
    if (fontsLoaded) return;
    for (const [file, family] of [[FONTS.sans, SANS], [FONTS.mono, MONO]] as const) {
        const path = join(FONT_DIR, file);
        if (!existsSync(path)) throw new Error(`Banner font missing: ${path} (install fonts-dejavu-core)`);
        GlobalFonts.registerFromPath(path, family);
    }
    fontsLoaded = true;
}

export async function renderBanner(spec: BannerSpec): Promise<Buffer> {
    loadFonts();
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext("2d");

    const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT * 0.4);
    bg.addColorStop(0.35, "#0e0f12");
    bg.addColorStop(1, spec.color);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = "rgba(0, 0, 0, 0.3)"; // the prototype mixes the role colour 70% with black
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const right = WIDTH - PAD;
    ctx.textBaseline = "middle";

    // Game name and relative time, right-aligned.
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffffff";
    const gameSize = fit(ctx, spec.game.toUpperCase(), SANS, 66, 420);
    ctx.font = `${gameSize}px "${SANS}"`;
    ctx.fillText(spec.game.toUpperCase(), right, spec.relative ? HEIGHT / 2 - 22 : HEIGHT / 2);
    const gameWidth = ctx.measureText(spec.game.toUpperCase()).width;
    if (spec.relative) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
        ctx.font = `36px "${SANS}"`;
        ctx.fillText(spec.relative, right, HEIGHT / 2 + 40);
    }

    // Large glowing clock, left, in the space the game name leaves.
    ctx.textAlign = "left";
    const clockSize = fit(ctx, spec.time, MONO, 190, right - gameWidth - PAD - 50);
    ctx.font = `${clockSize}px "${MONO}"`;
    ctx.fillStyle = "#ff4d4d";
    ctx.shadowColor = "rgba(255, 60, 60, 0.7)";
    ctx.shadowBlur = 36;
    ctx.fillText(spec.time, PAD, HEIGHT / 2);

    return canvas.encode("png");
}

/** Largest font size up to `max` at which `text` fits `width`. */
function fit(ctx: SKRSContext2D, text: string, family: string, max: number, width: number): number {
    let size = max;
    for (; size > 16; size -= 4) {
        ctx.font = `${size}px "${family}"`;
        if (ctx.measureText(text).width <= width) break;
    }
    return size;
}
