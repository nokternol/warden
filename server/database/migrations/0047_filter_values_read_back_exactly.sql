-- A stored filter value reads back exactly for its rule's data type. Earlier versions wrote any
-- text for a yes/no rule and read '1' as yes and every other text as no; this keeps each row's
-- meaning in the only texts a yes/no rule now reads: 'true' and 'false'.
UPDATE `media_query_filter_values`
SET `value` = CASE WHEN `value` IN ('true', '1') THEN 'true' ELSE 'false' END
WHERE `ruleKey` IN ('watched', 'hasFile', 'monitored', 'isFavorite', 'isAvailable', 'ended', 'hasIssue')
  AND `value` NOT IN ('true', 'false');
--> statement-breakpoint
-- Earlier versions read an empty number as 0; a number rule now reads only numeric text.
UPDATE `media_query_filter_values`
SET `value` = '0'
WHERE `ruleKey` = 'requestStatus' AND trim(`value`) = '';
