import { integer, pgTable, text } from "drizzle-orm/pg-core";

/** Site-wide tallies, one row per tally. */
export const siteStatsTable = pgTable("site_stats", {
  name: text("name").primaryKey(),
  value: integer("value").notNull().default(0),
});
