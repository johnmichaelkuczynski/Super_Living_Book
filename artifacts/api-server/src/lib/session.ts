import type { CookieOptions, NextFunction, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";

export const SESSION_COOKIE = "session";
export const SESSION_DAYS = 30;

export const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  signed: true,
  path: "/",
};

/** The signed-in user, or null. The cookie is signed, so its contents can be trusted. */
export async function currentUser(req: Request) {
  const raw: unknown = req.signedCookies?.[SESSION_COOKIE];
  if (typeof raw !== "string") return null;
  const [id, expires] = raw.split(".");
  if (!id || !(Number(expires) > Date.now())) return null;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  return user ?? null;
}

/**
 * For later: put this in front of any route that should require sign-in,
 * e.g. router.post("/book/dialogue", requireUser, ...). Nothing uses it yet.
 */
export async function requireUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = await currentUser(req);
  if (!user) {
    res.status(401).json({ error: "Please sign in with Google to continue." });
    return;
  }
  res.locals["user"] = user;
  next();
}
