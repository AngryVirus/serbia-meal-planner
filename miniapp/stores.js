import {tr,count} from './i18n.js';
// Store preferences are independent of price-feed availability.
export const stores=[
 {id:'lidl',name:'Lidl',local:tr('Лидл'),feed:true},
 {id:'maxi',name:'Maxi',local:tr('Макси'),feed:true},
 {id:'idea',name:'IDEA',local:tr('Идеа'),feed:true},
 {id:'aman',name:'Aman',local:tr('Аман'),feed:true},
 {id:'metro',name:'METRO',local:tr('Метро'),feed:true},
 {id:'matijevic',name:'Matijević',local:tr('Матиевич'),feed:true},
 {id:'aroma',name:'Aroma / City',local:tr('Арома / Сити'),feed:true},
 {id:'gomex',name:'Gomex',local:tr('Гомекс'),feed:true}
];
export const storeNames=Object.fromEntries(stores.map(s=>[s.id,s.name]));
