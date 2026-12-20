import {createHash} from 'node:crypto';
import {readdir, readFile, writeFile} from 'node:fs/promises';

const escape = text => String(text).replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[char]));
const groups = [
  ['practice', 'Тренажёры и тесты'],
  ['slides', 'Презентации'],
  ['other', 'Игры и другие материалы'],
];
const supported = new Set(['html','pptx','pdf','docx']);
const directory = new URL('./public/',import.meta.url);
const published = new URL('https://precious-crumble-2793e0.netlify.app/');
const inherited = JSON.parse(await readFile(new URL('./published-assets.json',import.meta.url), 'utf8'));
await Promise.all(inherited.map(async ({file,sha256,parts}) => {
  const name = encodeURIComponent(file);
  const target = new URL(name,directory);
  try {
    await readFile(target);
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const bytes = parts
    ? Buffer.concat(await Promise.all(parts.map(path => readFile(new URL(path,import.meta.url)))))
    : await loadPublished(name);

  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new Error('Published material differs from the verified copy: ' + file);
  }
  await writeFile(target,bytes);
}));
async function loadPublished(name) {
  const origins = [published, new URL('https://6b263221e3f1e402d5ab2acd--precious-crumble-2793e0.netlify.app/')];
  let failure;
  for (const origin of [...origins, ...origins]) {
    try {
      const response = await fetch(new URL(name,origin), {signal:AbortSignal.timeout(30000)});
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) { failure = error; }
  }
  throw new Error('Cannot recover published material: ' + name + ': ' + failure);
}
const assets = await readdir(directory, {withFileTypes:true});
const entries = await Promise.all(assets
  .filter(entry => entry.isFile() && entry.name !== 'index.html' && supported.has(entry.name.split('.').at(-1).toLowerCase()))
  .map(async ({name}) => {
    const ext = name.split('.').at(-1).toLowerCase();
    const stem = name.slice(0, -ext.length-1);
    const page = ext === 'html' ? await readFile(new URL(encodeURIComponent(name), directory), 'utf8') : '';
    const title = page.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() ||
      stem.replace(/[_-]+/g, ' ');
    const labels = {
      'slovarnye-slova_3-klass': ['Словарные слова за I и II четверти','Русский язык · 3 класс'],
      'orfogrammy-v-korne_3-klass': ['Орфограммы в корне','Русский язык · 3 класс'],
      'prirodnye-zony-rossii-4-klass': ['Природные зоны России','Окружающий мир · 4 класс'],
      'ugaday-pesnyu-po-kartinkam': ['Угадай песню по картинкам','Новогодняя игра · 3–6 классы']
    };
    const [label, subtitle] = labels[stem] ?? [title, ext === 'html' ? '' : ext.toUpperCase()];
    const group = name === 'ugaday-pesnyu-po-kartinkam.html' ? 'other'
      : ext === 'html' ? 'practice' : ext === 'pptx' ? 'slides' : 'other';
    return {path:encodeURIComponent(name), label, subtitle, group, download:ext!=='html'};
  }));
entries.sort((a,b) => a.label.localeCompare(b.label,'ru'));
const section = (group, heading) => {
  const materials = entries.filter(entry => entry.group === group);
  if (!materials.length) return '';
  return `<section><h2>${heading}</h2><ul class="catalog">${materials.map(entry => `
<li><h3>${escape(entry.label)}</h3>
${entry.subtitle ? `<p>${escape(entry.subtitle)}</p>` : ''}
<div class="actions"><a href="${entry.path}" ${entry.download ? 'download' : ''}>${entry.download ? 'Скачать' : 'Открыть'}</a>
<button type="button" class="copy" aria-label="Копировать ссылку: ${escape(entry.label)}" hidden>Копировать ссылку</button></div>
<p class="feedback" aria-live="polite"></p><input class="fallback" aria-label="Ссылка на материал" readonly hidden></li>`).join('')}</ul></section>`;
};
const template = await readFile(new URL('./catalog.html',import.meta.url),'utf8');
await writeFile(new URL('index.html',directory), template.replace('<!-- catalog -->',groups.map(group=>section(...group)).join('\n')));
