-- The themes a title finder was asked for, and the titles it found for them with their keywords.
-- Found titles are never library titles: nothing a rule, automation or run reads holds them, and
-- they are rebuilt from the services.
CREATE TABLE `found_theme` (
  `providerId` integer NOT NULL REFERENCES `metadata_provider`(`id`) ON DELETE cascade,
  `name` text NOT NULL,
  `themeId` integer,
  PRIMARY KEY(`providerId`, `name`)
);
--> statement-breakpoint
CREATE TABLE `found_title` (
  `providerId` integer NOT NULL REFERENCES `metadata_provider`(`id`) ON DELETE cascade,
  `contentType` text NOT NULL,
  `tmdbId` integer NOT NULL,
  `title` text NOT NULL,
  `year` integer,
  `keywords` text NOT NULL,
  `readAt` integer NOT NULL,
  PRIMARY KEY(`providerId`, `contentType`, `tmdbId`)
);
