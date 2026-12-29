export function reportDeadline(id,year){
 if(/^PP868_APP[45]$/.test(id))return 'До 01.04.'+(year+1);
 if(['PP741_APP1','PP742_APP1','PP1990_APP1','PP1990_APP3','PP750_APP2','PP750_APP3'].includes(id))return 'До 15.04.'+(year+1);
 if(['PP741_APP2','PP1990_APP2','PP750_INTENT_NOTICE','SURETY_299'].includes(id))return 'До выпуска товаров';
 if(id==='PP1991_ROP_PRODUCTION'||id==='PP1991_ROP_APP1')return 'Не позднее 15.03.'+(year+1);
 if(id.startsWith('PP1991_'))return 'По процедуре подтверждения';
 if(id.startsWith('PP1486_'))return 'С применимой отчётностью';
 if(['PP1990_APP4','PP1990_APP6','PP1990_APP8'].includes(id))return 'По основанию обращения';
 return 'По установленному порядку';
}
