import "dotenv/config";
import http from "node:http";
import { Telegraf } from "telegraf";
import Anthropic from "@anthropic-ai/sdk";
import { getFreshAccessToken } from "./googleAuth.js";
import { CALENDAR_TOOLS, executeCalendarTool } from "./calendarTools.js";

const { TELEGRAM_BOT_TOKEN, ALLOWED_TELEGRAM_USER_ID, ANTHROPIC_API_KEY } = process.env;
const TIMEZONE = process.env.TIMEZONE ?? "Asia/Kolkata";

if (!TELEGRAM_BOT_TOKEN || !ALLOWED_TELEGRAM_USER_ID || !ANTHROPIC_API_KEY) {
  throw new Error(
    "Missing TELEGRAM_BOT_TOKEN / ALLOWED_TELEGRAM_USER_ID / ANTHROPIC_API_KEY. Copy .env.example to .env and fill it in."
  );
}

const anthropic = new Anthropic({ apiKey: ANTHROPIC_API_KEY });
const bot = new Telegraf(TELEGRAM_BOT_TOKEN);

const MAX_TOOL_ROUNDS = 5;

function systemPrompt(): string {
  const now = new Date().toLocaleString("en-CA", {
    timeZone: TIMEZONE,
    hour12: false,
  });
  return [
    `You manage the user's Google Calendar via the provided tools.`,
    `The current date/time is ${now} (${TIMEZONE}). Resolve relative dates ("tomorrow", "9pm", "next Tuesday") against this.`,
    `When the user asks to add/move/cancel something, call the appropriate calendar tool directly — don't ask clarifying questions unless a date/time is genuinely ambiguous.`,
    `To move or cancel an event, first call list_events to find its eventId, then call update_event or delete_event.`,
    `Default event duration is 1 hour unless stated otherwise. Use the ${TIMEZONE} timezone for events unless told otherwise.`,
    `After acting, reply with ONE short confirmation sentence (e.g. "Booked: Team sync, Wed 9 Jul, 9:00–10:00 PM"). No extra commentary.`,
  ].join("\n");
}

function textFrom(response: Anthropic.Message): string {
  return response.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
}

async function runAgent(userText: string, accessToken: string): Promise<string> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userText }];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await anthropic.messages.create({
      model: "claude-sonnet-5",
      max_tokens: 1024,
      system: systemPrompt(),
      messages,
      tools: CALENDAR_TOOLS,
    });

    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason !== "tool_use") {
      return textFrom(response) || "Done.";
    }

    const toolUseBlocks = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
    );

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of toolUseBlocks) {
      const result = await executeCalendarTool(block.name, block.input as Record<string, unknown>, accessToken);
      toolResults.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: result.text,
        is_error: result.isError,
      });
    }

    messages.push({ role: "user", content: toolResults });
  }

  return "Sorry, that took too many steps — please try rephrasing.";
}

bot.on("text", async (ctx) => {
  if (String(ctx.from.id) !== ALLOWED_TELEGRAM_USER_ID) {
    return; // silently ignore anyone else — this bot can write to a real calendar
  }

  await ctx.sendChatAction("typing");

  try {
    const accessToken = await getFreshAccessToken();
    const reply = await runAgent(ctx.message.text, accessToken);
    await ctx.reply(reply);
  } catch (err) {
    console.error("Failed to handle message:", err);
    await ctx.reply("Something went wrong talking to Claude or Google Calendar. Check the logs.");
  }
});

// Render (and similar PaaS free tiers) require a bound port to health-check,
// even though this bot only makes outbound long-polling requests to Telegram.
const port = process.env.PORT ?? 3000;
http.createServer((_req, res) => res.writeHead(200).end("ok")).listen(port, () => {
  console.log(`Health-check server listening on port ${port}`);
});

bot.launch();
console.log("Calendar Telegram bot running (long polling). Ctrl+C to stop.");

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
