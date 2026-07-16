import { OAuth2Client } from "google-auth-library";
import fs from "node:fs";
import path from "node:path";
import "dotenv/config";

const TOKEN_PATH = path.resolve(process.cwd(), "token.json");

// Full calendar scope, so every MCP tool (including create/update/delete) actually works.
// Make sure this scope is also added under Google Auth Platform > Data Access in your project,
// alongside the narrower scopes Google's own MCP setup guide lists.
export const SCOPES = ["https://www.googleapis.com/auth/calendar"];

export function getOAuthClient(): OAuth2Client {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
    throw new Error(
      "Missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI. Copy .env.example to .env and fill it in."
    );
  }
  return new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI);
}

export function saveToken(tokens: unknown): void {
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));
}

function loadClient(): OAuth2Client {
  const client = getOAuthClient();

  if (process.env.GOOGLE_REFRESH_TOKEN) {
    client.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
    return client;
  }

  if (!fs.existsSync(TOKEN_PATH)) {
    throw new Error(
      `No token.json found at ${TOKEN_PATH}. Run "npm run authorize" once first to grant access.`
    );
  }
  const tokens = JSON.parse(fs.readFileSync(TOKEN_PATH, "utf-8"));
  client.setCredentials(tokens);
  client.on("tokens", (newTokens) => saveToken({ ...tokens, ...newTokens }));
  return client;
}

/** Returns a valid (auto-refreshed if needed) Google access token to use as the MCP bearer token. */
export async function getFreshAccessToken(): Promise<string> {
  const client = loadClient();
  const { token } = await client.getAccessToken();
  if (!token) throw new Error("Google did not return an access token.");
  return token;
}
