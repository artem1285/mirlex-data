// Isolated approved previous-year ROP card. No network, persistence or legal inference.
export const PREVIOUS_YEAR_OPTIONS = Object.freeze([
  ['recycled','Выполняли утилизацию'],
  ['fee_only','Только платили экологический сбор'],
  ['mixed','Частично утилизировали, остальное оплатили экосбором'],
  ['not_subject','Не производили и не ввозили товары, подпадающие под РОП'],
  ['neither','Не утилизировали, экосбор не платили'],
  ['unknown','Не знаю / нет сведений']
].map(([value,label])=>Object.freeze({value,label})));
const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const allowed = new Set(PREVIOUS_YEAR_OPTIONS.map(x=>x.value));
export function validatePreviousYearAnswers(answers) {
  if (!Array.isArray(answers)) throw new TypeError('Expected array of row answers');
  const seen = new Set();
  return answers.map(a=>{
    if (!a || typeof a.rowId!=='string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(a.rowId) || !allowed.has(a.answer) || seen.has(a.rowId))
      throw new TypeError('Invalid or duplicate previous-year row answer');
    seen.add(a.rowId);
    return Object.freeze({rowId:a.rowId,answer:a.answer});
  });
}
export function renderPreviousYearCard({rowId,answer=null}={}) {
  if (typeof rowId!=='string'|| !/^[a-zA-Z0-9_-]{1,100}$/.test(rowId)) throw new TypeError('Invalid rowId');
  if (answer!==null && !allowed.has(answer)) throw new TypeError('Invalid answer');
  const name='rop-previous-'+rowId;
  return '<fieldset class="mirlex-previous-year" data-row-id="'+escapeHtml(rowId)+'"><legend>Как выполняли РОП в прошлом году?</legend>'+
    PREVIOUS_YEAR_OPTIONS.map(o=>'<label><input type="radio" name="'+name+'" value="'+o.value+'"'+(answer===o.value?' checked':'')+'>'+escapeHtml(o.label)+'</label>').join('')+
    '<p>Ответ носит справочный характер. Для расчёта необходимы подтверждённые сведения по каждой позиции отчётности.</p></fieldset>';
}
export function bindPreviousYearCard(container,onChange) {
  if (!container || typeof container.addEventListener!=='function'||typeof onChange!=='function') throw new TypeError('Invalid binding');
  const listener=event=>{
    const target=event?.target;
    if (target?.type!=='radio'||!allowed.has(target.value)||typeof target.closest!=='function') return;
    const fieldset=target.closest('fieldset[data-row-id]');
    if (!fieldset || !container.contains(fieldset)) return;
    const rowId=fieldset.getAttribute('data-row-id');
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(rowId)) return;
    onChange(Object.freeze({rowId,answer:target.value}));
  };
  container.addEventListener('change',listener);
  return ()=>container.removeEventListener('change',listener);
}
