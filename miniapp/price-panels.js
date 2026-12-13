import {tr,LOCALE} from './i18n.js';
import {sourceHealth} from './catalog-health.js';
import {compareStores} from './store-comparison.js';
import {storeNames} from './stores.js';
import {ingredients} from './recipes.js';
import {money} from './planner.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=value=>value?new Date(value+'T12:00:00Z').toLocaleDateString(LOCALE,{timeZone:'UTC'}):'—';
export function freshnessPanel(catalog,selected=null){
 const rows=sourceHealth(catalog).filter(s=>!selected||selected.includes(s.id));
 return `<details class="price-freshness"><summary>${tr('Свежесть цен по магазинам')}</summary><ul>${rows.map(s=>`<li><strong>${esc(s.name)}</strong><span class="feed-status ${s.freshness}">${tr(s.freshness==='fresh'?'Актуален':s.freshness==='stale'?'Устарел':'Нет доступных цен')}</span><small>${tr('Прайс: {date}',{date:date(s.date)})}${s.failed?' · '+tr('Источник недоступен или обновление отклонено'):''}${s.freshness!=='fresh'?' · '+tr('Не участвует в расчёте'):''}</small></li>`).join('')}</ul><p class="small-note">${tr('Прайсы старше двух дней не используются. Цены и наличие в конкретном магазине могут отличаться.')}</p></details>`;
}
export function comparisonPanel(plan,profile,catalog){
 const c=compareStores(plan,profile,catalog);
 const name=q=>q.stores.map(s=>esc(storeNames[s.source]||s.source)+(s.format&&s.format!==storeNames[s.source]?` (${esc(s.format)})`:'')).join(' + ');
 const row=q=>`<li><strong>${name(q)}</strong><span>${q.complete?money(q.total):tr('Известная часть: {price}',{price:money(q.total)})}</span>${q.complete?'':`<small>${tr('Нет цен на продукты: {items}',{items:esc(q.lines.filter(l=>l.cost===null).map(l=>ingredients[l.key].name).join(', '))})}</small>`}</li>`;
 const heading=`<h2 id="dialog-title">${tr('Один магазин или два?')}</h2><p>${tr('Сравниваем одно и то же меню и остатки дома, выбирая самые дешёвые упаковки. Цены других сетей не подставляем. Стоимость дороги не включена.')}</p>`;
 if(!c.needs)return heading+`<p>${tr('Всё уже есть дома')}</p>`;
 let pairHtml=`<p>${tr('Свежих цен недостаточно для полной корзины в двух выбранных сетях.')}</p>`;
 if(c.bestPair){
  const pair=c.bestPair;
  const saving=c.savings===null?tr('Полной корзины в одной сети нет — экономию сравнить нельзя.'):c.savings>0?tr('Экономия относительно самой дешёвой полной корзины в одной сети: {price}',{price:money(c.savings)}):tr('Поездка во второй магазин не снижает стоимость корзины.');
  const lists=pair.stores.map(s=>{
   const items=pair.lines.filter(l=>l.offer?.source===s.source).map(l=>`<li>${esc(ingredients[l.key].name)} — ${l.offer.loose?tr('На развес'):tr('{n} уп.',{n:l.packs})} · ${esc(l.offer.name)} · ${money(l.cost)}</li>`).join('');
   return `<h4>${esc(storeNames[s.source])} · ${esc(s.format)}</h4><ul>${items||`<li>${tr('Покупки не нужны')}</li>`}</ul>`;
  }).join('');
  pairHtml=`<ul class="basket-comparison">${row(pair)}</ul><p class="comparison-saving">${saving}</p><details><summary>${tr('Что купить в каждом магазине')}</summary>${lists}</details>`;
 }
 return heading+`<h3>${tr('В одной сети')}</h3><ul class="basket-comparison">${c.single.map(row).join('')}</ul><h3>${tr('Не более двух сетей')}</h3>${pairHtml}<p class="small-note">${tr('Расчёт по открытым прайсам, не гарантия наличия. Разные торговые форматы одной сети не объединяются.')}</p>`;
}
