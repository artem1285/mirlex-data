import {allocateGuarantee} from './guarantee1990.mjs';
function checks(f){let n=0;const eq=(a,b)=>{if(a!==b)throw Error(`${a} != ${b}`);n++};const amt=(r,x)=>eq(BigInt(r.numerator),BigInt(x)*BigInt(r.denominator));const row={id:"a",organizationId:"o",year:2026,table:"T1",requiredKg:10000,prepaidKg:0,creditedKg:4000,grossKopecks:6000000};const g={id:"g",organizationId:"o",claimYear:2026,verified:true,previouslyClaimed:false,rowIds:["a","b"],feeKopecks:1000000,rateBasisPoints:1500};const b={verified:true,year:2026,organizationId:"o",rows:[row,{...row,id:"b",creditedKg:2000,grossKopecks:8000000}],guarantees:[g]};let r=f(b);eq(r.status,"STAGING");amt(r.rows[0].deduction,200000);amt(r.rows[1].deduction,100000);eq(f({...b,guarantees:[g,g]}).status,"BLOCKED");eq(f({...b,guarantees:[{...g,previouslyClaimed:true}]}).status,"BLOCKED");eq(f({...b,rows:[row,{...b.rows[1],table:"T2"}]}).reason,"CROSS_TABLE_SCOPE_REVIEW");eq(f({...b,guarantees:[g,{...g,id:"g2",rowIds:["a"]}]}).reason,"OVERLAPPING_SCOPE_REVIEW");r=f({...b,rows:[row],guarantees:[{...g,rowIds:["a"],feeKopecks:1000000},{...g,id:"g2",rowIds:["a"],feeKopecks:1000000,rateBasisPoints:900}]});amt(r.rows[0].deduction,480000);eq(f({...b,verified:false}).status,"BLOCKED");return n}
console.log('Passed:',checks(allocateGuarantee));

const row={id:'a',organizationId:'o',year:2026,table:'T1',requiredKg:10000,prepaidKg:0,creditedKg:4000,grossKopecks:6000000};
const b={verified:true,year:2026,organizationId:'o',rows:[row,{...row,id:'b',table:'T2'}],guarantees:[{id:'g',organizationId:'o',claimYear:2026,verified:true,previouslyClaimed:false,rowIds:['a','b'],feeKopecks:1000000,rateBasisPoints:1500,calculationTable:'T1',tableSelectionVerified:true}]};
const x=allocateGuarantee(b);
if(x.status!=='STAGING'||x.rows.length!==1||x.rows[0].rowId!=='a'||BigInt(x.rows[0].deduction.numerator)!==400000n*BigInt(x.rows[0].deduction.denominator))throw Error('CROSS_TABLE_SINGLE_DEDUCTION_FAILED');
if(allocateGuarantee({...b,guarantees:[{...b.guarantees[0],tableSelectionVerified:false}]}).reason!=='CROSS_TABLE_SCOPE_REVIEW')throw Error('UNVERIFIED_TABLE_ACCEPTED');
if(allocateGuarantee({...b,guarantees:[b.guarantees[0],{...b.guarantees[0],id:'g2',calculationTable:'T2'}]}).status!=='BLOCKED')throw Error('CROSS_TABLE_DOUBLE_DEDUCTION_ACCEPTED');

const same={...b,rows:[row,{...row,id:'b',creditedKg:2000,grossKopecks:8000000}],guarantees:[
 {...b.guarantees[0],jointScopeVerified:true},
 {...b.guarantees[0],id:'g2',feeKopecks:2000000,rateBasisPoints:900,jointScopeVerified:true}]};
const multi=allocateGuarantee(same);
if(multi.status!=='STAGING'||multi.rows.length!==2)throw Error('MULTI_GUARANTEE_SAME_SCOPE_FAILED');
if(BigInt(multi.rows[0].deduction.numerator)!==600000n*BigInt(multi.rows[0].deduction.denominator)||BigInt(multi.rows[1].deduction.numerator)!==300000n*BigInt(multi.rows[1].deduction.denominator))throw Error('MULTI_GUARANTEE_ALLOCATION_FAILED');
if(allocateGuarantee({...same,guarantees:[same.guarantees[0],{...same.guarantees[1],jointScopeVerified:false}]}).reason!=='MULTIPLE_MULTIROW_GUARANTEES_REVIEW')throw Error('UNVERIFIED_MULTI_SCOPE_ACCEPTED');

const exactRow={...row,id:'exact',requiredKg:'10.00050',prepaidKg:'2.001',creditedKg:'3.002',grossKopecks:undefined,grossKopecksExact:{numerator:'9995',denominator:'2'}};
const exactG={...b.guarantees[0],rowIds:['exact'],feeKopecks:10000};
const exactResult=allocateGuarantee({...b,rows:[exactRow],guarantees:[exactG]});
if(exactResult.status!=='STAGING')throw Error('FRACTIONAL_GUARANTEE_BLOCKED');
if(BigInt(exactResult.rows[0].deduction.numerator)*2n!==BigInt(exactResult.rows[0].deduction.denominator)*999n+BigInt(exactResult.rows[0].deduction.denominator)/2n) {
 const z=exactResult.rows[0].deduction;
 if(BigInt(z.numerator)*20n!==BigInt(z.denominator)*9995n)throw Error('FRACTIONAL_GUARANTEE_CAP');
}
