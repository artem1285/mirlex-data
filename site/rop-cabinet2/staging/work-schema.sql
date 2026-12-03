BEGIN;
DO $$ BEGIN IF current_database() <> 'mirlex_cabinet2_test' THEN RAISE EXCEPTION 'TEST_DATABASE_REQUIRED'; END IF; END $$;
create table if not exists mirlex2_demo_scenario (
 organization_id text primary key, name text not null, gross_kg text not null,
 version int not null default 1, visited boolean not null default false
);
alter table mirlex2_demo_scenario add column if not exists profile_details jsonb not null default '{}'::jsonb;
alter table mirlex2_demo_scenario add column if not exists operations jsonb not null default '[]'::jsonb;
create table if not exists mirlex2_operation_history (
 organization_id text not null, operation_id uuid not null, version integer not null,
 snapshot jsonb not null, created_at timestamptz not null default now(),
 primary key (organization_id,operation_id,version)
);
create table if not exists mirlex2_contract_revision (
 organization_id text not null, contract_id uuid not null, version integer not null,
 snapshot jsonb not null, created_at timestamptz not null default now(),
 primary key (organization_id,contract_id,version)
);
create table if not exists mirlex2_act_intake (
 organization_id text not null, act_id text not null, version integer not null,
 digest text not null, snapshot jsonb not null, created_at timestamptz not null default now(),
 primary key (organization_id,act_id,version), unique (organization_id,act_id,digest)
);
create table if not exists mirlex2_nomenclature (
 organization_id text not null, id uuid not null, version int not null default 1,
 type text not null, code text not null, name text not null, name_key text not null,
 primary key (organization_id,id), unique (organization_id,type,code,name_key)
);
COMMIT;
