-- A run says what it did and in which service: its task's label and its provider's name as they
-- were when it was recorded, so it still says so once the automation or the provider is gone.
-- Both are empty for a system run, and for a run recorded before this migration.
ALTER TABLE `automation_runs` ADD COLUMN `taskLabel` text;
--> statement-breakpoint
ALTER TABLE `automation_runs` ADD COLUMN `providerName` text;
