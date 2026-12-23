-- A run records the titles it left out for an unknown fact, as JSON `{ count, facts }`. Runs
-- recorded before this migration, and runs that left none out, read as null.
ALTER TABLE `automation_runs` ADD COLUMN `leftOut` text;
