// Approximate energy of raw ingredients: kcal per 100 g / 100 ml, eggs per piece.
// A guide for comparing dishes, not a medical calculation.
export const kcalPer100={flour:364,buckwheat:343,beans:333,zucchini:17,spinach:23,sourCream:193,sausage:300,cucumber:15,butter:717,oats:370,rice:345,pasta:350,bread:250,lentils:330,potato:77,carrot:41,onion:40,tomato:18,pepper:26,cabbage:27,apple:52,banana:89,mushroom:22,chicken:113,mince:250,pork:200,beef:190,cevapi:260,pljeskavica:260,grillSausage:290,bacon:400,fish:85,tuna:190,sauerkraut:20,egg:70,milk:60,yogurt:61,cheese:250,oil:820,salt:0};
export const perPieceKcal=new Set(['egg']);
export function recipeKcal(r){let s=0;for(const [k,n] of Object.entries(r.items)){const v=kcalPer100[k];if(v===undefined)continue;s+=perPieceKcal.has(k)?v*n:v*n/100;}return Math.round(s/5)*5;}
