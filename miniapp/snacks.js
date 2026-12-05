import {tr,count} from './i18n.js';
// Snacks between meals: simple, cheap, mostly no cooking. Amounts are per adult.
const s=(id,name,minutes,items,methods,steps,style='bowl')=>({id,name,meal:'snack',minutes,items,methods,steps:steps.length>1?steps:[...steps,tr('Подайте как перекус между основными приёмами пищи.')],style});

export const snackRecipes=[
 s('snack-apple',tr('Яблоко'),1,{apple:200},['raw'],[tr('Вымойте яблоко и нарежьте дольками.')],'vegetables'),
 s('snack-banana',tr('Банан'),1,{banana:150},['raw'],[tr('Очистите банан.')],'vegetables'),
 s('snack-apple-banana',tr('Яблоко и банан'),3,{apple:150,banana:100},['raw'],[tr('Нарежьте яблоко дольками, банан — кружочками.')],'vegetables'),
 s('snack-yogurt',tr('Стакан йогурта'),1,{yogurt:200},['raw'],[tr('Налейте йогурт в стакан или миску.')]),
 s('snack-yogurt-banana',tr('Йогурт с бананом'),3,{yogurt:150,banana:100},['raw'],[tr('Нарежьте банан и добавьте к йогурту.')]),
 s('snack-yogurt-apple',tr('Йогурт с яблоком'),3,{yogurt:150,apple:120},['raw'],[tr('Нарежьте или натрите яблоко, смешайте с йогуртом.')]),
 s('snack-yogurt-oats',tr('Йогурт с овсяными хлопьями'),5,{yogurt:150,oats:25},['raw'],[tr('Смешайте йогурт с хлопьями и дайте постоять 5 минут.')]),
 s('snack-boiled-eggs',tr('Варёные яйца'),12,{egg:2,salt:1},['boil'],[tr('Опустите яйца в кипящую воду и варите 9 минут.'),tr('Остудите в холодной воде, очистите и посолите.')],'eggs'),
 s('snack-egg-cucumber',tr('Яйцо с огурцом'),12,{egg:1,cucumber:150,salt:1},['boil'],[tr('Сварите яйцо вкрутую, 9 минут.'),tr('Нарежьте огурец, посолите и подайте вместе.')],'eggs'),
 s('snack-cheese-sandwich',tr('Бутерброд с белым сыром'),3,{bread:50,cheese:40},['raw'],[tr('Положите ломтики сыра на хлеб.')]),
 s('snack-butter-cucumber',tr('Бутерброд с маслом и огурцом'),3,{bread:50,butter:10,cucumber:60},['raw'],[tr('Намажьте хлеб маслом, сверху выложите кружочки огурца.')]),
 s('snack-cheese-tomato-bread',tr('Хлеб с сыром и помидором'),3,{bread:40,cheese:30,tomato:80,salt:1},['raw'],[tr('Выложите на хлеб сыр и ломтики помидора, посолите.')]),
 s('snack-cheese-vegetables',tr('Белый сыр с огурцом и помидором'),4,{cheese:50,cucumber:100,tomato:100},['raw'],[tr('Нарежьте овощи и сыр кубиками.')],'vegetables'),
 s('snack-carrot-dip',tr('Морковные палочки с йогуртовым соусом'),5,{carrot:150,yogurt:100,salt:1},['raw'],[tr('Нарежьте морковь брусочками.'),tr('Посолите йогурт и подайте как соус.')],'vegetables'),
 s('snack-veggie-sticks',tr('Овощные палочки'),5,{cucumber:100,carrot:80,pepper:80},['raw'],[tr('Нарежьте огурец, морковь и перец брусочками.')],'vegetables'),
 s('snack-banana-milk',tr('Банановый коктейль на молоке'),4,{banana:120,milk:200},['raw'],[tr('Взбейте банан с молоком вилкой или блендером.')]),
 s('snack-fruit-smoothie',tr('Смузи из яблока, банана и йогурта'),5,{apple:100,banana:80,yogurt:120},['raw'],[tr('Нарежьте фрукты и взбейте с йогуртом.')]),
 s('snack-banana-toast',tr('Тост с бананом'),4,{bread:40,banana:100},['raw'],[tr('Подсушите хлеб на сковороде или в тостере.'),tr('Выложите сверху кружочки банана.')]),
 s('snack-apple-cheese',tr('Яблоко с белым сыром'),3,{apple:150,cheese:40},['raw'],[tr('Нарежьте яблоко дольками, сыр — ломтиками.')],'vegetables'),
 s('snack-sausage-sandwich',tr('Бутерброд с колбасой'),3,{bread:40,sausage:40},['raw'],[tr('Положите на хлеб ломтики готовой к употреблению колбасы.')]),
 s('snack-baked-apple',tr('Печёное яблоко'),25,{apple:200,butter:5},['bake'],[tr('Удалите у яблока сердцевину, положите внутрь масло.'),tr('Запекайте 20 минут при 190 °C.')],'vegetables'),
 s('snack-oat-banana-cookies',tr('Овсяное печенье с бананом'),25,{oats:40,banana:100},['bake'],[tr('Разомните банан вилкой и смешайте с хлопьями.'),tr('Выложите ложкой на противень с бумагой и запекайте 15–18 минут при 180 °C.')]),
 s('snack-cucumber-yogurt',tr('Огурец с йогуртом'),4,{cucumber:150,yogurt:100,salt:1},['raw'],[tr('Нарежьте огурец, залейте посоленным йогуртом.')],'vegetables'),
];
