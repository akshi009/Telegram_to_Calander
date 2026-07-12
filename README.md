# Calendar Telegram Bot

Message this bot in Telegram — "add a meeting on 9th july at 9pm" — and it:

1. Sends your message to Claude, along with **today's date/time** and the **Google Calendar MCP server** attached as a tool source.
2. Claude figures out what you mean, and calls the MCP server's `create_event` (or `update_event`/`delete_event`/`list_events`/etc.) tool directly — no manual date-parsing code needed.
3. The tool call executes against your real Google Calendar (Google hosts this MCP server; your backend never touches Calendar API scopes directly).
4. Claude's confirmation reply gets sent back to you on Telegram.

No local Calendar server, no Claude Desktop config, no Claude custom-connector UI step — this talks to Anthropic's API directly, with the Calendar MCP server attached per-request.

## Prerequisites

You need the Calendar MCP API already enabled on a Google Cloud project, with the consent screen and scopes configured — same steps as before:

1. Enable **Google Calendar API** and **Google Calendar MCP API** (`calendarmcp.googleapis.com`) in your project's API Library.
2. Set up the OAuth consent screen (`Google Auth Platform → Branding/Audience/Data Access`), External audience, yourself as a test user.
3. Under **Data Access → Add or remove scopes**, add:
   - `https://www.googleapis.com/auth/calendar` (full scope — needed so create/update/delete tools actually work; the narrower read-only scopes Google's docs list aren't enough for write actions)

## 1. Get your credentials

- **Telegram bot token**: message [@BotFather](https://t.me/BotFather) on Telegram → `/newbot` → follow the prompts → copy the token.
- **Your Telegram user ID**: message [@userinfobot](https://t.me/userinfobot) → it replies with your numeric ID. This locks the bot to only you.
- **Anthropic API key**: [console.anthropic.com](https://console.anthropic.com) → API Keys.
- **Google OAuth client**: `Google Auth Platform → Clients → Create Client` → **Desktop app** type (no redirect URI to register — see the note in `.env.example`). Copy the Client ID and Secret.

## 2. Project setup

```bash
npm install
cp .env.example .env
# fill in all five values in .env
```

## 3. Authorize Google Calendar access (one-time)

```bash
npm run authorize
```

Opens a Google consent URL — sign in, grant access. Saves a refresh token to `token.json` (git-ignored — treat it like a password).

## 4. Run the bot

```bash
npm run dev
```

Message your bot on Telegram. Try: *"add a meeting on 9th july at 9pm called design review"*.

For production, `npm run build && npm start` runs the compiled version — same long-polling model, so no public URL or webhook needed. You can run this on any machine that stays online (a small VPS, a Raspberry Pi, etc.).

## How it actually calls the calendar

Each incoming Telegram message becomes one call to `anthropic.beta.messages.create(...)` with:
- `system`: today's date/time in your timezone, plus instructions on how to behave
- `mcp_servers`: the Google Calendar MCP endpoint, authenticated with a fresh Google access token
- `tools`: `{ type: "mcp_toolset", mcp_server_name: "google-calendar" }` — this tells Claude to use whatever tools that MCP server exposes (`list_events`, `create_event`, `update_event`, `delete_event`, `get_event`, `list_calendars`, `suggest_time`, `respond_to_event`)

Claude decides which tool(s) to call and with what arguments; the MCP connector executes them against Google's server directly. Your backend never touches Calendar API scopes or event JSON — it only relays text and the access token.

## Notes / things to tighten before relying on this daily

- **This is a preview feature on both ends**: Google's Calendar MCP server is in Developer Preview, and Anthropic's MCP connector (`mcp-client-2025-11-20`) is beta. Expect rough edges.
- **Access control**: the bot ignores any Telegram user except `ALLOWED_TELEGRAM_USER_ID`. Don't remove this check — anyone who finds your bot's username could otherwise create/delete real events on your calendar.
- **Prompt injection**: if you ever have Claude read event descriptions from untrusted sources (e.g. "check what's on my calendar and process each event"), be aware a malicious event description could contain hidden instructions. This bot only ever sends your own Telegram text as input, which keeps that risk low.
- **Token refresh**: `getFreshAccessToken()` auto-refreshes using the stored refresh token, so `token.json` should keep working indefinitely without re-running `authorize`.
