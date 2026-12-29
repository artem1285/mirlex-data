// PP1991 isolated, read-only comparison of claim revisions; never an official Minpromtorg correction.
const validId = x => typeof x === 'string' && x.trim().length > 0;
const validMass = x => typeof x === 'string' && /^\d{1,24}$/.test(x) && BigInt(x) > 0n;
const fail = reason => ({status:'BLOCKED',reason,officialConfirmation:false,publicationAllowed:false});
function index(rows, organizationId, year, procedure) {
 const entries = new Map();
 const physicalLines = new Map();
 for (const row of rows) {
  if (!row || row.organizationId !== organizationId || row.year !== year || row.procedure !== procedure || !validId(row.claimId) || !validId(row.sourceId) || !validId(row.lineId) || !validMass(row.grams) || row.evidenceVerified !== true) return {error:'INVALID_CLAIM'};
  const key = row.claimId.trim();
  if (entries.has(key)) return {error:'DUPLICATE_CLAIM'};
  const sourceId=row.sourceId.trim(), lineId=row.lineId.trim();
  if (!sourceId || !lineId) return {error:'INVALID_CLAIM'};
  const physicalKey=JSON.stringify([sourceId,lineId]);
  if (physicalLines.has(physicalKey)) return {error:'DUPLICATE_SOURCE_LINE'};
  physicalLines.set(physicalKey,key);
  entries.set(key, {sourceId,lineId,grams:BigInt(row.grams)});
 }
 return {entries};
}
export function preview1991ClaimRevisionDelta({organizationId,year,procedure,previousRevision,currentRevision,previousClaims,currentClaims}={}) {
 if (!validId(organizationId) || !Number.isInteger(year) || year < 2024 || year > 2100 || !['ROP_SECONDARY','MANDATORY_SHARE'].includes(procedure) || !validId(previousRevision) || !validId(currentRevision) || previousRevision.trim()===currentRevision.trim() || !Array.isArray(previousClaims) || !Array.isArray(currentClaims)) return fail('INVALID_CONTEXT');
 const before=index(previousClaims,organizationId,year,procedure);
 if(before.error) return fail(before.error);
 const after=index(currentClaims,organizationId,year,procedure);
 if(after.error) return fail(after.error);
 const changes=[];
 for(const claimId of [...new Set([...before.entries.keys(),...after.entries.keys()])].sort()) {
  const a=before.entries.get(claimId), b=after.entries.get(claimId);
  if(a && b && a.sourceId===b.sourceId && a.lineId===b.lineId && a.grams===b.grams) continue;
  changes.push({claimId,kind:!a?'ADDED':!b?'REMOVED':(a.sourceId!==b.sourceId || a.lineId!==b.lineId)?'SOURCE_CHANGED':'MASS_CHANGED',previousSourceId:a?.sourceId??null,currentSourceId:b?.sourceId??null,previousLineId:a?.lineId??null,currentLineId:b?.lineId??null,previousGrams:(a?.grams??0n).toString(),currentGrams:(b?.grams??0n).toString(),deltaGrams:((b?.grams??0n)-(a?.grams??0n)).toString()});
 }
 const total=entries=>[...entries.values()].reduce((sum,x)=>sum+x.grams,0n);
 const previousGrams=total(before.entries),currentGrams=total(after.entries);
 return {status:'STAGING',officialConfirmation:false,publicationAllowed:false,requiresAuthenticDecisionVerification:true,requiresPersistentTransaction:true,requiresLegalReview:true,procedure,previousRevision,currentRevision,previousGrams:previousGrams.toString(),currentGrams:currentGrams.toString(),deltaGrams:(currentGrams-previousGrams).toString(),changes};
}
