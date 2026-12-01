-- An isolated projection for the verified accounting import. The existing
-- accounting reader populates these two relations with reviewed records.
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'mirlex_cabinet2_test' THEN RAISE EXCEPTION 'TEST_DATABASE_REQUIRED'; END IF;
END $$;

CREATE TABLE IF NOT EXISTS mirlex2_pp1990_750_source (
 organization_id text NOT NULL,
 report_year integer NOT NULL CHECK (report_year BETWEEN 2024 AND 2030),
 source_id text NOT NULL CHECK (source_id ~ '^[A-Za-z0-9._:-]{1,160}$'),
 source_version text NOT NULL CHECK (length(source_version) BETWEEN 1 AND 160),
 verified boolean NOT NULL DEFAULT false,
 PRIMARY KEY (organization_id, report_year, source_id, source_version)
);

CREATE TABLE IF NOT EXISTS mirlex2_pp1990_750_snapshot (
 organization_id text NOT NULL,
 report_year integer NOT NULL CHECK (report_year BETWEEN 2024 AND 2030),
 form_id text NOT NULL CHECK (form_id IN (
  'PP1990_APP1','PP1990_APP2','PP1990_APP3','PP1990_APP4','PP1990_APP6','PP1990_APP8',
  'PP750_APP2','PP750_APP3','PP750_INTENT_NOTICE','SURETY_299')),
 sources jsonb NOT NULL CHECK (jsonb_typeof(sources) = 'object' AND sources <> '{}'::jsonb),
 input jsonb NOT NULL CHECK (jsonb_typeof(input) = 'object'),
 verified boolean NOT NULL DEFAULT false,
 PRIMARY KEY (organization_id, report_year, form_id, sources)
);

CREATE OR REPLACE VIEW mirlex2_pp1990_750_accounting AS
SELECT snapshot.organization_id, snapshot.report_year, snapshot.form_id,
       ARRAY(SELECT s.key FROM jsonb_each(snapshot.sources) AS s ORDER BY s.key COLLATE "C") AS source_ids,
       snapshot.sources AS source_versions, snapshot.input, true AS verified
FROM mirlex2_pp1990_750_snapshot AS snapshot
WHERE snapshot.verified IS TRUE
  AND NOT EXISTS (
   SELECT 1 FROM jsonb_each(snapshot.sources) AS listed(source_id, source_version)
   WHERE jsonb_typeof(listed.source_version) <> 'string' OR NOT EXISTS (
    SELECT 1 FROM mirlex2_pp1990_750_source AS source
    WHERE source.organization_id = snapshot.organization_id
      AND source.report_year = snapshot.report_year
      AND source.source_id = listed.source_id
      AND source.source_version = (listed.source_version #>> '{}')
      AND source.verified IS TRUE
   )
  );

REVOKE ALL ON mirlex2_pp1990_750_source, mirlex2_pp1990_750_snapshot, mirlex2_pp1990_750_accounting FROM PUBLIC;
COMMIT;
