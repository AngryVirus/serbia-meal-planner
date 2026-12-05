import {tr,count} from './i18n.js';
import {ingredients} from './recipes.js';

export const pantryCategories = [
  {id:'grains',name:tr('Крупы и хлеб'),keys:['oats','rice','pasta','bread','lentils','flour','buckwheat','beans']},
  {id:'vegetables',name:tr('Овощи и грибы'),keys:['potato','carrot','onion','tomato','pepper','cabbage','sauerkraut','mushroom','cucumber','zucchini','eggplant','spinach']},
  {id:'fruit',name:tr('Фрукты'),keys:['apple','banana','pear','orange','mandarin','kiwi','grapes']},
  {id:'dairy',name:tr('Молочные продукты'),keys:['milk','yogurt','cheese','butter','sourCream']},
  {id:'protein',name:tr('Мясо, рыба и яйца'),keys:['chicken','mince','pork','beef','cevapi','pljeskavica','grillSausage','bacon','fish','tuna','egg','sausage']},
  {id:'basics',name:tr('Для готовки'),keys:['oil','salt']},
];

const aliases={pear:'груша kruška kruska',orange:'апельсин pomorandža pomorandza',mandarin:'мандарин mandarina',kiwi:'киви kivi',grapes:'виноград grožđe grozdje',eggplant:'баклажан синенький patlidžan patlidzan',mince:'фарш мясной mleveno meso',pork:'свинина svinjetina svinjsko meso',beef:'говядина junetina juneće meso',cevapi:'чевапи чевапчичи ćevapi cevapi',pljeskavica:'плескавица pljeskavica котлета бургер',grillSausage:'колбаски гриль kobasica roštilj',bacon:'грудинка бекон сало slanina',fish:'рыба хек минтай oslić oslic',tuna:'тунец tunjevina',sauerkraut:'квашеная капуста kiseli kupus',flour:'мука пшеничная brasno psenicno',buckwheat:'гречка гречневая heljda',beans:'фасоль пасуљ pasulj',zucchini:'кабачок кабачки tikvice tikvica',spinach:'шпинат spanac',sourCream:'сметана kisela pavlaka',sausage:'колбаса колбаска салями salama kobasica',cucumber:'огурцы огурчик krastavci',butter:'масло сливочное maslac puter',oats:'овсянка хлопья овес',rice:'рисовая крупа',pasta:'паста макарошки',bread:'батон булка',lentils:'чечевичный',potato:'картошка',carrot:'морковка',onion:'лук',tomato:'томат томаты',pepper:'болгарский перец паприка',cabbage:'капустка',apple:'яблоко',banana:'банан',mushroom:'грибы гриб pečurke gljive',chicken:'курица курятина грудка',egg:'яйцо',milk:'молочка',yogurt:'йогурт',cheese:'сыр фета брынза',oil:'масло',salt:'соль'};
const serbianCyr=Object.fromEntries([...'абвгдђежзијклљмнњопрстћуфхцчџш'].map((c,i)=>[c,['a','b','v','g','d','dj','e','z','z','i','j','k','l','lj','m','n','nj','o','p','r','s','t','c','u','f','h','c','c','dz','s'][i]]));
const searchNorm=text=>String(text).toLowerCase().replace(/ё/g,'е').replace(/đ/g,'dj').normalize('NFD').replace(/\p{M}/gu,'').trim();
const translit=text=>searchNorm(text).replace(/[абвгдђежзијклљмнњопрстћуфхцчџш]/g,c=>serbianCyr[c]);
export function matchesProduct(key,query){
 const item=ingredients[key];if(!item)return false;
 const haystack=searchNorm(`${item.name} ${item.sr} ${aliases[key]||''}`);
 const latin=translit(haystack);
 return searchNorm(query).split(/\s+/).filter(Boolean).every(word=>haystack.includes(word)||latin.includes(translit(word)));
}

export function unitsFor(key) {
  const base=ingredients[key].unit;
  return base==='г'?[[tr('г'),1],[tr('кг'),1000]]:base==='мл'?[[tr('мл'),1],[tr('л'),1000]]:[[tr('шт.'),1]];
}

export function pantryAmount(key,draft) {
  const units=unitsFor(key),factor=units.find(([unit])=>unit===draft.unit)?.[1];
  const number=value=>typeof value==='string'&&!value.trim()?NaN:Number(String(value).replace(',','.'));
  const amount=number(draft.amount),packs=draft.mode==='packs'?number(draft.packs):1;
  const total=amount*factor*packs;
  if(!factor||!Number.isFinite(total)||amount<=0||packs<=0||total>100000||Math.abs(total-Math.round(total))>1e-7)
    throw Error(tr('Укажите положительное количество: до 100 000 ')+ingredients[key].unit+tr('. Итог должен быть целым в ')+ingredients[key].unit);
  return Math.round(total);
}

export function pantryDraft(key,total,stored) {
  if(stored)try{if(pantryAmount(key,stored)===total)return {...stored};}catch{}
  return {mode:'amount',amount:String(total|| (key==='egg'?6:500)),unit:ingredients[key].unit,packs:'1'};
}

export function pantryLabel(key,total,stored) {
  if(stored?.mode==='packs')try{if(pantryAmount(key,stored)===total)return tr('{p0} уп. × {p1} {p2}', {p0: stored.packs, p1: stored.amount, p2: stored.unit});}catch{}
  return `${new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0}).format(total)} ${ingredients[key].unit}`;
}

// Small, consistent vector product illustrations; decorative beside product names.
const productPhotos=new Set(['salt','pear','orange','mandarin','kiwi','grapes','eggplant','tuna','apple','bacon','banana','beans','beef','bread','buckwheat','butter','cabbage','carrot','cevapi','cheese','chicken','cucumber','egg','fish','flour','grillSausage','lentils','milk','mince','mushroom','oats','oil','onion','pasta','pepper','pljeskavica','pork','potato','rice','sauerkraut','sausage','sourCream','spinach','tomato','yogurt','zucchini']);
export function productArt(key) {
  if(productPhotos.has(key))return `<img class="product-photo" src="./assets/products/${key}.webp" alt="" loading="lazy" decoding="async" width="256" height="256">`;
  const shapes={
    nuts:'<path d="M18 26q-15 12 2 28 6 22 23 11 18-7 9-24 1-25-19-23Z" fill="#b88b59"/><path d="M27 24q-12 7-4 19-6 13 8 18m7-38q12 8 5 18 10 12-2 19M31 20l4 44" stroke="#7f5b3a" stroke-width="3" fill="none"/><ellipse cx="59" cy="49" rx="12" ry="19" transform="rotate(22 59 49)" fill="#dfba7c"/><path d="m55 62 9-25" stroke="#b48b50" stroke-width="2"/>',
    meat:'<path d="M14 44q-2-19 22-23 26-4 32 14 4 17-22 22-28 6-32-13Z" fill="#b5584d"/><path d="M22 42q8-12 26-11m-22 18q14-6 30-3" stroke="#e8a597" stroke-width="3" fill="none"/>',
    patty:'<ellipse cx="40" cy="42" rx="27" ry="19" fill="#8e5136"/><ellipse cx="40" cy="39" rx="24" ry="15" fill="#a9643f"/><path d="M24 36h8m6 6h10m-20 4h6m14-10h8" stroke="#6f3c27" stroke-width="3" stroke-linecap="round"/>',
    bacon:'<path d="M12 30q14-10 28 0t28 0v18q-14 10-28 0t-28 0Z" fill="#c96f66"/><path d="M12 36q14-10 28 0t28 0m-56 6q14-10 28 0t28 0" stroke="#f6d6cc" stroke-width="3" fill="none"/>',
    can:'<rect x="18" y="26" width="44" height="30" rx="6" fill="#9fb3c2"/><rect x="18" y="34" width="44" height="14" fill="#3f79a6"/><ellipse cx="40" cy="27" rx="22" ry="5" fill="#c9d6df"/>',
    fish:'<path d="m18 40-11-14v28Z" fill="#7199aa"/><path d="M16 40Q40 8 71 40 40 72 16 40" fill="#9ab6be"/><path d="M49 25q-9 15 0 30M33 21l8-9 10 10m-18 37 8 9 10-10" fill="#62869b"/><circle cx="60" cy="36" r="3" fill="#233f52"/><path d="m25 37 8 6m1-13 8 6m-7 11 8 5" stroke="#d6e3dd" stroke-width="2"/>',
    soy:'<path d="M14 58Q15 20 64 15 72 51 27 65Z" fill="#729057"/><path d="M20 56Q28 29 62 23" stroke="#c5d7a1" stroke-width="3" fill="none"/><g fill="#d5ddb0" stroke="#a9ba7b" stroke-width="1.5"><ellipse cx="29" cy="49" rx="9" ry="10"/><ellipse cx="44" cy="37" rx="9" ry="10"/><ellipse cx="58" cy="27" rx="8" ry="9"/></g>',

 sausage:'<rect x="16" y="26" width="47" height="27" rx="13" fill="#ad6358"/><ellipse cx="59" cy="40" rx="12" ry="14" fill="#dc9b8b"/><g fill="#f7d9bd"><circle cx="57" cy="34" r="3"/><circle cx="63" cy="42" r="3"/><circle cx="54" cy="46" r="2"/></g>',
 cucumber:'<ellipse cx="40" cy="41" rx="28" ry="14" transform="rotate(-30 40 41)" fill="#63864e"/><path d="m20 50 37-22m-32 27 36-21" stroke="#a6bd77" stroke-width="3"/>',
 butter:'<path d="m16 42 20-19 29 12-8 24-35-4Z" fill="#e5c477"/><path d="m16 42 20-19 29 12-25 17Z" fill="#f9e3a3"/>',
    oats:'<path d="M22 19h36l5 42H17Z" fill="#e6be84"/><path d="M24 25h32v29H24Z" fill="#fff3d7"/><path d="M40 29v22" stroke="#aa7b35" stroke-width="1.5"/><g fill="#bc9657"><ellipse cx="36" cy="33" rx="3" ry="5" transform="rotate(-35 36 33)"/><ellipse cx="44" cy="38" rx="3" ry="5" transform="rotate(35 44 38)"/><ellipse cx="36" cy="44" rx="3" ry="5" transform="rotate(-35 36 44)"/></g>',
    rice:'<path d="M22 18h36l6 44H16Z" fill="#e0c9a0"/><rect x="24" y="29" width="32" height="24" rx="7" fill="#fff9eb"/><g fill="#bba57e"><ellipse cx="33" cy="38" rx="2" ry="5" transform="rotate(30 33 38)"/><ellipse cx="45" cy="43" rx="2" ry="5" transform="rotate(-35 45 43)"/><ellipse cx="35" cy="47" rx="2" ry="4"/></g>',
    pasta:'<rect x="19" y="17" width="42" height="47" rx="7" fill="#df9e4e"/><rect x="24" y="27" width="32" height="28" rx="5" fill="#fff1c9"/><g fill="#e7b85e" stroke="#c38e36" stroke-width="1.2"><rect x="28" y="32" width="6" height="17" rx="2" transform="rotate(-28 31 40)"/><rect x="40" y="34" width="6" height="17" rx="2" transform="rotate(28 43 42)"/><rect x="46" y="29" width="6" height="13" rx="2" transform="rotate(-20 49 35)"/></g>',
    bread:'<path d="M15 47C7 25 35 13 59 23c17 7 14 35-2 38H26c-9-1-12-6-11-14" fill="#d99d59"/><path d="m29 27-5 12m20-16-5 14m19-10-5 13" stroke="#f9dab0" stroke-width="5" stroke-linecap="round"/>',
    lentils:'<path d="M20 20h40l4 42H16Z" fill="#c78159"/><rect x="23" y="28" width="34" height="26" rx="7" fill="#f9e4c8"/><g fill="#a97745"><ellipse cx="31" cy="36" rx="4" ry="3"/><ellipse cx="45" cy="36" rx="4" ry="3"/><ellipse cx="38" cy="45" rx="4" ry="3"/><ellipse cx="50" cy="46" rx="3" ry="3"/></g>',
    potato:'<ellipse cx="32" cy="43" rx="20" ry="16" transform="rotate(-30 32 43)" fill="#cfaa72"/><ellipse cx="54" cy="45" rx="15" ry="20" transform="rotate(25 54 45)" fill="#e5c695"/><g fill="#a98453"><circle cx="25" cy="39" r="2"/><circle cx="37" cy="48" r="2"/><circle cx="54" cy="39" r="2"/><circle cx="59" cy="52" r="2"/></g>',
    carrot:'<path d="M28 24c-7 0-12 9-7 16l35 26-7-39c-2-8-13-11-21-3" fill="#e78e40"/><path d="m34 24-3-13m9 13 6-13" stroke="#6d9151" stroke-width="5" stroke-linecap="round"/><path d="m29 38 8-4m1 15 7-4" stroke="#c76d29" stroke-width="3"/>',
    onion:'<path d="M38 20c-6 10-23 13-23 29 0 24 50 24 50 0 0-16-17-19-23-29" fill="#d5b47d"/><path d="M38 20c-17 24-14 40 2 45m2-45c17 24 14 40-2 45" stroke="#f3d8a7" stroke-width="3" fill="none"/><path d="m39 22-4-12m5 12 6-12" stroke="#8c9a58" stroke-width="3"/>',
    tomato:'<circle cx="40" cy="44" r="24" fill="#d96c51"/><path d="m40 27-13-8 8 13-15 1 16 5 5-12 10 11-2-15-9 5" fill="#5b8051"/><path d="M24 43q-2 9 5 13" fill="none" stroke="#eeaa8c" stroke-width="4" stroke-linecap="round"/>',
    pepper:'<path d="M40 28c-23-15-35 20-20 34 7 7 13 2 20 2s13 5 20-2c15-14 3-49-20-34" fill="#d96c51"/><path d="M40 30q-7-13 3-19" fill="none" stroke="#61864f" stroke-width="6"/><path d="M29 34q-8 10-3 20" fill="none" stroke="#eea68a" stroke-width="4"/>',
    cabbage:'<circle cx="40" cy="43" r="25" fill="#9bb282"/><path d="M16 39q25 4 24 29m23-34q-26 8-23 33M28 20q-8 20 12 31m11-29q9 21-11 29" stroke="#d7e1b6" fill="none" stroke-width="3"/>',
    mushroom:'<path d="m33 40-5 25h25l-6-25" fill="#ead9be"/><path d="M10 41c3-37 57-37 60 0-11 10-48 10-60 0" fill="#ba9175"/><path d="M21 32q4-9 14-11" stroke="#e5c9b2" stroke-width="4" fill="none" stroke-linecap="round"/>',
    pear:'<path d="M40 20c-6 0-7 9-9 15-3 9-12 12-12 21 0 10 9 15 21 15s21-5 21-15c0-9-9-12-12-21-2-6-3-15-9-15Z" fill="#c9c35a"/><path d="M40 20v-6m0 3 7-4" stroke="#6d5a3b" stroke-width="3" fill="none"/>',
    orange:'<circle cx="40" cy="43" r="23" fill="#ec9a3a"/><circle cx="33" cy="36" r="3" fill="#f6c27e"/><path d="M40 20l5-5" stroke="#5f7d3c" stroke-width="4"/>',
    mandarin:'<ellipse cx="34" cy="46" rx="17" ry="14" fill="#ef8d2f"/><ellipse cx="51" cy="40" rx="15" ry="12" fill="#f3a147"/><path d="M51 28l4-4" stroke="#5f7d3c" stroke-width="3"/>',
    kiwi:'<circle cx="40" cy="42" r="23" fill="#8a6b3d"/><circle cx="40" cy="42" r="19" fill="#8fbf4a"/><circle cx="40" cy="42" r="7" fill="#f1edc7"/><g fill="#2f2a1d"><circle cx="40" cy="30" r="1.6"/><circle cx="51" cy="37" r="1.6"/><circle cx="50" cy="50" r="1.6"/><circle cx="40" cy="54" r="1.6"/><circle cx="29" cy="49" r="1.6"/><circle cx="29" cy="36" r="1.6"/></g>',
    grapes:'<g fill="#7b4f8f"><circle cx="32" cy="30" r="7"/><circle cx="46" cy="30" r="7"/><circle cx="39" cy="42" r="7"/><circle cx="25" cy="42" r="7"/><circle cx="53" cy="42" r="7"/><circle cx="32" cy="54" r="7"/><circle cx="46" cy="54" r="7"/><circle cx="39" cy="65" r="6"/></g><path d="M39 23V13" stroke="#6d5a3b" stroke-width="3"/>',
    eggplant:'<path d="M28 24c-14 12-14 36 4 42 14 5 30-4 30-20 0-12-8-14-14-20-6-6-12-10-20-2Z" fill="#5b3a6e"/><path d="M26 22c4-6 12-6 16 0-6 2-12 2-16 0Z" fill="#5f8a3c"/><path d="M34 20l-2-6" stroke="#5f8a3c" stroke-width="3"/>',
    apple:'<path d="M40 28C10 9 6 57 28 65c6 2 9-2 12-2s6 4 12 2C74 57 70 9 40 28" fill="#c66c58"/><path d="m40 28 3-17" stroke="#806449" stroke-width="4"/><path d="M43 21q3-18 19-10-4 14-19 10" fill="#769553"/><path d="M24 36q-5 7-2 13" stroke="#e9ad93" stroke-width="4" fill="none"/>',
    banana:'<path d="M19 19q6 38 42 19l5-10C69 70 9 77 12 27Z" fill="#e8c267"/><path d="M18 28q3 35 43 17" stroke="#c9a147" stroke-width="3" fill="none"/><path d="m16 24 2-9m46 18 3-10" stroke="#8a794f" stroke-width="5"/>',
    milk:'<path d="m25 27 8-13h22l5 13v39H25Z" fill="#fffaf0" stroke="#c5d0df" stroke-width="2"/><path d="M25 27h35v24H25Z" fill="#98b1d8"/><path d="m33 14 8 13h19l-5-13Z" fill="#c1d1e9"/><path d="M43 34c-12 14-3 17 0 17s12-3 0-17" fill="#fff"/>',
    yogurt:'<path d="m22 25 7 40h24l7-40" fill="#faf8f1" stroke="#c5d0df" stroke-width="2"/><path d="m25 36 4 19h24l4-19Z" fill="#a9bbd6"/><ellipse cx="41" cy="25" rx="22" ry="7" fill="#c8d3e3"/><ellipse cx="41" cy="24" rx="16" ry="4" fill="#fff"/>',
    cheese:'<path d="m15 42 34-24 17 13v30H15Z" fill="#efe1b2"/><path d="m15 42 51-11v30H15Z" fill="#f9efce"/><g fill="#d7c68e"><circle cx="29" cy="51" r="4"/><circle cx="54" cy="46" r="5"/><circle cx="43" cy="31" r="3"/></g>',
    chicken:'<path d="M19 49C9 31 32 15 49 24c12 6 22 23 13 34-10 13-34 8-43-9" fill="#e2b5a0"/><path d="M27 32q12-8 23 7m-29 3q15-4 29 9" stroke="#f6d7c4" stroke-width="4" fill="none"/>',
    egg:'<path d="M37 61C4 67 12 19 29 17c15-2 29 38 8 44" fill="#e5cba5"/><path d="M54 65C27 67 34 26 49 25c15-1 28 39 5 40" fill="#f7e6ca"/>',
    oil:'<path d="M33 12h15v17l10 9v28H23V38l10-9Z" fill="#d9b45c"/><path d="M30 42h21v15H30Z" fill="#f8edc9"/><path d="M31 11h19v9H31Z" fill="#7e9157"/><path d="M41 44c-12 13 12 13 0 0" fill="#a0a45b"/>',
    salt:'<path d="M27 23h26l7 43H20Z" fill="#e1e7eb"/><rect x="25" y="16" width="30" height="12" rx="5" fill="#91a1b2"/><path d="M28 40h24v17H28Z" fill="#fff"/><g fill="#637b92"><circle cx="33" cy="21" r="1.5"/><circle cx="40" cy="21" r="1.5"/><circle cx="47" cy="21" r="1.5"/></g>',
  };
  const accents={
    oats:'<path d="M25 22h30M24 58h32" stroke="#ca9e62" stroke-width="1.5"/>',
    rice:'<ellipse cx="48" cy="36" rx="1.8" ry="4" fill="#bba57e"/><ellipse cx="41" cy="49" rx="1.8" ry="3" fill="#bba57e"/>',
    pasta:'<path d="M23 21h34M23 60h34" stroke="#b77831" stroke-width="2"/>',
    bread:'<path d="M22 54q18 7 38-2" stroke="#b6793d" stroke-width="2" fill="none"/>',
    lentils:'<ellipse cx="30" cy="47" rx="3" ry="2" fill="#a97745"/><ellipse cx="42" cy="39" rx="3" ry="2" fill="#a97745"/>',
    potato:'<path d="m24 31 5-2m24 24 4-2" stroke="#f6e4bd" stroke-width="3" stroke-linecap="round"/>',
    carrot:'<path d="m40 52 7-3M28 31l6-3" stroke="#b85b22" stroke-width="2"/>',
    onion:'<path d="m35 66-3 4m8-4v5m4-5 3 4" stroke="#9b774b" stroke-width="1.6"/>',
    tomato:'<ellipse cx="49" cy="50" rx="15" ry="14" fill="#f4ac8c" stroke="#b44f39" stroke-width="2"/><path d="m49 39-2 9-8-4m10 4 10-4m-11 6-5 8m7-7 6 6" fill="none" stroke="#fff0b9" stroke-width="2.5"/>',
    pepper:'<path d="M42 38q-4 12 0 23" stroke="#b75139" stroke-width="2" fill="none"/>',
    cabbage:'<path d="M24 43q4 15 14 17m19-17-14 14" stroke="#688854" stroke-width="1.6" fill="none"/>',
    mushroom:'<ellipse cx="40" cy="43" rx="26" ry="5" fill="#e8d7bf"/><path d="m19 43 8 2m5-4 4 5m8-5 2 5m8-4 6 1" stroke="#b0947b" stroke-width="1.4"/>',
    apple:'<path d="M37 29q5-3 10-1" stroke="#a75242" stroke-width="2" fill="none"/>',
    banana:'<path d="M25 51q16 8 30-2" stroke="#f8e6a2" stroke-width="3" fill="none"/>',
    milk:'<path d="M43 53v10m-14-8h8m-8 4h8" stroke="#b6c6d7" stroke-width="1.5"/><circle cx="49" cy="22" r="3" fill="#fff"/>',
    yogurt:'<path d="m31 60 19 0" stroke="#b4becb" stroke-width="2"/><path d="M35 41q6-5 12 0v9H35Z" fill="#fff8ed"/>',
    cheese:'<path d="m19 57 9-1m8-7 3-1m18 9 4-1" stroke="#dfcc94" stroke-width="2"/>',
    chicken:'<path d="M26 49q11-6 27 7M34 28q12 0 20 11M31 56l9 4" stroke="#ba806e" stroke-width="1.6" fill="none"/>',
    egg:'<path d="M21 44q-2-12 6-18m16 26q-1-12 5-17" stroke="#fff6e4" stroke-width="3" stroke-linecap="round" fill="none"/>',
    oil:'<path d="M28 34v5m0 20v3M36 15h10" stroke="#fff3ba" stroke-width="2"/><path d="M36 49h10" stroke="#a4914a" stroke-width="1.5"/>',
    salt:'<path d="M33 45h14m-14 4h14m-14 4h9" stroke="#a6b5c0" stroke-width="1.4"/>'
  };
  const tint=['milk','yogurt','salt'].includes(key)?'#edf3fa':['carrot','tomato','pepper','apple'].includes(key)?'#fcf0e8':['cabbage','oil','banana'].includes(key)?'#f0f4e7':'#f6f0e5';
  return `<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="37" fill="${tint}"/><ellipse cx="40" cy="69" rx="25" ry="4" fill="#202b43" opacity=".08"/><g stroke="#695d4c" stroke-opacity=".35" stroke-width=".8" stroke-linejoin="round">${shapes[key]||shapes[{mince:'meat',pork:'meat',beef:'meat',pljeskavica:'patty',cevapi:'sausage',grillSausage:'sausage',bacon:'bacon',tuna:'can',sauerkraut:'cabbage'}[key]]||shapes.rice}</g>${accents[key]||''}</svg>`;
}
