import test from 'node:test';
import assert from 'node:assert/strict';
import {exactKg,sumKg,roundedKg,exactRequiredKg,validJournalKg} from './journal-mass.mjs';
import {prepareWorkingFee} from './pp1990-working-journal.mjs';
const organizationId='test-org',year=2026,asOf='2026-12-29';
const profile={id:organizationId,type:'legal',name:'Организация',legalForm:'ООО',inn:'1234567890',kpp:'987654321',ogrn:'1234567890123',address:'Адрес',registrationDocument:'Запись',okved:'13.92',okato:'12345678',oktmo:'12345678',phone:'+70000000000',preparerName:'Эколог',preparerPosition:'Эколог',roles:['producer','importer']};
const goods='Мониторы, подключаемые к компьютеру';
const op=(id,quantity)=>({id,type:'production',date:'2026-03-01',name:goods,code:'26.20.17.110',reference:'УПД-'+id,quantity});
test('Manual 29.12 item 3.1 exact decimal journal and separate legal aggregation',()=>{
 assert.equal(exactKg('0,123456789'),'0.123456789');assert.equal(sumKg(['0.123456789','0.876543211']),'1');
 assert.equal(roundedKg('0.499999999'),'0');assert.equal(roundedKg('0.500000000'),'1');
 assert.equal(exactRequiredKg('0.600000001',35),'0.21000000035');assert.ok(validJournalKg('0.000000001'));assert.equal(validJournalKg('0.0000000001'),false);
 const context=prepareWorkingFee({organizationId,year,asOf,profile,operations:[op('a','0.300000001'),op('b','0.3')]});
 assert.equal(context.record.grossKg,'0.600000001');
 assert.equal(context.calculation.analyticalRequiredKgExact,'0.21000000035');
 assert.equal(context.records[0].grossKg,'0.600000001');
 assert.equal(context.reports.PP741_APP1.rows[0].grossKg,'1');
 assert.equal(context.calculation.positions[0].grossKg,'0.600000001');
 assert.equal(context.calculation.positions[0].analyticalRequiredKg,'0.21000000035');
 assert.deepEqual(context.calculation.issues,[]);
});
test('Manual 29.12 item 3.1 experiment preserves source precision in annual mass and requirement',()=>{
 const operation={id:'f',type:'nonEaeu',date:'2026-09-10',name:'Брюки мужские или для мальчиков трикотажные или вязаные',code:'6103490001',reference:'ДТ-1',quantity:'1.123456789'};
 const context=prepareWorkingFee({organizationId,year,asOf,profile,operations:[operation]});
 assert.equal(context.record.grossKg,'1.123456789');
 assert.deepEqual(context.calculation.issues,[]);
 assert.equal(context.reports.PP750_APP2.rows[0].grossKg,'1.123456789');
 const r=context.calculation.positions[0];
 assert.equal(r.grossKg,'1.123456789');
 assert.equal(r.analyticalRequiredKg,exactRequiredKg(r.grossKg,r.normPercent));
});
test('Manual 29.12 item 3.1 rounded pre-release only after same-item aggregation',()=>{
 const base={type:'nonEaeu',date:'2026-12-31',name:'Брюки мужские или для мальчиков трикотажные или вязаные',code:'6103490001',reference:'ДТ-1',quantity:'0.3'};
 const context=prepareWorkingFee({organizationId,year,asOf,profile,operations:[{...base,id:'a',sourceLine:'1'},{...base,id:'b',sourceLine:'2'}]});
 assert.equal(context.massReleaseChoices.length,1);
 const release=Object.values(context.massReleaseReports)[0];
 assert.equal(release.input.rows.length,1);
 assert.equal(release.input.rows[0].grossKg,'1');
 assert.deepEqual(release.sourceIds,['a','b']);
});
test('Manual 29.12 item 3.1 precise source binding invalidates changed mass and import date',async()=>{
 const {workingJournalBinding}=await import('../server/pp1990-working-documents.mjs');
 const operation={...op('source','0.300000001'),type:'eaeu',reportYear:2026,importDate:'2026-02-28'};
 const before=workingJournalBinding(operation);
 assert.notEqual(before,workingJournalBinding({...operation,quantity:'0.3'}));
 assert.notEqual(before,workingJournalBinding({...operation,importDate:'2026-02-27'}));
 assert.equal(before,workingJournalBinding({...operation}));
});
