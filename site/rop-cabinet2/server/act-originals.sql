-- Test-only original documents. No production migration or public grants.
BEGIN;
DO $$ BEGIN IF current_database() <> 'mirlex_cabinet2_test' THEN RAISE EXCEPTION 'TEST_DATABASE_REQUIRED'; END IF; END $$;
CREATE TABLE IF NOT EXISTS mirlex2_act_original (
 organization_id text NOT NULL,
 report_year integer NOT NULL CHECK(report_year BETWEEN 2024 AND 2030),
 document_id uuid NOT NULL,
 version integer NOT NULL CHECK(version>0),
 file_name text NOT NULL CHECK(length(file_name) BETWEEN 1 AND 255),
 mime_type text NOT NULL CHECK(mime_type IN ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','image/png','image/jpeg')),
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 20971520),
 created_by text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,report_year,document_id,version)
);
REVOKE ALL ON mirlex2_act_original FROM PUBLIC;
COMMIT;
