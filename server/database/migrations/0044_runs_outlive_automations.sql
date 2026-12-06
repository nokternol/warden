-- A run outlives its automation: deleting the automation (or its provider, which deletes its
-- automations) empties the run's automationId rather than deleting the run and its run items.
-- The rebuild keeps every row; foreign keys are off so dropping the old table does not cascade.
PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `automation_runs_new` (
  `id`             INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  `automationId`   INTEGER REFERENCES `automations`(`id`) ON DELETE SET NULL,
  `ranAt`          TEXT DEFAULT (datetime('now')) NOT NULL,
  `status`         TEXT NOT NULL,
  `itemCount`      INTEGER,
  `error`          TEXT,
  `createdAt`      TEXT DEFAULT (datetime('now')) NOT NULL,
  `kind`           TEXT NOT NULL DEFAULT 'user',
  `freshnessAsOf`  INTEGER,
  `freshnessStale` TEXT
);
--> statement-breakpoint
INSERT INTO `automation_runs_new`
  (`id`, `automationId`, `ranAt`, `status`, `itemCount`, `error`, `createdAt`, `kind`, `freshnessAsOf`, `freshnessStale`)
SELECT `id`, `automationId`, `ranAt`, `status`, `itemCount`, `error`, `createdAt`, `kind`, `freshnessAsOf`, `freshnessStale`
FROM `automation_runs`;
--> statement-breakpoint
DROP TABLE `automation_runs`;
--> statement-breakpoint
ALTER TABLE `automation_runs_new` RENAME TO `automation_runs`;
--> statement-breakpoint
CREATE INDEX `IDX_automation_runs_automationId` ON `automation_runs` (`automationId`);
--> statement-breakpoint
PRAGMA foreign_keys=ON;
