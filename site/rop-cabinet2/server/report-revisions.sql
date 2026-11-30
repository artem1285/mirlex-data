-- Isolated Cabinet 2 draft storage. Apply only to mirlex_cabinet2_test.
BEGIN;
DO $$ BEGIN IF current_database() <> 'mirlex_cabinet2_test' THEN RAISE EXCEPTION 'TEST_DATABASE_REQUIRED'; END IF; END $$;
CREATE TABLE IF NOT EXISTS mirlex2_report_head (
 organization_id text NOT NULL, report_year integer NOT NULL CHECK(report_year BETWEEN 2024 AND 2100),
 report_id text NOT NULL, form_id text NOT NULL, version integer NOT NULL DEFAULT 0 CHECK(version >= 0),
 digest text CHECK(digest ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(organization_id,report_year,report_id),
 CHECK((version=0 AND digest IS NULL) OR (version>0 AND digest IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS mirlex2_report_revision (
 organization_id text NOT NULL, report_year integer NOT NULL, report_id text NOT NULL,
 version integer NOT NULL CHECK(version>0), digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 previous_digest text CHECK(previous_digest ~ '^[0-9a-f]{64}$'),
 revision jsonb NOT NULL, body jsonb NOT NULL, source_ids jsonb NOT NULL,
 created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,report_year,report_id,version),
 FOREIGN KEY(organization_id,report_year,report_id) REFERENCES mirlex2_report_head(organization_id,report_year,report_id),
 CHECK(jsonb_typeof(source_ids)='array' AND jsonb_typeof(body)='object' AND jsonb_typeof(revision)='object'),
 CHECK((version=1 AND previous_digest IS NULL) OR (version>1 AND previous_digest IS NOT NULL))
);
REVOKE ALL ON mirlex2_report_head,mirlex2_report_revision FROM PUBLIC;
COMMIT;
