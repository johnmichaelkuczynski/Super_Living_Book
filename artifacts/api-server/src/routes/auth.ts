import { randomBytes } from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { db, usersTable } from "@workspace/db";
import { GetCurrentUserResponse } from "@workspace/api-zod";
import { cookieOptions, currentUser, SESSION_COOKIE, SESSION_DAYS } from "../lib/session";

const router: IRouter = Router();

const STATE_COOKIE = "oauth_state";
const CANONICAL_HOST = "superlivingbook.com";
// Hosts whose callback address is registered with Google. The development host
// is allowed too, and works once its callback is added in the Google console.
const HOSTS = new Set(
  [CANONICAL_HOST, `www.${CANONICAL_HOST}`, process.env["REPLIT_DEV_DOMAIN"]].filter(Boolean),
);
const RETURN_PATHS = new Set(["/", "/theoretical-knowledge"]);

const requestHost = (req: Request) => (req.get("x-forwarded-host") ?? req.get("host") ?? "").split(",")[0].trim();
const redirectUri = (host: string) => `https://${host}/api/auth/google/callback`;

router.get("/auth/google", (req, res): void => {
  const next = typeof req.query["next"] === "string" && RETURN_PATHS.has(req.query["next"]) ? req.query["next"] : "/";
  const host = requestHost(req);
  // The state cookie and the callback must share a host.
  if (!HOSTS.has(host)) {
    // Send the visitor to the main domain once; never bounce them in a loop.
    res.redirect(
      req.query["moved"]
        ? `${next}?signin=failed`
        : `https://${CANONICAL_HOST}/api/auth/google?moved=1&next=${encodeURIComponent(next)}`,
    );
    return;
  }
  const clientId = process.env["GOOGLE_CLIENT_ID"];
  if (!clientId) {
    res.redirect(`${next}?signin=failed`);
    return;
  }
  const state = randomBytes(24).toString("base64url");
  res.cookie(STATE_COOKIE, `${state}|${next}`, { ...cookieOptions, maxAge: 10 * 60 * 1000 });
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(host),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});

router.get("/auth/google/callback", async (req, res): Promise<void> => {
  const saved: unknown = req.signedCookies?.[STATE_COOKIE];
  const [state, next = "/"] = typeof saved === "string" ? saved.split("|") : [];
  res.clearCookie(STATE_COOKIE, cookieOptions);
  const host = requestHost(req);
  const code = req.query["code"];
  if (!state || req.query["state"] !== state || typeof code !== "string" || !HOSTS.has(host)) {
    res.redirect(`${next}?signin=failed`);
    return;
  }

  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({
        code,
        client_id: process.env["GOOGLE_CLIENT_ID"] ?? "",
        client_secret: process.env["GOOGLE_CLIENT_SECRET"] ?? "",
        redirect_uri: redirectUri(host),
        grant_type: "authorization_code",
      }),
    });
    const tokens = (await response.json()) as { id_token?: string; error?: string };
    if (!response.ok || !tokens.id_token) throw new Error(`Token exchange failed: ${tokens.error ?? response.status}`);

    // Received directly from Google over TLS, so the claims need checking but not the signature.
    const claims = JSON.parse(Buffer.from(tokens.id_token.split(".")[1] ?? "", "base64url").toString()) as {
      iss: string; aud: string; exp: number; sub: string;
      email?: string; email_verified?: boolean; name?: string; picture?: string;
    };
    if (
      !["https://accounts.google.com", "accounts.google.com"].includes(claims.iss) ||
      claims.aud !== process.env["GOOGLE_CLIENT_ID"] ||
      claims.exp * 1000 < Date.now() ||
      !claims.email ||
      !claims.email_verified
    ) {
      throw new Error("Google returned an unusable identity");
    }

    const profile = { email: claims.email, name: claims.name ?? claims.email, picture: claims.picture ?? null };
    await db
      .insert(usersTable)
      .values({ id: claims.sub, ...profile })
      .onConflictDoUpdate({ target: usersTable.id, set: { ...profile, lastLoginAt: new Date() } });

    const maxAge = SESSION_DAYS * 24 * 60 * 60 * 1000;
    res.cookie(SESSION_COOKIE, `${claims.sub}.${Date.now() + maxAge}`, { ...cookieOptions, maxAge });
    res.redirect(next);
  } catch (err) {
    req.log.error({ err }, "Google sign-in failed");
    res.redirect(`${next}?signin=failed`);
  }
});

router.get("/auth/me", async (req, res): Promise<void> => {
  const user = await currentUser(req);
  res.setHeader("Cache-Control", "no-store");
  res.json(
    GetCurrentUserResponse.parse({
      user: user && { name: user.name, email: user.email, picture: user.picture },
    }),
  );
});

router.post("/auth/logout", (_req, res): void => {
  res.clearCookie(SESSION_COOKIE, cookieOptions);
  res.sendStatus(204);
});

export default router;
