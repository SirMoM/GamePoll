import { ChatInputApplicationCommandData, ChatInputCommandInteraction } from "discord.js";
import { PollService } from "../poll/PollService";
import { GamePoll } from "./GamePoll";

export interface Command extends ChatInputApplicationCommandData {
    run: (interaction: ChatInputCommandInteraction, service: PollService) => Promise<void>;
}

export const Commands: Command[] = [GamePoll];
