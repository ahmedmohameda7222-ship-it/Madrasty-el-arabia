import {PGlite} from "@electric-sql/pglite";
import {btree_gist} from "@electric-sql/pglite/contrib/btree_gist";
import {pgcrypto} from "@electric-sql/pglite/contrib/pgcrypto";
import {readdirSync,readFileSync} from 'node:fs';
const path="supabase/migrations";
const db=new PGlite(process.env.ISOLATED_PGLITE_PATH ?? (()=>{throw new Error("Set a disposable isolated database path")})(),{extensions:{btree_gist,pgcrypto}});
await db.waitReady;
try{
 await db.exec(`
 create role supabase_auth_admin;create role anon;create role authenticated;create role service_role;
 create schema extensions;create schema auth;create schema storage;
 create extension pgcrypto with schema extensions;
 create table auth.users(id uuid primary key default gen_random_uuid(),email text,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz,created_at timestamptz default now(),updated_at timestamptz default now(),raw_app_meta_data jsonb,raw_user_meta_data jsonb);
 create table auth.sessions(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users,created_at timestamptz default now(),not_after timestamptz,aal text);
 create table auth.mfa_factors(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users,status text);
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 set search_path=public,extensions,pg_catalog;
 `);
 const through=process.env.ISOLATED_PGLITE_THROUGH;
 if(through&&!/^\d{14}$/.test(through))throw Error("Invalid isolated replay boundary");
 const files=readdirSync(path).filter(f=>f.endsWith(".sql")&&(!through||f.slice(0,14)<=through)).sort();
 for(const file of files){try{await db.exec(readFileSync(path+"/"+file,"utf8"));console.log("PASS",file)}catch(e){console.log("FAIL",file,e.code,e.message,e.detail??"",e.position??"");throw e}}
 console.log("REPLAY COMPLETE",files.length);
}catch(e){console.log("REPLAY FAILED",e.code,e.message);process.exitCode=1}
finally{await db.close()}
