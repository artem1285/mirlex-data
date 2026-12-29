import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const repo=fileURLToPath(new URL('../../../',import.meta.url));
const root=mkdtempSync(join(tmpdir(),'mirlex-reporting-mutation-'));
const cabinet='site/rop-cabinet2';
const tests=[
 'core/reporting-coverage.test.mjs','core/pp742-rules.test.mjs',
 'core/pp1990-working-journal.test.mjs','server/pp1990-working-evidence.test.mjs'
].map(file=>join(cabinet,file));
const mutations=[
 ['Норматив упаковки принят за 100% в 2026','core/pp1990-working-journal.mjs','2026:75,2027:100','2026:100,2027:100'],
 ['Отбрасывание дробной массы вместо округления','core/carryover742.mjs','(2n*fee+d)/(2n*d)','fee/d'],
 ['Отсутствует контроль денежной точности до выпуска','core/pp1990-report.mjs','if(fee[0]%fee[1]!==0n)','if(false)'],
 ['Год производства не сверяется с годом отчёта','core/pp742-rules.mjs',
  'if(Number(eventDate.slice(0,4))!==reportingYear)return bad("REPORTING_YEAR_CONFLICT");',''],
 ['Игнорируется исчезновение строки из подтверждённого среза','server/pp1990-working-evidence.mjs',
  ',...Object.keys(bindings)','']
];
const run=()=>spawnSync(process.execPath,['--test',...tests],{cwd:root,encoding:'utf8',timeout:45000});
try{
 mkdirSync(join(root,cabinet,'staging'),{recursive:true});
 for(const path of ['core','data','server','staging/stress-fixtures.mjs'])
  cpSync(join(repo,cabinet,path),join(root,cabinet,path),{recursive:true});
 cpSync(join(repo,'rop-2414.json'),join(root,'rop-2414.json'));
 const baseline=run();
 assert.equal(baseline.status,0,baseline.stdout+baseline.stderr);
 for(const [name,file,before,after] of mutations){
  const path=join(root,cabinet,file),source=readFileSync(path,'utf8');
  assert.equal(source.split(before).length,2,'Mutation anchor moved: '+name);
  writeFileSync(path,source.replace(before,after));
  const result=run();
  writeFileSync(path,source);
  assert.equal(result.status,1,name+' did not cause an assertion failure');
  assert.match(result.stdout,/AssertionError/,name);
  console.log('KILLED '+name);
 }
 console.log(mutations.length+'/'+mutations.length+' targeted reporting mutants killed');
}finally{rmSync(root,{recursive:true,force:true});}
