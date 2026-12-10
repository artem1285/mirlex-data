BEGIN;
DO $$ BEGIN
 IF current_database() <> 'mirlex_cabinet2_test' OR current_schema() NOT IN ('cabinet2_staging','public') THEN
  RAISE EXCEPTION 'TEST_DATABASE_REQUIRED';
 END IF;
END $$;
create table if not exists mirlex2_nomenclature (
 organization_id text not null, id uuid not null, version int not null default 1,
 type text not null, code text not null, name text not null, name_key text not null,
 primary key (organization_id,id), unique (organization_id,type,code,name_key)
);
COMMIT;
