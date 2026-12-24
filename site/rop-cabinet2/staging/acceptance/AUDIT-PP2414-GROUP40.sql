-- Read-only inventory of imported packaging that uses the restored range.
-- Run with psql -v ON_ERROR_STOP=1 -v cabinet_schema=<verified_schema> -f this-file.sql
-- The result contains identifiers only and should remain within MIRLEX.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '30s';

WITH entries AS (
    SELECT scenario.organization_id, entry
    FROM :"cabinet_schema".mirlex2_demo_scenario AS scenario
    CROSS JOIN LATERAL jsonb_array_elements(scenario.operations) AS operations(entry)
    WHERE entry->>'type' IN ('eaeu', 'nonEaeu')
), candidates AS (
    SELECT organization_id, entry,
           coalesce(nullif(btrim(entry->>'packagingMark'), ''), btrim(entry->>'code')) AS lookup_marking
    FROM entries
)
SELECT organization_id, entry->>'id' AS operation_id,
       coalesce(entry->>'reportYear', left(entry->>'date', 4)) AS report_year,
       entry->>'date' AS operation_date, lookup_marking,
       entry->>'ropStatus' AS saved_classification,
       entry->>'archived' IS NOT DISTINCT FROM 'true' AS archived,
       entry->>'ropStatus' IS DISTINCT FROM 'listed' AS needs_reclassification
FROM candidates
WHERE lookup_marking ~* '^(O|OTHER|-)[[:space:]]*/[[:space:]]*(0?[89]|1[0-9])$'
ORDER BY report_year, organization_id, operation_id;

ROLLBACK;
