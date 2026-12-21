import test from 'node:test';
import assert from 'node:assert/strict';
import {previewAct762Intake,extractAct762Rows} from './act762-intake.mjs';
import {checkAct762Accounting} from './act762-accounting.mjs';

const header='registrySiteId siteAddress siteCadastralNumber siteOktmo id inputKind inputName inputCode hazardClass ropGroup acceptedKg productName productOkpd2 standardDocument productKg secondaryName secondaryOkpd2 secondaryUsedKg'.split(' ').join('\t');
const values=['s','Адрес','1:2:3:4','12345678','r','waste','Материал','43412004514','4','1','100,125001','Продукт','20.16.51.110','ТУ','90','','',''].join('\t');
const tableText='\uFEFF'+header+'\r\n'+values+'\r\n';
const act={actNumber:'1',place:'Тест',actDate:'2026-11-01',periodStart:'2026-10-01',periodEnd:'2026-10-31',
 executorIdentity:'Тест',executorInn:'1234567890',executorOgrn:'1234567890123',executorOkved:'38.32',executorOkato:'12345678',
 executorRegisteredAddress:'Тест',executorRepresentative:'Тест',executorAuthority:'Устав',executorContact:'Телефон',
 licenseDetailsOrNotRequired:'Лицензия',ownInfrastructure:true,registryNumber:'reg'};
const scope={organizationId:'org',year:2026};

test('TSV extraction groups sites, preserves exact mass, and requires renewed confirmation for corrections',()=>{
 const original={...scope,documentId:'file',version:'1',sha256:'a'.repeat(64),storageVerified:true};
 const base=previewAct762Intake({...scope,act,tableText,original});
 assert.equal(base.status,'STAGING_ACT_PREVIEW',base.reason);
 assert.equal(base.act.sites[0].rows[0].acceptedKg,'100,125001');
 const corrected=structuredClone(base.act);
 corrected.sites[0].rows[0].acceptedKg='100.125002';
 assert.notEqual(previewAct762Intake({...scope,act:corrected,original}).confirmationDigest,base.confirmationDigest);
 assert.equal(previewAct762Intake({...scope,act,tableText:'wrong'}).issues[0].path,'tableText');
 assert.throws(()=>extractAct762Rows(header+'\n'+values+'\n'+values.replace('Адрес','Чужая площадка')),/ACT_IMPORT_SITE_CONFLICT/);
 assert.equal(previewAct762Intake({...scope,act:{...act,actDate:'2026-02-31'},tableText}).issues[0].path,'actDate');
});

test('ACT762 accounting matches exact masses and scope without turning accepted mass into credit',()=>{
 const result=previewAct762Intake({...scope,act,tableText});
 const item={...scope,verified:true,rowId:'r',registrySiteId:'s',group:1,inputKind:'waste',inputCode:'43412004514',
  productCode:'20.16.51.110',documentId:'source',operationId:'op',reservationSourceId:'reservation',
  converterVerified:true,converterEdition:'2026',acceptedKg:'100.125001',productKg:'90',sourceAvailableKg:'100.125001'};
 const compare=(patch={})=>checkAct762Accounting({act:result.act,sourceIds:['source'],accounting:{rows:[{...item,...patch}]}});
 assert.equal(compare()[0].documentId,'source');
 assert.equal(result.creditedMass,null);
 assert.throws(()=>compare({acceptedKg:'100.125002'}),/ACT_ACCOUNTING_MASS_CONFLICT/);
 assert.throws(()=>compare({sourceAvailableKg:'100.125'}),/ACT_SOURCE_AVAILABLE_MASS/);
 assert.throws(()=>compare({converterVerified:false}),/ACT_CONVERTER_MAPPING/);
 assert.throws(()=>compare({documentId:'foreign'}),/ACT_ACCOUNTING_ROW_SCOPE/);
 const reused=structuredClone(result.act);
 reused.sites[0].rows.push({...reused.sites[0].rows[0],id:'r2'});
 const both={act:reused,sourceIds:['source'],accounting:{rows:[item,{...item,rowId:'r2',operationId:'op-2'}]}};
 assert.throws(()=>checkAct762Accounting(both),/ACT_SOURCE_AVAILABLE_MASS/);
 both.accounting.rows[1].operationId='op';
 assert.throws(()=>checkAct762Accounting(both),/ACT_ACCOUNTING_ROW_SCOPE/);
 const external={...result.act,ownInfrastructure:false,contractNumber:'Д-1',contractDate:'2026-09-01',customerInn:'123'};
 assert.throws(()=>checkAct762Accounting({act:external,sourceIds:['source'],accounting:{rows:[item]}}),/ACT_CONTRACT_EVIDENCE/);
 const contract={...scope,verified:true,documentId:'source',number:'Д-1',date:'2026-09-01',
  executorInn:act.executorInn,customerInn:'123',periodCovered:true};
 assert.equal(checkAct762Accounting({act:external,sourceIds:['source'],accounting:{rows:[item],contract}}).length,1);
});


test('ACT762 accounting rejects duplicate source row IDs even when coverage would otherwise match',()=>{
 const result=previewAct762Intake({...scope,act,tableText});
 const duplicated=structuredClone(result.act);
 duplicated.sites[0].rows.push({...duplicated.sites[0].rows[0]});
 const item={...scope,verified:true,rowId:'r',registrySiteId:'s',group:1,inputKind:'waste',inputCode:'43412004514',
  productCode:'20.16.51.110',documentId:'source',operationId:'op',reservationSourceId:'reservation',
  converterVerified:true,converterEdition:'2026',acceptedKg:'100.125001',productKg:'90',sourceAvailableKg:'100.125001'};
 assert.throws(()=>checkAct762Accounting({act:duplicated,sourceIds:['source'],accounting:{rows:[item]}}),
  /ACT_ACCOUNTING_DUPLICATE_ROW_ID/);
});
