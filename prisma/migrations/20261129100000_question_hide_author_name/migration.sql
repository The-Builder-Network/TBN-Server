-- Let askers hide their name on public question views (additive, defaulted).
ALTER TABLE "questions" ADD COLUMN "hideAuthorName" BOOLEAN NOT NULL DEFAULT false;
