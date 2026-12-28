import { Router, type IRouter } from "express";
import { eq, sql } from "drizzle-orm";
import { db, siteStatsTable } from "@workspace/db";
import { GetVisitorsResponse, RecordVisitResponse } from "@workspace/api-zod";

const router: IRouter = Router();
const VISITORS = "visitors";

router.get("/visitors", async (_req, res): Promise<void> => {
  const [row] = await db.select().from(siteStatsTable).where(eq(siteStatsTable.name, VISITORS));
  res.json(GetVisitorsResponse.parse({ count: row?.value ?? 0 }));
});

router.post("/visitors", async (_req, res): Promise<void> => {
  const [row] = await db
    .insert(siteStatsTable)
    .values({ name: VISITORS, value: 1 })
    .onConflictDoUpdate({
      target: siteStatsTable.name,
      set: { value: sql`${siteStatsTable.value} + 1` },
    })
    .returning();
  res.json(RecordVisitResponse.parse({ count: row.value }));
});

export default router;
