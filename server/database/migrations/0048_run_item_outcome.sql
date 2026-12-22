-- Each source copy a run targeted records what the run's task did to it: done, not done, or not
-- confirmed. Copies from runs recorded before this migration read as not confirmed.
ALTER TABLE `automation_run_items` ADD COLUMN `outcome` text DEFAULT 'unconfirmed' NOT NULL;
