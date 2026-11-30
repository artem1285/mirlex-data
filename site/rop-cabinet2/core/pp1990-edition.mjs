// Select the PP1990 edition by planned submission date, not reporting year.
// PP650 of 30.05.2026 point 5 takes effect 01.01.2027.
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const source='https://rpn.gov.ru/upload/iblock/4f9/qzmyfhszu7ddk3w90p8uk4xloh6uiy8d/Postanovlenie-Pravitelstva-RF-ot-30.12.2024-N-1990-_red.-ot.pdf';
const amendmentSource='https://www.alta.ru/tamdoc/26ps0650/';
export function feeReportEdition(submissionDate){
 if(!validDate(submissionDate)||submissionDate<'2026-01-01'||submissionDate>='2031-01-01')return null;
 const amended=submissionDate>='2027-01-01';
 return {edition:amended?'2026-05-30':'2025-12-30',effectiveFrom:amended?'2027-01-01':'2026-01-01',submissionDate,source,amendmentSource:amended?amendmentSource:null,
  annualImportTransitionEnd:amended?'2027-12-31':'2025-12-31',
  app3AutomaticColumnsFrom:amended?'2028-01-01':'2026-01-01',
  legalReleaseAllowed:false};
}
export function annualImportReportEdition({year,submissionDate}){
 const edition=feeReportEdition(submissionDate);
 if(!edition||!Number.isInteger(year)||year<2024||year>2027||year>Number(edition.annualImportTransitionEnd.slice(0,4))||submissionDate<year+'-12-31')return null;
 return edition;
}
