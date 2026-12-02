import { api } from '../api.js';
import { h, $, clear, renderShell, errorBox } from '../ui.js';

renderShell('docs');
const page = $('#page');

(async () => {
  try {
    const doc = await api('GET', '/api/openapi.json');
    clear(page);
    page.append(h('p', {}, doc.info.description, ' ', h('a', { href: '/api/openapi.json' }, 'Download the OpenAPI JSON')));
    const groups = {};
    for (const [path, ops] of Object.entries(doc.paths)) {
      for (const [method, op] of Object.entries(ops)) (groups[op.tags[0]] ||= []).push({ path, method: method.toUpperCase(), op });
    }
    for (const [tag, items] of Object.entries(groups)) {
      page.append(h('section', { class: 'card' }, h('h2', {}, tag),
        items.map(({ path, method, op }) => h('div', { class: 'endpoint' },
          h('span', { class: `method method-${method}` }, method),
          h('div', {}, h('code', {}, path), h('div', {}, op.summary),
            op.description && h('div', { class: 'hint' }, op.description),
            !op.security && h('div', { class: 'hint' }, 'Public')))))); 
      page.append(h('div', {}, ' '));
    }
  } catch (err) { clear(page).append(errorBox(err)); }
  finally { page.setAttribute('aria-busy', 'false'); }
})();
