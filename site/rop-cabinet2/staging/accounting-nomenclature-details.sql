BEGIN;
DO $$ BEGIN
 IF current_database() <> 'mirlex_cabinet2_test' OR current_schema() NOT IN ('cabinet2_staging','public') THEN
  RAISE EXCEPTION 'TEST_DATABASE_REQUIRED';
 END IF;
END $$;
ALTER TABLE mirlex2_nomenclature
 ADD COLUMN IF NOT EXISTS article text,
 ADD COLUMN IF NOT EXISTS unit_mass_kg numeric(17,9),
 ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb,
 ADD COLUMN IF NOT EXISTS archived_at timestamptz;
COMMIT;
