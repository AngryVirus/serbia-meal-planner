// Snacks between meals: simple, cheap, mostly no cooking. Amounts are per adult.
const s=(id,name,minutes,items,methods,steps,style='bowl')=>({id,name,meal:'snack',minutes,items,methods,steps:steps.length>1?steps:[...steps,'Подайте как перекус между основными приёмами пищи.'],style});

export const snackRecipes=[
 s('snack-apple','Яблоко',1,{apple:200},['raw'],['Вымойте яблоко и нарежьте дольками.'],'vegetables'),
 s('snack-banana','Банан',1,{banana:150},['raw'],['Очистите банан.'],'vegetables'),
 s('snack-apple-banana','Яблоко и банан',3,{apple:150,banana:100},['raw'],['Нарежьте яблоко дольками, банан — кружочками.'],'vegetables'),
 s('snack-yogurt','Стакан йогурта',1,{yogurt:200},['raw'],['Налейте йогурт в стакан или миску.']),
 s('snack-yogurt-banana','Йогурт с бананом',3,{yogurt:150,banana:100},['raw'],['Нарежьте банан и добавьте к йогурту.']),
 s('snack-yogurt-apple','Йогурт с яблоком',3,{yogurt:150,apple:120},['raw'],['Нарежьте или натрите яблоко, смешайте с йогуртом.']),
 s('snack-yogurt-oats','Йогурт с овсяными хлопьями',5,{yogurt:150,oats:25},['raw'],['Смешайте йогурт с хлопьями и дайте постоять 5 минут.']),
 s('snack-boiled-eggs','Варёные яйца',12,{egg:2,salt:1},['boil'],['Опустите яйца в кипящую воду и варите 9 минут.','Остудите в холодной воде, очистите и посолите.'],'eggs'),
 s('snack-egg-cucumber','Яйцо с огурцом',12,{egg:1,cucumber:150,salt:1},['boil'],['Сварите яйцо вкрутую, 9 минут.','Нарежьте огурец, посолите и подайте вместе.'],'eggs'),
 s('snack-cheese-sandwich','Бутерброд с белым сыром',3,{bread:50,cheese:40},['raw'],['Положите ломтики сыра на хлеб.']),
 s('snack-butter-cucumber','Бутерброд с маслом и огурцом',3,{bread:50,butter:10,cucumber:60},['raw'],['Намажьте хлеб маслом, сверху выложите кружочки огурца.']),
 s('snack-cheese-tomato-bread','Хлеб с сыром и помидором',3,{bread:40,cheese:30,tomato:80,salt:1},['raw'],['Выложите на хлеб сыр и ломтики помидора, посолите.']),
 s('snack-cheese-vegetables','Белый сыр с огурцом и помидором',4,{cheese:50,cucumber:100,tomato:100},['raw'],['Нарежьте овощи и сыр кубиками.'],'vegetables'),
 s('snack-carrot-dip','Морковные палочки с йогуртовым соусом',5,{carrot:150,yogurt:100,salt:1},['raw'],['Нарежьте морковь брусочками.','Посолите йогурт и подайте как соус.'],'vegetables'),
 s('snack-veggie-sticks','Овощные палочки',5,{cucumber:100,carrot:80,pepper:80},['raw'],['Нарежьте огурец, морковь и перец брусочками.'],'vegetables'),
 s('snack-banana-milk','Банановый коктейль на молоке',4,{banana:120,milk:200},['raw'],['Взбейте банан с молоком вилкой или блендером.']),
 s('snack-fruit-smoothie','Смузи из яблока, банана и йогурта',5,{apple:100,banana:80,yogurt:120},['raw'],['Нарежьте фрукты и взбейте с йогуртом.']),
 s('snack-banana-toast','Тост с бананом',4,{bread:40,banana:100},['raw'],['Подсушите хлеб на сковороде или в тостере.','Выложите сверху кружочки банана.']),
 s('snack-apple-cheese','Яблоко с белым сыром',3,{apple:150,cheese:40},['raw'],['Нарежьте яблоко дольками, сыр — ломтиками.'],'vegetables'),
 s('snack-sausage-sandwich','Бутерброд с колбасой',3,{bread:40,sausage:40},['raw'],['Положите на хлеб ломтики готовой к употреблению колбасы.']),
 s('snack-baked-apple','Печёное яблоко',25,{apple:200,butter:5},['bake'],['Удалите у яблока сердцевину, положите внутрь масло.','Запекайте 20 минут при 190 °C.'],'vegetables'),
 s('snack-oat-banana-cookies','Овсяное печенье с бананом',25,{oats:40,banana:100},['bake'],['Разомните банан вилкой и смешайте с хлопьями.','Выложите ложкой на противень с бумагой и запекайте 15–18 минут при 180 °C.']),
 s('snack-cucumber-yogurt','Огурец с йогуртом',4,{cucumber:150,yogurt:100,salt:1},['raw'],['Нарежьте огурец, залейте посоленным йогуртом.'],'vegetables'),
];
