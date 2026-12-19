import test from 'node:test';
import assert from 'node:assert/strict';
import {build1991DeclaredTechnical} from './pp1991-report.mjs';

const organization={
 id:'org-1991',type:'legal',name:'Тестовый производитель',address:'Тестовый адрес',
 registrationDocument:'ОГРН',okved:'22.22',okato:'12345678',oktmo:'12345678',
 phone:'000000000',preparerName:'Тест',preparerPosition:'Эколог',roles:['producer'],
 inn:'1234567890',kpp:'123456789',ogrn:'1234567890123',legalForm:'ООО'
};
const site={
 id:'site-1',organizationId:'org-1991',address:'Тестовая площадка',oktmo:'12345678',
 equipment:[{id:'eq-1',name:'Линия',operation:'Переработка',capacity:'1',capacityUnit:'т/ч',commissioningDate:'2026-09-01'}],
 materials:[{name:'Вторсырьё',okpd2:'22.22.22'}],products:[{name:'Продукция',okpd2:'22.22.22'}],
 licenseRequired:false
};
const attachment=(kind)=>({
 organizationId:'org-1991',documentId:'document-1',version:1,
 name:'Документ',sha256:'a'.repeat(64),kind
});
const draft=(attachments)=>build1991DeclaredTechnical({
 procedure:'ROP',organizationId:'org-1991',year:2026,organization,
 applicationDate:'2026-10-01',sites:[site],assessmentMode:'onsite',attachments
});
test('PP1991: one document version cannot be reused under multiple attachment kinds',()=>{
 const result=draft([attachment('equipmentTechnicalDocuments'),attachment('processDocumentation')]);
 assert.equal(result.status,'BLOCKED');
 assert.equal(result.reason,'DUPLICATE_TECHNICAL_ATTACHMENT');
 assert.equal(result.officialReportAllowed,false);
});
test('PP1991: separate document versions retain distinct identities',()=>{
 const a=attachment('equipmentTechnicalDocuments');
 const b={...attachment('processDocumentation'),version:2};
 const result=draft([a,b]);
 assert.equal(result.status,'STAGING_DECLARED_TECHNICAL_DRAFT');
 assert.equal(result.canFileWithAuthority,false);
 assert.equal(result.fields.missingAttachments.includes('staffList'),true);
});
