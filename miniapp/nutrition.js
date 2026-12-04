// Approximate energy of raw ingredients: kcal per 100 g / 100 ml, eggs per piece.
// A guide for comparing dishes, not a medical calculation.
export const kcalPer100={pear:57,orange:47,mandarin:53,kiwi:61,grapes:69,eggplant:25,flour:364,buckwheat:343,beans:333,zucchini:17,spinach:23,sourCream:193,sausage:300,cucumber:15,butter:717,oats:370,rice:345,pasta:350,bread:250,lentils:330,potato:77,carrot:41,onion:40,tomato:18,pepper:26,cabbage:27,apple:52,banana:89,mushroom:22,chicken:113,mince:250,pork:200,beef:190,cevapi:260,pljeskavica:260,grillSausage:290,bacon:400,fish:85,tuna:190,sauerkraut:20,egg:70,milk:60,yogurt:61,cheese:250,oil:820,salt:0};
export const perPieceKcal=new Set(['egg']);
export function recipeKcal(r){let s=0;for(const [k,n] of Object.entries(r.items)){const v=kcalPer100[k];if(v===undefined)continue;s+=perPieceKcal.has(k)?v*n:v*n/100;}return Math.round(s/5)*5;}
// Approximate protein of raw ingredients: g per 100 g / 100 ml, eggs per piece.
// Protein is what keeps a meal filling for hours, so the menu aims for enough of it.
export const proteinPer100={pear:0.4,orange:0.9,mandarin:0.8,kiwi:1.1,grapes:0.7,eggplant:1,flour:10,buckwheat:13,beans:21,zucchini:1.2,spinach:2.9,sourCream:2.5,sausage:13,cucumber:0.7,butter:0.6,oats:13,rice:7,pasta:12,bread:8,lentils:24,potato:2,carrot:0.9,onion:1.1,tomato:0.9,pepper:1,cabbage:1.3,apple:0.3,banana:1.1,mushroom:3.1,chicken:23,mince:17,pork:19,beef:20,cevapi:16,pljeskavica:16,grillSausage:14,bacon:14,fish:17,tuna:24,sauerkraut:1,egg:6.3,milk:3.2,yogurt:3.5,cheese:17,oil:0,salt:0};
export function recipeProtein(r){let s=0;for(const [k,n] of Object.entries(r.items)){const v=proteinPer100[k];if(v===undefined)continue;s+=perPieceKcal.has(k)?v*n:v*n/100;}return Math.round(s);}
