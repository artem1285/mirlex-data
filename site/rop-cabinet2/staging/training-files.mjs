import {ACT762_TSV_HEADER} from '../core/act762-intake.mjs';

function examplePdf(lines){
 const content='BT /F1 14 Tf 50 780 Td '+lines.map(line=>'('+line+') Tj').join(' 0 -24 Td ')+' ET';
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  '<< /Length '+Buffer.byteLength(content)+' >>\nstream\n'+content+'\nendstream'
 ];
 let pdf='%PDF-1.4\n';
 const offsets=objects.map((object,index)=>{
  const offset=Buffer.byteLength(pdf);
  pdf+=(index+1)+' 0 obj\n'+object+'\nendobj\n';
  return offset;
 });
 const xref=Buffer.byteLength(pdf);
 pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+
  'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 return Buffer.from(pdf);
}
const actRow=['site','Испытательная площадка','77:01:0000000:1','12345678','row-1','waste','Синтетический отход',
 '43412004514','4','1','100','Испытательная продукция','20.16.51.110','ТУ-УЧ-01','90','','',''].join('\t');

export const trainingFiles=new Map([
 ['production.pdf',{mime:'application/pdf',content:examplePdf(['SYNTHETIC MIRLEX ACCEPTANCE','Production reference P-26-01','2026-03-01  OKPD 13.92.11.110  1000 kg'])}],
 ['contract.pdf',{mime:'application/pdf',content:examplePdf(['SYNTHETIC MIRLEX ACCEPTANCE','Contract D-26-01  INN 1234567890','2026-01-10 to 2026-12-29'])}],
 ['act.tsv',{mime:'text/tab-separated-values; charset=utf-8',content:Buffer.from(ACT762_TSV_HEADER+'\n'+actRow+'\n')}]
]);

export const trainingRegistry={
 kind:'synthetic',asOf:'2026-03-01',records:[{
  source:'official_extract',serverEvidenceVerified:true,evidenceId:'synthetic-training-762',
  retrievedDate:'2026-03-01',registryNumber:'test-762',inn:'1234567890',includedDate:'2026-01-01',
  status:'active',historicalCoverageVerified:true,coverageFrom:'2026-01-01',coverageThrough:'2026-03-01',
  sites:[{id:'site',identityVerified:true,operations:[{inputKind:'waste',inputCode:'43412004514',
   productCode:'20.16.51.110',scopeVerified:true,licenseCoverageVerified:true}]}]
 }]
};
