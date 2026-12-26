// Editor de una lista inteligente: nombre, reglas (todas o alguna), orden y tope, con recuento en vivo.
import { h, fill } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { dialog } from '../../ui/modal.js';
import { toastError } from '../../ui/toast.js';
import { camelot } from '../music-analysis/core.js';
import { insightsApi } from '../music-analysis/api.js';
import { FIELDS, SORTS, TONES, opsFor, defaultRule } from './rules-meta.js';

const select = (label, options, value, onchange) => h('select', { class: 'input se-select', 'aria-label': label, onchange: (e) => onchange(e.target.value) },
  options.map(([v, text]) => h('option', { value: v, selected: String(v) === String(value) }, text)));
const numberInput = (label, value, onchange, attrs = {}) => {
  const input = h('input', { class: 'input se-num', type: 'number', inputmode: 'decimal', value, 'aria-label': label, ...attrs });
  input.addEventListener('input', () => onchange(input.value === '' ? '' : Number(input.value)));
  return input;
};

/** Abre el editor. `list`: la lista a editar (o una plantilla). Devuelve la lista guardada o null. */
export function editSmartList(list = {}) {
  const spec = {
    name: list.name ?? '', match: list.match ?? 'all', sort: list.sort ?? 'random', limit: list.limit ?? 200,
    rules: (list.rules?.length ? list.rules : [defaultRule()]).map((r) => ({ ...r })),
  };
  const rulesBox = h('div', { class: 'se-rules' });
  const count = h('p', { class: 'se-count muted' }, '…');
  let timer = 0;

  const preview = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        const r = await insightsApi.smartPreview({ ...spec, rules: ready() });
        count.textContent = `${r.total.toLocaleString('es-ES')} ${r.total === 1 ? 'canción cumple' : 'canciones cumplen'} las reglas${r.total > spec.limit ? ` (la lista tendrá ${spec.limit})` : ''}.`;
      } catch (err) { count.textContent = err.message; }
    }, 300);
  };
  // Reglas completas (las de texto vacío no cuentan todavía)
  const ready = () => spec.rules.filter((r) => FIELDS[r.field].kind !== 'text' || String(r.value ?? '').trim());

  function ruleRow(rule, i) {
    const change = (patch) => { Object.assign(spec.rules[i], patch); paint(); preview(); };
    const kind = FIELDS[rule.field].kind;
    let value = null;
    if (rule.op === 'never') value = null;
    else if (kind === 'text') {
      value = h('input', { class: 'input', type: 'text', value: rule.value ?? '', maxlength: 120, 'aria-label': 'Texto', placeholder: 'Texto' });
      value.addEventListener('input', () => { spec.rules[i].value = value.value; preview(); });
    } else if (kind === 'tone') value = select('Tonalidad', TONES.map((t) => [t, `${t} · ${camelot(t)}`]), rule.value, (v) => change({ value: v }));
    else if (rule.op === 'between') value = h('span', { class: 'se-pair' }, numberInput('Desde', rule.value, (v) => { spec.rules[i].value = v; preview(); }), 'y', numberInput('Hasta', rule.to, (v) => { spec.rules[i].to = v; preview(); }));
    else value = h('span', { class: 'se-pair' }, numberInput('Valor', rule.value, (v) => { spec.rules[i].value = v; preview(); }, kind === 'days' ? { min: 1 } : {}), kind === 'days' ? 'días' : null);
    return h('div', { class: 'se-rule' },
      select('Campo', Object.entries(FIELDS).map(([k, f]) => [k, f.label]), rule.field, (field) => { spec.rules[i] = defaultRule(field); paint(); preview(); }),
      select('Condición', opsFor(rule.field), rule.op, (op) => change({ op, ...(op === 'between' && rule.to === undefined ? { to: Number(rule.value) + 5 } : {}) })),
      value,
      h('button', { class: 'btn btn-icon btn-ghost', type: 'button', 'aria-label': 'Quitar regla', onclick: () => { spec.rules.splice(i, 1); paint(); preview(); } }, icon('close')));
  }

  function paint() {
    fill(rulesBox, spec.rules.map(ruleRow),
      spec.rules.length < 12 ? h('button', { class: 'btn', type: 'button', onclick: () => { spec.rules.push(defaultRule()); paint(); } }, icon('plus'), 'Añadir regla') : null);
  }

  const name = h('input', { class: 'input', type: 'text', value: spec.name, maxlength: 80, 'aria-label': 'Nombre', placeholder: 'Nombre de la lista' });
  name.addEventListener('input', () => { spec.name = name.value; });
  const content = h('div', { class: 'smart-editor' },
    name,
    h('div', { class: 'se-line' }, 'Canciones que cumplan', select('Cuántas reglas', [['all', 'todas'], ['any', 'alguna']], spec.match, (v) => { spec.match = v; preview(); }), 'de estas reglas:'),
    rulesBox,
    h('div', { class: 'se-line' }, 'Orden', select('Orden', SORTS, spec.sort, (v) => { spec.sort = v; }), 'Máximo', numberInput('Máximo de canciones', spec.limit, (v) => { spec.limit = Math.min(1000, Math.max(1, Number(v) || 200)); preview(); }, { min: 1, max: 1000 })),
    count);
  paint(); preview();
  return dialog({
    title: list.id ? 'Editar lista inteligente' : 'Nueva lista inteligente', content, confirmLabel: 'Guardar',
    onConfirm: async () => {
      if (!spec.name.trim()) { name.focus(); toastError(new Error('Ponle un nombre a la lista')); return undefined; }
      try {
        const body = { ...spec, rules: ready() };
        return list.id ? await insightsApi.updateSmart(list.id, body) : await insightsApi.createSmart(body);
      } catch (err) { toastError(err); return undefined; }
    },
  });
}
