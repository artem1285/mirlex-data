export async function checkSupply(area,type,date,reference){
 const label={production:'Производство товаров',packaging:'Производство упаковки',eaeu:'Импорт из ЕАЭС',nonEaeu:'Импорт не из ЕАЭС'}[type];
 if(!label)throw Error('Unknown supply type: '+type);
 const document='Первичный документ: '+reference;
 const card=area.locator('.mx-supply-entry').filter({has:area.page().getByText(document,{exact:true})});
 const summary=card.locator(':scope > details > summary');
 await summary.getByText(date.split('-').reverse().join('.')+' · '+label,{exact:true}).waitFor();
 if(!await card.locator(':scope > details').evaluate(el=>el.open))await summary.click();
 await card.getByText(document,{exact:true}).waitFor();
}
