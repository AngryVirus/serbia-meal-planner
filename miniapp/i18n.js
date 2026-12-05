// Interface language of the Mini App: Russian (default), Serbian (Latin script) or English.
// The language is chosen once when the page loads: from the choice saved on this device,
// otherwise from the Telegram app language. Changing it saves the choice and reloads the page,
// so every module (recipes, ingredients, menus) is built in the same language.
import {UI} from './i18n/ui.js';

export const LANGS=['ru','sr','en'];
const KEY='dobar-lang';

export function langOf(code){
  const c=String(code||'').toLowerCase();
  if(c.startsWith('sr')||c.startsWith('bs')||c.startsWith('hr'))return 'sr';
  if(c.startsWith('en'))return 'en';
  return 'ru';
}

function detect(){
  try{const saved=localStorage.getItem(KEY);if(LANGS.includes(saved))return saved;}catch{}
  const tg=globalThis.Telegram?.WebApp?.initDataUnsafe?.user?.language_code;
  return langOf(tg||globalThis.navigator?.language);
}

export const LANG=detect();
// Locale used for dates and numbers of the chosen language.
export const LOCALE={ru:'ru-RU',sr:'sr-RS',en:'en-GB'}[LANG];

export function setLang(lang){
  if(!LANGS.includes(lang))return;
  try{localStorage.setItem(KEY,lang);}catch{}
  location.reload();
}

// Text for the interface. The key is the Russian source text; missing translations fall back to Russian.
// {name} placeholders are filled from vars.
export function tr(ru,vars){
  let text=LANG==='ru'?ru:(UI[ru]?.[LANG]??ru);
  if(vars)text=text.replace(/\{(\w+)\}/g,(_,k)=>vars[k]??'');
  return text;
}

// Plural forms. forms: {ru:[one,few,many], sr:[one,few,many], en:[one,other]}
export function count(n,forms){
  const f=forms[LANG]??forms.ru;
  const m10=n%10,m100=n%100;
  if(LANG==='ru')return m10===1&&m100!==11?f[0]:m10>=2&&m10<=4&&(m100<10||m100>=20)?f[1]:f[2];
  if(LANG==='sr')return m10===1&&m100!==11?f[0]:m10>=2&&m10<=4&&(m100<12||m100>14)?f[1]:f[2];
  return n===1?f[0]:f[1];
}

// Russian plural forms used by the app, with their Serbian and English equivalents.
const PLURALS=[
  {ru:['день','дня','дней'],sr:['dan','dana','dana'],en:['day','days']},
  {ru:['позиция','позиции','позиций'],sr:['stavka','stavke','stavki'],en:['item','items']},
  {ru:['продукт','продукта','продуктов'],sr:['proizvod','proizvoda','proizvoda'],en:['product','products']},
  {ru:['минута','минуты','минут'],sr:['minut','minuta','minuta'],en:['minute','minutes']},
  {ru:['ингредиент','ингредиента','ингредиентов'],sr:['sastojak','sastojka','sastojaka'],en:['ingredient','ingredients']},
];

// Pluralised word for a count. ruForms are the Russian [one, few, many] forms.
export function plural(n,ruForms){
  const entry=PLURALS.find(p=>p.ru.includes(ruForms[0])||p.ru.includes(ruForms[1]))??{ru:ruForms,sr:ruForms,en:[ruForms[0],ruForms[1]]};
  return count(n,entry);
}

// Number and unit, e.g. "3 дня", "3 dana", "3 days".
export const withCount=(n,forms)=>`${n} ${count(n,forms)}`;

// Localised value of an entry of the form {ru, sr, en}; Russian when the language is missing.
export const pick=(entry)=>entry?.[LANG]??entry?.ru;

// Static page text (index.html). Elements with data-i18n get their text, attributes named in data-i18n-attr get their value.
export function translateStatic(doc=globalThis.document){
  if(!doc)return;
  doc.documentElement.lang=LANG==='ru'?'ru':LANG==='sr'?'sr-Latn':'en';
  for(const el of doc.querySelectorAll('[data-i18n]'))el.textContent=tr(el.getAttribute('data-i18n'));
  for(const el of doc.querySelectorAll('[data-i18n-attr]')){
    const [attr,key]=el.getAttribute('data-i18n-attr').split('|');
    el.setAttribute(attr,tr(key));
  }
  if(doc.title)doc.title=tr(doc.title);
}
