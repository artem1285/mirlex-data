// Server-only transactional claim reservation. Amounts are integer grams or kopecks.
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9._:-]{1,160}$/.test(x);
const amount=x=>typeof x==='string'&&/^[0-9]{1,24}$/.test(x)&&BigInt(x)>0n;
export async function reserveClaims(db,{organizationId,requestId,claims,scopeFingerprint}={}){
 if(!db||typeof db.connect!=='function'||!validId(organizationId)||!validId(requestId)||!Array.isArray(claims)||!claims.length||claims.length>1000)throw Error('INVALID_RESERVATION');
 if(scopeFingerprint!==undefined&&(typeof scopeFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(scopeFingerprint)))throw Error('INVALID_SCOPE_FINGERPRINT');
 const seen=new Set(), totals=new Map();
 for(const c of claims){
  if(!c||!validId(c.sourceId)||!['mass_grams','fee_kopecks'].includes(c.unit)||!amount(c.amount)||seen.has(c.sourceId))throw Error('INVALID_OR_DUPLICATE_CLAIM');
  seen.add(c.sourceId);totals.set(c.sourceId,c);
 }
 const sorted=[...totals.values()].sort((a,b)=>a.sourceId<b.sourceId?-1:1);
 const entries=sorted.map(c=>[c.sourceId,c.unit,BigInt(c.amount).toString()]);
 const fingerprint=JSON.stringify(scopeFingerprint===undefined?entries:{scopeFingerprint,entries});
 const client=await db.connect();
 try{
  await client.query('BEGIN');
  const inserted=await client.query('INSERT INTO mirlex2_claim_request (organization_id,request_id,fingerprint) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING request_id',[organizationId,requestId,fingerprint]);
  if(!inserted.rowCount){
   const old=await client.query('SELECT fingerprint FROM mirlex2_claim_request WHERE organization_id=$1 AND request_id=$2',[organizationId,requestId]);
   if(old.rows[0]?.fingerprint!==fingerprint)throw Error('IDEMPOTENCY_CONFLICT');
   await client.query('COMMIT');return {status:'RESERVED',replayed:true};
  }
  for(const c of sorted){
   const r=await client.query('UPDATE mirlex2_claim_source SET reserved=reserved+$3::numeric WHERE organization_id=$1 AND source_id=$2 AND unit=$4 AND reserved+$3::numeric<=capacity RETURNING source_id',[organizationId,c.sourceId,c.amount,c.unit]);
   if(r.rowCount!==1)throw Error('SOURCE_UNAVAILABLE_OR_EXCEEDED');
   await client.query('INSERT INTO mirlex2_claim_entry (organization_id,request_id,source_id,amount) VALUES ($1,$2,$3,$4)',[organizationId,requestId,c.sourceId,c.amount]);
  }
  await client.query('COMMIT');return {status:'RESERVED',replayed:false};
 }catch(e){try{await client.query('ROLLBACK')}catch{}throw e;}finally{client.release();}
}
