// PP 868, appendices 4 and 5, edition of PP 751 (01.06.2024).
// Official enumerations are stored once; use for input and normative drafts.
export const packPurposes=['Металлическая (пищевая, косметическая, промышленная и бытовая)','Полимерная (пищевая, сельскохозяйственная, косметическая, промышленная и бытовая)','Бумажная и картонная (пищевая, сельскохозяйственная, косметическая, промышленная и бытовая)','Стеклянная (пищевая, косметическая, бытовая химия, ЛКМ)','Комбинированная (пищевая, косметическая, промышленная и бытовая)','Деревянная (пищевая и сельскохозяйственная)','Текстильная (пищевая и непищевая)','Керамическая (пищевая и косметическая)'];
export const packTypes=['Фольга алюминиевая','Банки','Фляги','Бочонки (кеги)','Канистры','Тубы','Баллоны','Барабаны','Оболочки','Плёнки','Ящики','Бочки','Канистры','Бутылки','Флаконы','Пакеты','Мешки','Контейнеры','Лотки','Коробки','Стаканчики','Пеналы','Пачки','Упаковка из пергамента','Упаковка из пергамина','Упаковка из бумаги жиронепроницаемой','Упаковка из бумаги обёрточной','Упаковка из подпергамента','Упаковка из бумаги для упаковки на автоматах','Ампулы','Коррексы','Упаковочно-этикеточные материалы','Кадки'];
export const packCharacteristics=['Прозрачный ПЭТ','Голубой, зелёный, коричневый ПЭТ','Остальные цвета ПЭТ','Прозрачное тарное стекло','Зелёное, коричневое тарное стекло','Гофрированный картон','Негофрированный картон'];
export const closurePurposes=['Металлические (пищевая и косметическая)','Корковые (пищевая и косметическая)','Полимерные (пищевая, косметическая, бытовая химия, ЛКМ)','Комбинированные (пищевая и косметическая)','Картонные (пищевая)'];
export const closureNames=['Пробки','Крышки','Колпачки (включая корончатые, завинчивающиеся и с устройством для разливки)','Кронен-пробки','Крышки-высечки','Мюзле','Скобы','Прокладки уплотнительные','Заглушки','Дозаторы-ограничители','Рассекатели','Клапаны','Пробки-крышки','Высечки'];
export const enumeration=(list,first=1)=>list.map((label,i)=>[String(first+i),label]);
export const characteristicChoices=group=>enumeration(packCharacteristics).filter(([id])=>[33,34].includes(group)?+id<=3:[50,51].includes(group)?[4,5].includes(+id):group===46?[6,7].includes(+id):false);
const common={standard:'text',trademark:'text'};
const product={...common,alternateCode:'code',alternateName:'text',tnName:'text',hasPackaging:'yesno'};
const packaging={...common,packPurpose:packPurposes,packType:packTypes,tnved:'tnved',tnName:'text',packOkpd:'okpd',packOkpdName:'text',packCharacteristics:'characteristic',bodyMassGrams:'mass',extraPresence:'yesno',extraElements:'text',extraMaterial:'text',extraMassGrams:'mass',closurePresence:'yesno',closureType:'closure',closureName:closureNames,closureMassGrams:'mass'};
export function normalize868Details(input,{kind,type,group}={}){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const fields=kind==='packaging'?packaging:product;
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
 if(kind==='packaging'){
  if(out.extraPresence!=='yes')for(const k of ['extraElements','extraMaterial','extraMassGrams'])delete out[k];
  if(out.closurePresence!=='yes')for(const k of ['closureType','closureName','closureMassGrams'])delete out[k];
 }
 return out;
}
