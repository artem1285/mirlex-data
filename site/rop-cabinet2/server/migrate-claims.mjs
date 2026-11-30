import {readFile} from 'node:fs/promises';
import pg from 'pg';
if(process.env.MIRLEX_CABINET2_STAGE!=='test'||!process.env.CABINET2_TEST_DATABASE_URL)throw Error('EXPLICIT_TEST_DATABASE_REQUIRED');
const pool=new pg.Pool({connectionString:process.env.CABINET2_TEST_DATABASE_URL,max:1});
const c=await pool.connect();
try{
 const {rows}=await c.query('SELECT current_database() AS name');
 if(rows[0]?.name!==process.env.CABINET2_EXPECTED_TEST_DATABASE)throw Error('TEST_DATABASE_IDENTITY_MISMATCH');
 await c.query(await readFile(new URL('./claim-reservation.sql',import.meta.url),'utf8'));
 console.log('Cabinet 2 claim schema applied');
}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();await pool.end();}
