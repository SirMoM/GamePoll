import {
    ChatInputApplicationCommandData,
    ChatInputCommandInteraction,
    MessageApplicationCommandData,
    MessageContextMenuCommandInteraction
} from "discord.js";
import { PollService } from "../poll/PollService";
import { CancelPoll } from "./CancelPoll";
import { GamePoll } from "./GamePoll";

export interface Command extends ChatInputApplicationCommandData {
    run: (interaction: ChatInputCommandInteraction, service: PollService) => Promise<void>;
}

export interface ContextMenuCommand extends MessageApplicationCommandData {
    run: (interaction: MessageContextMenuCommandInteraction, service: PollService) => Promise<void>;
}

export const Commands: Command[] = [GamePoll];
export const ContextMenuCommands: ContextMenuCommand[] = [CancelPoll];
