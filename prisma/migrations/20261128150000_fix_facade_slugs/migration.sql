-- "ç" in "Façade" was dropped by the v2 slug generator; fix the four slugs (FKs cascade on update).
UPDATE "services" SET "slug" = 'cladding-and-facade-specialist' WHERE "slug" = 'cladding-and-fa-ade-specialist';
UPDATE "trades" SET "slug" = 'facade-consultant' WHERE "slug" = 'fa-ade-consultant';
UPDATE "trades" SET "slug" = 'facade-installer' WHERE "slug" = 'fa-ade-installer';
UPDATE "trades" SET "slug" = 'facade-engineer' WHERE "slug" = 'fa-ade-engineer';
