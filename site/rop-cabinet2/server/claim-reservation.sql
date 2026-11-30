-- Isolated staging migration. Apply only to Cabinet 2 test database.
BEGIN;
CREATE TABLE IF NOT EXISTS mirlex2_claim_source (
 organization_id text NOT NULL, source_id text NOT NULL,
 unit text NOT NULL CHECK (unit IN ('mass_grams','fee_kopecks')),
 capacity numeric(24,0) NOT NULL CHECK (capacity>=0),
 reserved numeric(24,0) NOT NULL DEFAULT 0 CHECK (reserved>=0 AND reserved<=capacity),
 PRIMARY KEY (organization_id,source_id)
);
CREATE TABLE IF NOT EXISTS mirlex2_claim_request (
 organization_id text NOT NULL, request_id text NOT NULL, fingerprint text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id,request_id)
);
CREATE TABLE IF NOT EXISTS mirlex2_claim_entry (
 organization_id text NOT NULL, request_id text NOT NULL, source_id text NOT NULL,
 amount numeric(24,0) NOT NULL CHECK(amount>0),
 PRIMARY KEY (organization_id,request_id,source_id),
 FOREIGN KEY (organization_id,request_id) REFERENCES mirlex2_claim_request(organization_id,request_id),
 FOREIGN KEY (organization_id,source_id) REFERENCES mirlex2_claim_source(organization_id,source_id)
);
REVOKE ALL ON mirlex2_claim_source,mirlex2_claim_request,mirlex2_claim_entry FROM PUBLIC;
COMMIT;
