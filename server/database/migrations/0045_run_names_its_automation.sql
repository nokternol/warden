-- A run names the automation that ran as it was named then, so it still names it once the
-- automation is deleted. Existing runs take their automation's current name.
ALTER TABLE `automation_runs` ADD COLUMN `automationName` text NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE `automation_runs`
SET `automationName` = (SELECT a.`name` FROM `automations` a WHERE a.`id` = `automation_runs`.`automationId`)
WHERE `automationId` IS NOT NULL;
