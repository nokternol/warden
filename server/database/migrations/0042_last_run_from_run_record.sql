-- An automation's last run is read from its run record, so the summary columns that copied it go.
-- A summary with no executed run behind it (a database older than the run record) becomes a run
-- first, with the summary's status, item count and error, and its time as when the run started:
-- Warden keeps the history of what it did.
INSERT INTO `automation_runs` (`automationId`, `ranAt`, `status`, `itemCount`, `error`, `kind`)
SELECT a.`id`, datetime(a.`lastRunAt`), COALESCE(a.`lastRunStatus`, 'success'),
       COALESCE(a.`lastRunItemCount`, 0), a.`lastRunError`, a.`kind`
FROM `automations` a
WHERE a.`lastRunAt` IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM `automation_runs` r
    WHERE r.`automationId` = a.`id` AND r.`status` IN ('success', 'error')
  );
--> statement-breakpoint
ALTER TABLE `automations` DROP COLUMN `lastRunAt`;
--> statement-breakpoint
ALTER TABLE `automations` DROP COLUMN `lastRunItemCount`;
--> statement-breakpoint
ALTER TABLE `automations` DROP COLUMN `lastRunStatus`;
--> statement-breakpoint
ALTER TABLE `automations` DROP COLUMN `lastRunError`;
