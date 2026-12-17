-- Metadata history, separate from immutable original bytes and historical operation snapshots.
BEGIN;
DO $$ BEGIN IF current_database() <> 'mirlex_cabinet2_test' OR current_schema() NOT IN ('cabinet2_staging','public') THEN RAISE EXCEPTION 'TEST_DATABASE_REQUIRED'; END IF; END $$;
CREATE TABLE IF NOT EXISTS mirlex2_document_registry (
 organization_id text NOT NULL,
 report_year int NOT NULL,
 document_id uuid NOT NULL,
 revision int NOT NULL CHECK(revision>0),
 original_version int NOT NULL,
 snapshot jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,report_year,document_id,revision),
 FOREIGN KEY(organization_id,report_year,document_id,original_version)
 REFERENCES mirlex2_act_original(organization_id,report_year,document_id,version)
);
REVOKE ALL ON mirlex2_document_registry FROM PUBLIC;
COMMIT;
