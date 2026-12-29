// PP 868, appendices 4 and 5, edition of PP 751 (01.06.2024).
// Official enumerations are stored once; use for input and normative drafts.
export const packPurposes=['Упаковка металлическая для пищевой и парфюмерно-косметической продукции, продукции промышленного и бытового назначения','Упаковка полимерная для пищевой, сельскохозяйственной и парфюмерно-косметической продукции, продукции промышленного и бытового назначения, включая продукцию лёгкой промышленности и игрушки','Упаковка бумажная и картонная для пищевой, сельскохозяйственной и парфюмерно-косметической продукции, продукции промышленного и бытового назначения, включая продукцию лёгкой промышленности и игрушки','Упаковка стеклянная для пищевой и парфюмерно-косметической продукции, товаров бытовой химии, лакокрасочных материалов','Упаковка из комбинированных материалов для пищевой и парфюмерно-косметической продукции, продукции промышленного и бытового назначения','Упаковка деревянная для пищевой и сельскохозяйственной продукции','Упаковка из текстильных материалов для пищевой и непищевой продукции','Упаковка керамическая для пищевой и парфюмерно-косметической продукции'];
export const packTypes=['Фольга алюминиевая','Банки','Фляги','Бочонки (кеги)','Канистры','Тубы','Баллоны','Барабаны','Оболочки','Плёнки','Ящики','Бочки','Канистры','Бутылки','Флаконы','Пакеты','Мешки','Контейнеры','Лотки','Коробки','Стаканчики','Пеналы','Пачки','Упаковка из пергамента','Упаковка из пергамина','Упаковка из бумаги жиронепроницаемой','Упаковка из бумаги обёрточной','Упаковка из подпергамента','Упаковка из бумаги для упаковки на автоматах','Ампулы','Коррексы','Упаковочно-этикеточные материалы','Кадки'];
export const packCharacteristics=['Прозрачный полиэтилентерефталат (ПЭТ)','Голубой, зелёный, коричневый ПЭТ','Остальные цвета ПЭТ','Прозрачное тарное стекло','Зелёное, коричневое тарное стекло','Гофрированный картон','Негофрированный картон'];
export const closurePurposes=['Металлические укупорочные средства для упаковки пищевой и парфюмерно-косметической продукции','Корковые укупорочные средства для упаковки пищевой и парфюмерно-косметической продукции','Полимерные укупорочные средства для упаковки пищевой и парфюмерно-косметической продукции, товаров бытовой химии и лакокрасочных материалов','Комбинированные укупорочные средства для упаковки пищевой и парфюмерно-косметической продукции','Укупорочные средства из картона для упаковки пищевой продукции'];
export const closureNames=['Пробки','Крышки','Колпачки (включая корончатые, завинчивающиеся и с устройством для разливки)','Кронен-пробки','Крышки-высечки','Мюзле','Скобы','Прокладки уплотнительные','Заглушки','Дозаторы-ограничители','Рассекатели','Клапаны','Пробки-крышки','Высечки'];
export const enumeration=(list,first=1)=>list.map((label,i)=>[String(first+i),label]);
export const characteristicChoices=group=>enumeration(packCharacteristics).filter(([id])=>[33,34].includes(group)?+id<=3:[50,51].includes(group)?[4,5].includes(+id):group===46?[6,7].includes(+id):false);
const common={standard:'text',trademark:'text'};
const product={...common,alternateCode:'code',alternateName:'text',tnName:'text',hasPackaging:'yesno'};
const packaging={...common,packPurpose:packPurposes,packType:packTypes,tnved:'tnved',tnName:'text',packOkpd:'okpd',packOkpdName:'text',packCharacteristics:'characteristic',bodyMassGrams:'mass',extraPresence:'yesno',extraElements:'text',extraMaterial:'text',extraMassGrams:'mass',closurePresence:'yesno',closureType:'closure',closureName:closureNames,closureMassGrams:'mass'};
export function normalize868Details(input,{kind,type,group}={}){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const fields=kind==='standalone'?{...packaging,actualMarking:'text'}:kind==='packaging'?packaging:product;
 if(Object.keys(input).some(k=>!Object.hasOwn(fields,k)))return null;
 const out={};
 for(const [key,rule] of Object.entries(fields)){
  let value=input[key];
  if(value==null||value==='')continue;
  if(typeof value!=='string'||value.trim().length>250||/[\p{Cc}\p{Cs}]/u.test(value))return null;
  value=value.trim();if(!value)continue;
  const code=type==='production'||type==='packaging'?'tnved':'okpd';
  const okpd=/^\d{2}\.\d{2}(?:\.\d{2}(?:\.\d{3})?)?$/;
  const tnved=/^\d{4}(?:\d{2}(?:\d{2}(?:\d{2})?)?)?$/;
  if(Array.isArray(rule)&&!enumeration(rule).some(([id])=>id===value)||rule==='yesno'&&!['yes','no'].includes(value)||
   rule==='closure'&&!enumeration(closurePurposes,9).some(([id])=>id===value)||
   rule==='characteristic'&&!characteristicChoices(group).some(([id])=>id===value)||
   (rule==='tnved'||rule==='code'&&code==='tnved')&&!tnved.test(value)||
   (rule==='okpd'||rule==='code'&&code==='okpd')&&!okpd.test(value)||
   rule==='mass'&&!/^\d{1,12}(?:[.,]\d{1,9})?$/.test(value))return null;
  out[key]=rule==='mass'?value.replace(',','.'):value;
 }
 if(kind==='product'&&['production','packaging'].includes(type))delete out.tnName;
 if(['packaging','standalone'].includes(kind)){
  if(out.extraPresence!=='yes')for(const k of ['extraElements','extraMaterial','extraMassGrams'])delete out[k];
  if(out.closurePresence!=='yes')for(const k of ['closureType','closureName','closureMassGrams'])delete out[k];
 }
 return out;
}
