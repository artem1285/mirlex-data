const inn10=[2,4,10,3,5,9,4,6,8];
const inn11=[7,2,4,10,3,5,9,4,6,8];
const inn12=[3,7,2,4,10,3,5,9,4,6,8];
const digit=(value,weights)=>String(weights.reduce((sum,w,i)=>sum+w*Number(value[i]),0)%11%10);
export const kppPattern=/^\d{4}[0-9A-Z]{2}\d{3}$/;
export function isOrganizationInn(value){
 if(!/^(?:\d{10}|\d{12})$/.test(value)||/^0+$/.test(value))return false;
 return value.length===10?value[9]===digit(value,inn10):
  value[10]===digit(value,inn11)&&value[11]===digit(value,inn12);
}
export function isOrganizationOgrn(value,ip){
 if(!(ip?/^3\d{14}$/:/^[15]\d{12}$/).test(value))return false;
 const prefix=BigInt(value.slice(0,-1));
 return String(prefix%BigInt(ip?13:11)%10n)===value.at(-1);
}

export const organizationFields={
 name:{label:'Наименование организации или ИП',max:150,required:true},
 shortName:{label:'Сокращённое наименование',max:150},
 inn:{label:'ИНН',max:12,required:true,chars:/[^0-9]/g},
 kpp:{label:'КПП',max:9,chars:/[^0-9A-Z]/g,uppercase:true},
 ogrn:{label:'ОГРН / ОГРНИП',max:15,required:true,chars:/[^0-9]/g},
 address:{label:'Юридический адрес',max:250,required:true},
 preparerName:{label:'Ответственный за отчётность',max:150,required:true,chars:/[^\p{L}\p{M} .’'\-]/gu},
 legalForm:{label:'Организационно-правовая форма',max:60},
 registrationDocument:{label:'Регистрационный документ',max:150},
 okved:{label:'ОКВЭД',max:8,chars:/[^0-9.]/g},
 okpo:{label:'ОКПО',max:10,chars:/[^0-9]/g},
 okato:{label:'ОКАТО',max:11,chars:/[^0-9]/g},
 oktmo:{label:'ОКТМО',max:11,chars:/[^0-9]/g},
 email:{label:'Электронная почта',max:150},
 phone:{label:'Телефон',max:30,chars:/[^+0-9 ()-]/g},
 preparerPosition:{label:'Должность составителя',max:150},
 signerName:{label:'Подписант отчётности',max:150,chars:/[^\p{L}\p{M} .’'\-]/gu},
 signerAuthority:{label:'Основание полномочий подписанта',max:250}
};
const patterns={
 email:[/^[^\s@,;]+@[^\s@,;.]+(?:\.[^\s@,;.]+)+$/u,'Введите адрес электронной почты, например office@example.org.'],
 okved:[/^\d{2}\.\d{2}(?:\.\d{1,2})?$/,'Введите код ОКВЭД из 4–6 цифр, например 46.90.'],
 okato:[/^(?:\d{8}|\d{11})$/,'Введите 8 или 11 цифр ОКАТО.'],
 oktmo:[/^(?:\d{8}|\d{11})$/,'Введите 8 или 11 цифр ОКТМО.'],
 phone:[/^\+?[0-9 ()-]+$/,'Введите телефон с 7–15 цифрами. Плюс допустим только в начале.']
};
export function organizationErrors(profile,{draft=false}={}){
 const errors={};
 const ip=typeof profile.inn==='string'&&profile.inn.trim().length===12;
 for(const [key,field] of Object.entries(organizationFields)){
  const raw=profile[key]??'';
  if(typeof raw!=='string'){errors[key]='Введите значение текстом.';continue;}
  if(raw.includes('\uFFFD')){
   errors[key]='В поле есть повреждённый символ (�). Сверьте значение с оригиналом и исправьте его.';
   continue;
  }
  const value=raw.trim();
  if(!value){
   if(!draft&&(field.required||key==='kpp'&&!ip))errors[key]='Заполните поле «'+field.label+'».';
   continue;
  }
  if(raw.length>field.max){errors[key]='Допустимо не более '+field.max+' символов.';continue;}
  if(/[\p{C}\u2028\u2029]/u.test(raw)){errors[key]='Удалите управляющие символы или переносы строк.';continue;}
  const format=patterns[key];
  if(format&&!format[0].test(value)){errors[key]=format[1];continue;}
  if(key==='inn'&&!isOrganizationInn(value))
   errors[key]=/^(?:\d{10}|\d{12})$/.test(value)?'Проверьте контрольные цифры ИНН.':'Введите 10 цифр для организации или 12 цифр для ИП.';
  if(key==='kpp'&&(ip||!kppPattern.test(value)))
   errors[key]=ip?'Для ИП оставьте КПП пустым.':'КПП содержит 9 знаков. На 5-й и 6-й позиции допустимы цифры или латинские буквы A–Z.';
  if(key==='ogrn'&&!isOrganizationOgrn(value,ip))
   errors[key]=ip?'Проверьте ОГРНИП. Нужны 15 цифр, первая 3 и верная контрольная цифра.':
    'Проверьте ОГРН. Нужны 13 цифр, первая 1 или 5 и верная контрольная цифра.';
  if(key==='okpo'&&!(ip?/^\d{10}$/:/^\d{8}$/).test(value))errors[key]=ip?'Введите 10 цифр ОКПО ИП.':'Введите 8 цифр ОКПО организации.';
  if(key==='phone'&&!/^\d{7,15}$/.test(value.replace(/[^0-9]/g,'')))errors[key]=patterns.phone[1];
  if(['preparerName','signerName'].includes(key)&&(!/\p{L}/u.test(value)||value.replace(field.chars,'')!==value))
   errors[key]='Введите имя буквами. Допустимы пробел, дефис, точка и апостроф.';
 }
 return errors;
}
