import {normalize,packageMeasure} from './lib/domain.js';
import {ingredients} from './recipes.js';

// Deliberately narrow: unknown food, processed meals, pet food and ambiguous sizes
// never become a priced recipe ingredient. Source unit fields are not sale bases.
const rules={
 oats:[/\bovsene pahuljice\b/,/cokol|voc|mix|mesav/],
 rice:[/\bpirinac\b/,/dehran|kas|gotov|terijaki|pilet|mlek|sos|galet|nudl/],
 pasta:[/\btestenina\b/,/punjen|gotov|sos|lazanj|svez|spana|integral|paradajz|cili|bosilj|vrganj|sargarep|tricolor|sa jaj|jajim|jajcan|jajcen|jajc/],
 bread:[/\bhleb\b/,/prez|mrv|beli luk|punjen|slatk|suv|tostiran|pita|kaj|brasno|mix |seme|semen|protein|prote|fitnes|energ|snaga|tonus|trikst|bez glut|glute|dijet|chie|bakin|mestemacher|enerdz|hrskav|deus|kreker|dvopek|mesni|brusket|bruschett|brios|sa belim|mlecn|mleko|puter|maslac|jogurt/],
 lentils:[/\bsocivo\b/,/bonduelle|gustona|fusili|protein|\bdip\b|ribella|nam\b|400g garden|gotov|supa|sos|brasno|konz|kuvan|tegl|limenk|pasta|testen|cips|salat|namaz|pire/],
 potato:[/\bkrompir\b/,/pire|zacin|pomfrit|cips|smrzn|pecen|past|njok|obrok|pita|krisk|mini|tex|smrz|start|batat|slatk|frikom|polu|wedges|steak|slices|pancake|homestyle|uvijac|kocka|cicok/],
 carrot:[/\bsargarepa\b/,/sok|kas|salat|mesav|zamrz|smrzn|rezan|grasak|graš|pouch|frikom|mesav|smrz|zelen|celer|marinir|parisian/],
 onion:[/\b(?:crni luk|luk crni|crveni luk|luk crveni|luk ljubicast\w*)\b/,/prah|granul|sus|przen|zacin|naliv|marin|\bmar\b|kolut|smrz|kock|veza|mladi|dinstan|seckan|sirc|chips|cips|majonez/],
 tomato:[/\bparadajz\b/,/sos|sok|pas|pelat|seckan|sus|konz|supa|pire|pure|namaz|kuvan|tomatino|oljust|drobljen|nudle|skus|harin|perec|gauda|sit |sir|pringl|polpa|pulpa|komadi|cubett|koncentr|kecap|ketchup|limenk|hleb|pavlak|origano|mutti|cherry|ceri|seri|kumato|pikadil|daterin|campari|kampari|grapolo|bumbolin|sunstream|harmony|slatki|mojito|cirio/],
 pepper:[/\bpaprika\b/,/pavlac|pavlak|mleven|tucan|ljut|zacin|ajvar|pecen|punjen|filet|kis|tegla|sos|sus|mix|mesav|cips|maslin|preliv|krastav|slatk|cer[ij]|sir|pringl|hrust|mirod|nudle|belolucen|cepkan|aleva|dimlj|kotanyi|sudzuk|suv|naliv|komad|gril|\bpec\b|secen|jalapen|cili|chil|peglan|baren|urd|rezan|smrz|moc prirode/],
 cabbage:[/\bkupus\b/,/kis|riban|salat|sarma|papric|kinesk|crven|secen|opran/],
 apple:[/\bjabuk[ae]\b/,/sok|kas|pire|sirce|cips|sus|kompot|strudl|caj|nektar|dzem|pouch|rolnic|palacin|miks|mix|pite|karam|palac|salat|pita|pitic|kaki|smrzn|cimet/],
 pear:[/\bkrusk[ae]\b/,/sok|nektar|dzem|dzemi|jogurt|cokol|sus|kompot|caj|sirup|voc|mix|mesav|keks|bombon|sladoled|napit|kandir|konz|liker|rakij|viljamov|pire|kasic|pita|strudl|marmel|krem|preliv|aroma|tegl|limenk|smrzn|zamrz|liofil|chips|cips|kolut|komadi|kocka|kompot|pouch|smoothie|vino|pivo|kafa|torta|mus\b|puding|sapun|det|osvez|limunad|gazir|kasa|musli|zitaric|ovsen|suv|cedevit|deh|kand|biskvit|napolitank|cream|roll|bambi|waltz|wafl|vafl|cokolad|zitromac|seeberger/],
 orange:[/\bpomorandz[ae]\b/,/sok|nektar|dzem|dzemi|jogurt|cokol|sus|kompot|caj|sirup|voc|mix|mesav|keks|bombon|sladoled|napit|kandir|konz|liker|rakij|viljamov|pire|kasic|pita|strudl|marmel|krem|preliv|aroma|tegl|limenk|smrzn|zamrz|liofil|chips|cips|kolut|komadi|kocka|kompot|pouch|smoothie|vino|pivo|kafa|torta|mus\b|puding|sapun|det|osvez|limunad|gazir|kasa|musli|zitaric|ovsen|suv|cedevit|deh|kand|biskvit|napolitank|cream|roll|bambi|waltz|wafl|vafl|cokolad|zitromac|seeberger/],
 mandarin:[/\bmandarin[ae]\b/,/sok|nektar|dzem|dzemi|jogurt|cokol|sus|kompot|caj|sirup|voc|mix|mesav|keks|bombon|sladoled|napit|kandir|konz|liker|rakij|viljamov|pire|kasic|pita|strudl|marmel|krem|preliv|aroma|tegl|limenk|smrzn|zamrz|liofil|chips|cips|kolut|komadi|kocka|kompot|pouch|smoothie|vino|pivo|kafa|torta|mus\b|puding|sapun|det|osvez|limunad|gazir|kasa|musli|zitaric|ovsen|suv|cedevit|deh|kand|biskvit|napolitank|cream|roll|bambi|waltz|wafl|vafl|cokolad|zitromac|seeberger/],
 kiwi:[/\bkivi\b/,/sok|nektar|dzem|dzemi|jogurt|cokol|sus|kompot|caj|sirup|voc|mix|mesav|keks|bombon|sladoled|napit|kandir|konz|liker|rakij|viljamov|pire|kasic|pita|strudl|marmel|krem|preliv|aroma|tegl|limenk|smrzn|zamrz|liofil|chips|cips|kolut|komadi|kocka|kompot|pouch|smoothie|vino|pivo|kafa|torta|mus\b|puding|sapun|det|osvez|limunad|gazir|kasa|musli|zitaric|ovsen|suv|cedevit|deh|kand|biskvit|napolitank|cream|roll|bambi|waltz|wafl|vafl|cokolad|zitromac|seeberger/],
 grapes:[/\bgrozdj[ae]\b/,/sok|nektar|dzem|dzemi|jogurt|cokol|sus|kompot|caj|sirup|voc|mix|mesav|keks|bombon|sladoled|napit|kandir|konz|liker|rakij|viljamov|pire|kasic|pita|strudl|marmel|krem|preliv|aroma|tegl|limenk|smrzn|zamrz|liofil|chips|cips|kolut|komadi|kocka|kompot|pouch|smoothie|vino|pivo|kafa|torta|mus\b|puding|sapun|det|osvez|limunad|gazir|kasa|musli|zitaric|ovsen|suv|cedevit|deh|kand|biskvit|napolitank|cream|roll|bambi|waltz|wafl|vafl|cokolad|zitromac|seeberger/],
 eggplant:[/\b(?:plav\w* patlidzan|kinesk\w* patlidzan)\b/,/grilov|pecen|ajvar|namaz|kis|tegl|konz|smrzn|marin|mini|pire|sos|punjen/],
 banana:[/\bbanan[ae]\b/,/sok|kas|pire|cips|sus|cokol|keks|jogurt|puding|mlek|nektar|vafl|ukus|protein|top|grask|shallot|luk|kolut|przen|zitaric|alpro|platano/],
 mushroom:[/\bsampinjon\w*\b/,/marin|konz|seckan|sos|supa|pica|testen|sir|sirom|tegl|doy|dojpak|libero|\bbf\b|alloro|siti|elite|benlian|mikado|\baro\b|chef/],
 mince:[/\bmleven\w* (?:svinjsk\w* |junec\w* )?meso\b|\bmeso mleven\w*|\b(?:svinjsk\w*|junec\w*) mleven\w* meso\b/,/pilec|curec|karabat|dodatak|zacin|organsk|telec|mangulic|cevap|pljesk/],
 pork:[/\bsvinj\w* (?:but|plecka|vrat|kare|meso za gulas)\b|\bsv meso za gulas\b/,/dim|suv|narezak|marin|koz|kostim|slanin|rebar|susenj|barbecue|carnex|boranij|grasak|polupriprem|butcher|podlakt|kolen|butkic|\bfile\b/],
 beef:[/\b(?:junec\w*|juneci|juneca|jun) (?:meso za gulas|kockice za gulas|plecka|snicl\w*|rozbratn\w*)\b|\bmeso za gulas junec\w*/,/dimlj|organsk|wagyu|narez|pasteta|supa|kost|jetra|srce|skemb|brizl|rebr|grudi|trbusin|kobas|salam|prsut|pljesk|cevap|mleven|rostilj|hrana|biftek|bift\b|odlezal|zrenj|rezerv/],
 cevapi:[/\bcevap\w*\b/,/zacin|dodatak|smesa|pilec|jagnjec|protein|rolovan|pancet|slanin|pikant|lepinj|gotov|pecen/],
 pljeskavica:[/\bpljeskavic\w*\b/,/zacin|dodatak|riblj|\briba\b|\brib\b|povrc|veggie|pilec|pileca|protein|gurman|lepinj|gotov|pecen|cevap/],
 grillSausage:[/\bkobasic\w* (?:za rostilj|rostiljsk\w*|rostilj|domaca)\b|\b(?:rostilj|rostiljsk\w*) kobasic\w*/,/dimlj|\bsir\b|pilec|ljut|slaninsk|cajn|suv|kulen|famis/],
 bacon:[/\bslanin\w*\b/,/cips|flips|kubeti|dvopek|majonez|kreker|brusket|djevrek|rolls|testo|dodatak|pasulj|narezak|sa slaninom|kobasic|ukus|grill|piccante|rolovan|marin|chips|baren|koz|kost|omotu|okrajc|rostilj|obradjen|suvl/],
 fish:[/\boslic\w*\b/,/pastet|patelin|ulj|panir|a la|bakalar|riblj|pljeskav|proizvod/],
 tuna:[/\btunjevin\w*\b|\btuna\b/,/salat|pastet|pate|mack|hrana|steak|odresc|grasak|pasulj|leb|kukuruz|povrc|tomato|meks|ital|balkan|medit|dalmat|kecap|prot|namaz|\bsal\b|kuskus|kukur|mexico|snicl/],
 sauerkraut:[/\bkisel\w* kupus\b|\bkupus kisel\w*\b/,/salat|rolnic|sarma|sok/],
 chicken:[/\bpilec\w* (?:mini )?file\b/,/marin|dim|pohov|panir|gotov|sos|salat|sunka|prsa|crevu|kulen|sunk|vir|nachos|rolovan|sous|kuvan/],
 egg:[/\bjaja\b/,/cokol|testen|prah|prepel|boj/],
 milk:[/\bmleko\b/,/kiselo|cokol|kokos|soj|badem|ovas|ovs|pirinc|kafu|prah|kondenz|mac|telo|body|dove|soy|alpro|odoj|beb|hipp|nan|aptamil|coko|pavlod|derm|kozic|maska|aquav|eco spf|sunc|posle|nakon|kosil|baby|vit |pumpa|becut|set /],
 yogurt:[/\bjogurt\b/,/voc|jagod|cokol|sumsk|soja|napitak|ayran|duo|dez|visnj|breskv|malin|karam|van|protein|tzatz|med|ovsen|prot|pouch|dodoni|zott|badem|pistac|kajsij|biskv|unikat|divine|malag|proactive|vita pro|probio|gulon|taros|obrok|zitar|lesnik|tecni/],
 cheese:[/\b(?:beli sir|sir beli|feta|sir feta)\b/,/biljn|namaz|pita|roll|spanac|kroket|savijac|burek|gibanic|testo|kihi|smrznut|zamrz/],
 oil:[/\bsuncokretovo ulje\b/,/mesavin/],
 salt:[/^(?:(?:morska|kuhinjska|jodirana|sitna|krupna|himalajska|tuzlanska) )*(?:so|soli)\b/,/kupk|masin|sud|zacin|mesav|solja|dezodor|somat|henkel|stoc|kalij|finish|masin|sudomas|tablet|kupk/],
 flour:[/\bbrasno\b/,/kukuruz|heljd|ovsen|raz|integral|grah|\bint\b|pizz|kolac|keks|mesav|smes|palent|pecivo|pekar|tost|soj|badem|kokos|pirin|kvas|prah za|bio|sprem|puding|krem|pistac|orah|lesnik|projin|pros|bezglut|bez glut|bundev|lanen|jecm|spel|polb|protein|schar|mix|free from|farina|torte|crno|kukur|integ/],
 buckwheat:[/\bheljda\b/,/palent|kukur|brasn|pahulj|kolac|keks|napitak|mesav|smes|instant|kasa za|kas|kore|gibanic|med|spagete|tester|makar|prziv|kolut|cajn|bezglut/],
 beans:[/\bpasulj\b/,/cili|\bsa\b|kobas|sunk|slanin|konz|kuvan|bonduelle|tegla|gotov|salat|supa|sos|pastet|pelat|\dx\d|\bx\d|kom\b|pasta|zacin|smrzn|posn|prebran|mix|texas|alu|tegl|sa |garden good|podravk|gustona|giana|globus|kiselis|baked|borlotti|cannel|kidney|\bkon\b|^400g (?:aro|mc|pasulj)/],
 zucchini:[/\btikvic\w*\b/,/tikves|vino|sok|kis|konz|sus|mesav|smrzn|zamrz|kuvan|pire|sos|mini|grilov|pohovan|cvet|secen|rezan|kroket|nun/],
 spinach:[/\bspanac\b/,/briket|smrzn|zamrz|kuvan|pire|sos|pelat|supa|kremast|pita|tost|baby|rolnic|roll|kasic|testen|sir|kas|doub|tortel|rikot|njok/],
 sourCream:[/\b(?:kisela )?pavlaka\b/,/slatk|za kuvanj|za kolac|sprej|uht|biljn|veget|sos|namaz|kreme|soja|kokos|dezert\w*|tort|slag|sladoled|krastav|mirod|maslin|paradaj|parad|pire|meso|luk|kafu|ukus|pecur|20x|x10/],
 cucumber:[/\bkrastav\w*\b/,/kis\w*|sirc|mariniran|konz|sos|salat|sok|kutij|korn|6-9|6 9|mar|amfis|cerio|dijam|podrav|umk|pik|kis|sir|krastavci|pavlak|med/],
 // Ready-to-eat cold cuts for sandwiches: ham, salami, sliced sausage. Raw or
 // grilling sausages, frankfurters, pâté, pizza toppings and biscuits stay out.
 sausage:[/\b(?:salam[ae]|sunk\w*|parizer|parisk\w* kobasic\w*|mortadel\w*|posebn\w* (?:kobasic\w*|kob\b|salam\w*)|alpsk\w* kobasic\w*|pilec\w* kobasic\w*|curec\w* (?:posebn\w* )?(?:kobasic\w*|kob\b)|cajn\w* (?:kobasic\w*|kob\b)|budimsk\w* kobasic\w*|dimljen\w* pecenic\w*|pecenic\w*|mesni narezak|narezak mesni)\b/,/namaz|pastet|pizz|pica|salamur|testen|dodatak|virsl|hrenov|svez|rostilj|gril|sremsk|domac|sudzuk|kulen|krvav|bel\w* kobasic|kolut|pecivo|keks|vafel|kroket|burek|pita|sendvic|tost|kroasan|pogac|kifl|rolnic|salat|grisin|sa povrc|sir\b|okrajc|vegan|veggie|biljn|sojin|smrzn|zamrz|medaljon|\bsa \w*\s?sunk|pas\b|pse|mack|hrana|flips|cips|carobnj|grick/],
 butter:[/\bmaslac\b|\bputer\b/,/bundev|lesnik|orah|namaz|biljn|margarin|kakao|kreme|kolac|sprej|kroasan|keks|bombon|cokolad|slan|bademov|susamov|kokos|kokic|kifl|bakl|baget|hrust|micro|herb|peciv|marg|zacin|biber|tartuf|limun|malin|vanil|parmez|klement|estrag|mors|cimet|pistac|lesnik|bundev|sol|bel luk|slan|mekan|badem|suncokret|kikiri|kikirk|indijsk/]
};
const forbidden=/\b(?:hrana|mack|ps[aei]|dog|cat|sapun|sampon|krema|kupka|posuda|solja|igracka|zacinska|seme|keks|kekse|smoothie|smuti|kakao|kikirik\w*|kiselis|so tasty|boom box|namaz|tortilj\w*|konzerv|mesano|smesa|dezert\w*|bombon|kolac|pauc|krem|sladoled|sok|napitak|pudin|gotov|sos|spf\w*|nivea|derm\w*|pavlod\w*|kos[aeu]\w*|coko|choco|cips|chips|kroket\w*|vafl\w*|losion|gel|deo|kupanj\w*|tus|zubn\w*|glade|boj[ae]|kos[ae]|sunc[ae]|sun|pran\w*|sredst\w*|kasic\w*|hipp|juvitana|nutrino|pringles)\b/;
// Fresh produce sold by weight: the feed's own unit «kg» is the sale basis.
const loose=new Set(['potato','carrot','onion','tomato','pepper','cabbage','apple','banana','pear','orange','mandarin','kiwi','grapes','eggplant','zucchini','cucumber','mushroom','pork','beef','fish','sauerkraut','cevapi','pljeskavica','bacon','grillSausage','sausage']);
export function classify(offer){
 // «Mešano mleveno meso» is ordinary mixed mince, not a mixed product.
 const n=normalize(offer.name).replace(/\bmesano (mleven\w* meso)\b/,'$1');
 if(/-\d+\s*kom\b/i.test(offer.name))return null; // wholesale pallet rows
 if(forbidden.test(n)||/\b(?:cca|ca|rinfuz|rinfuza|dzak)\b/.test(n))return null;
 for(const [key,[include,exclude]] of Object.entries(rules)){
  if(!include.test(n)||exclude.test(n))continue;
  // «Pečenica» is also a raw cut at the butcher's: only smoked, dried or sliced counts as cold cuts.
  if(key==='sausage'&&/pecenic/.test(n)&&(!/dimlj|suv|slajs|narez|omot|delik|kamper|atm|zast/.test(n)||/\bjun|\bbut\b|b\/k|bez kost|bela pecenic/.test(n)))continue;
  // Fresh cucumbers are sold by the kilo; jars of pickles come in 680 g or 4 kg packs.
  if(key==='cucumber'&&packageMeasure(offer.name)&&!/\bbio\b|snack/.test(n))continue;
  let measure=packageMeasure(offer.name),byWeight=false;
  if(!measure&&loose.has(key)&&normalize(offer.unit||'')==='kg'&&!/\b(?:kom|komad|komada|veza|vezica|pak|pakovanje)\b/.test(n)&&!/\d/.test(n.replace(/\b(?:i|1|ii)\b/g,''))){measure={kind:'weight',amount:1000};byWeight=true;}
  if(key==='egg'){
   const counts=[...String(offer.name).matchAll(/\b(\d{1,2})\s*(?:kom(?:ada)?\b|\/\s*1\b)/gi)].map(m=>+m[1]);
   if(!counts.length||counts.some(c=>c!==counts[0])||counts[0]>60)return null;
   measure={kind:'pieces',amount:counts[0]};
  }
  const kind=ingredients[key].unit==='г'?'weight':ingredients[key].unit==='мл'?'volume':'pieces';
  if(!measure||measure.kind!==kind)return null;
  // Reject very small sachets, seasoning quantities and implausible packages.
  if(kind==='weight'&&(measure.amount<(key==='salt'?100:key==='tuna'?140:key==='sausage'?90:150)||measure.amount>10000))return null;
  if(kind==='volume'&&(measure.amount<200||measure.amount>5000))return null;
  // A per-kg cold-cut price below 400 RSD is a pack price filed under «kg».
  if(byWeight&&key==='sausage'&&Number.isFinite(offer.regular)&&offer.regular<40000)return null;
  return byWeight?{ingredient:key,amount:1000,loose:true}:{ingredient:key,amount:measure.amount};
 }
 return null;
}
export function catalogRows(offers,source){
 return offers.flatMap(o=>{
  const match=classify(o);if(!match)return [];
  return [{...match,source:source.alias,store:source.name,format:o.format,name:o.name,regular:o.regular,discount:o.discount,begin:o.begin,end:o.end,date:o.date}];
 });
}
// Some price lists give the price per kg next to a big pack («5KG carrots — 55 RSD»,
// «5KG white cheese — 650 RSD»). Such a row is far cheaper per kg than anything
// else of the same product: drop rows below 25 % of the cheaper-quarter price.
export function dropImplausible(rows,share=0.25){
 const by={};for(const r of rows)if(r.amount>0&&r.regular>0)(by[r.ingredient]||=[]).push(r.regular/r.amount);
 const floor={};for(const [k,list] of Object.entries(by)){if(list.length<8)continue;list.sort((a,b)=>a-b);floor[k]=list[Math.floor((list.length-1)/4)]*share;}
 return rows.filter(r=>!(floor[r.ingredient]&&r.regular/r.amount<floor[r.ingredient]));
}
// Each store's new prices are checked against its own last published prices before they
// replace them. A feed that changed shape (a column moved, prices in another unit, a
// truncated file) moves the same products by large, one-sided amounts. Only the regular
// price is compared, so a promotion never counts as a change; the comparison is per unit
// (price ÷ amount), so a pack size change at the same price per unit is not a change.
const productKey=r=>r.format+'|'+normalize(r.name);
export function plausibleSource(rows,previous,{minPrevious=8,minCoverage=0.5,medianRange=[0.6,1.6],bigShare=0.1,big=3}={}){
 if(previous.length<minPrevious)return {ok:true,reason:'too few published prices to compare'};
 const before=new Map();for(const o of previous)if(!before.has(productKey(o)))before.set(productKey(o),o);
 const ratios=[];
 for(const r of rows){
  const o=before.get(productKey(r));
  if(o&&r.amount>0&&o.amount>0&&r.regular>0&&o.regular>0)ratios.push((r.regular/r.amount)/(o.regular/o.amount));
 }
 const coverage=ratios.length/before.size;
 if(coverage<minCoverage)return {ok:false,reason:`only ${Math.round(coverage*100)} % of the published products are in the new list`};
 const sorted=[...ratios].sort((a,b)=>a-b),n=sorted.length;
 const median=n%2?sorted[(n-1)/2]:(sorted[n/2-1]+sorted[n/2])/2;
 if(median<medianRange[0]||median>medianRange[1])return {ok:false,reason:`typical price moved ×${median.toFixed(2)}, outside ×${medianRange[0]}–×${medianRange[1]}`};
 const moved=ratios.filter(x=>x>big||x<1/big).length;
 if(moved/n>bigShare)return {ok:false,reason:`${moved} of ${n} products changed more than ${big}× at once`};
 return {ok:true,reason:'ok'};
}
// The catalog to publish. A store whose new prices pass the check is replaced. A store that
// failed to download, or failed the check, keeps its last published rows; the app hides rows
// two days after their date, so a store cannot stay wrong for long.
export function publishedCatalog(snapshot,previous){
 const priorOffers=previous?.offers||[],priorSources=previous?.sources||[];
 const rows=dropImplausible(snapshot.sources.flatMap(s=>catalogRows(s.offers,s.source)));
 const offers=[],sources=[],held=[];
 for(const s of snapshot.sources){
  const alias=s.source.alias,mine=rows.filter(r=>r.source===alias);
  const old=priorSources.find(p=>p.alias===alias);
  if(old && old.date>s.date){
   held.push({source:alias,reason:'older than published price list'});
   continue;
  }
  const check=plausibleSource(mine,priorOffers.filter(o=>o.source===alias));
  if(!check.ok){held.push({source:alias,reason:check.reason});continue;}
  offers.push(...mine);
  sources.push({alias,name:s.source.name,date:s.date,count:mine.length,url:`https://data.gov.rs/sr/datasets/${s.source.id}/`});
 }
 const keep=new Set([...(snapshot.skipped||[]),...held.map(h=>h.source),...(snapshot.failures||[]).map(f=>f.source)]);
 offers.push(...priorOffers.filter(o=>keep.has(o.source)));
 sources.push(...priorSources.filter(s=>keep.has(s.alias)));
 const failures=[...(snapshot.failures||[]),...held.map(h=>({source:h.source,reason:'implausible: '+h.reason}))];
 return {offers,sources,failures,held};
}
