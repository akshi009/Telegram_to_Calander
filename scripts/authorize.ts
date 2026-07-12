/**
 * One-time setup script. Run with `npm run authorize`.
 * Opens the Google consent screen, catches the redirect, exchanges the code
 * for tokens, and saves them to token.json.
 */
import http from "node:http";
import { URL } from "node:url";
import { getOAuthClient, saveToken, SCOPES } from "../src/googleAuth.js";

async function main() {
  const client = getOAuthClient();
  const redirectUri = new URL(process.env.GOOGLE_REDIRECT_URI!);

  const authUrl = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
  });

  console.log("\n1. Open this URL and sign in / grant access:\n");
  console.log(authUrl);
  console.log(`\n2. Waiting for the redirect back to ${redirectUri.origin} ...\n`);

  const code: string = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (!req.url) return;
      const url = new URL(req.url, redirectUri.origin);
      if (url.pathname !== redirectUri.pathname) {
        res.writeHead(404).end();
        return;
      }
      const authCode = url.searchParams.get("code");
      const error = url.searchParams.get("error");
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(
        error
          ? `<h2>Authorization failed: ${error}. You can close this tab.</h2>`
          : "<h2>Authorized. You can close this tab and return to the terminal.</h2>"
      );
      server.close();
      if (error || !authCode) reject(new Error(error ?? "No code returned"));
      else resolve(authCode);
    });
    server.listen(Number(redirectUri.port) || 80);
  });

  const { tokens } = await client.getToken(code);
  saveToken(tokens);
  console.log("\nSaved token.json. You can now run the bot with `npm run dev`.\n");
}

main().catch((err) => {
  console.error("Authorization failed:", err);
  process.exit(1);
});
