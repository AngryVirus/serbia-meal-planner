import {tr,count} from './i18n.js';
// Cooking mode helpers that do not touch the page.

// Minutes for a step timer: "варите 7–10 минут" → 7, "1,5 часа" → 90. Null when the step has no time.
export function stepMinutes(text){
 const s=String(text).toLowerCase();
 const hours=s.match(/(\d+(?:[.,]\d+)?)\s*(?:[–-]\s*\d+(?:[.,]\d+)?\s*)?час/);
 if(hours)return Math.round(Number(hours[1].replace(',','.'))*60);
 const min=s.match(/(\d+)\s*(?:[–-]\s*\d+\s*)?мин/);
 if(!min)return null;
 const n=Number(min[1]);
 return n>0&&n<=240?n:null;
}

// "05:00" for a number of seconds.
export function clock(seconds){
 const s=Math.max(0,Math.ceil(seconds)),m=Math.floor(s/60);
 return `${String(m).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
}
