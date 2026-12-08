-- Settings > Branding gains a typeface and a background tone, and Pick Care's
-- default accent moves from terracotta to turmeric. A deployment that chose its
-- own colours keeps its look exactly: Inter and the tinted (cool) background it
-- had. One still on the shipped Pick Care colours moves to the new defaults.
ALTER TABLE `branding_settings` MODIFY COLUMN `accent_color` varchar(7) NOT NULL DEFAULT '#E8B03A';--> statement-breakpoint
ALTER TABLE `branding_settings` ADD `font_family` enum('atkinson','inter','source-sans') DEFAULT 'atkinson' NOT NULL;--> statement-breakpoint
ALTER TABLE `branding_settings` ADD `surface_tone` enum('warm','cool') DEFAULT 'warm' NOT NULL;--> statement-breakpoint
UPDATE `branding_settings` SET `font_family` = 'inter', `surface_tone` = 'cool' WHERE UPPER(`primary_color`) <> '#0F5C5C' OR UPPER(`accent_color`) <> '#BA5942';--> statement-breakpoint
UPDATE `branding_settings` SET `accent_color` = '#E8B03A' WHERE UPPER(`primary_color`) = '#0F5C5C' AND UPPER(`accent_color`) = '#BA5942';
