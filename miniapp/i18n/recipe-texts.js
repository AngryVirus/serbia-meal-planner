// All recipe texts by language, merged from the per-source files. Each entry: id -> {sr:[name, steps], en:[name, steps]}.
import main from './recipes-main.js';
import meat from './recipes-meat.js';
import fresh from './recipes-fresh.js';
import extra from './recipes-extra.js';
import batch2 from './recipes-batch-2.js';
import batch3 from './recipes-batch-3.js';
import batch4 from './recipes-batch-4.js';
import batch5 from './recipes-batch-5.js';
import batch6 from './recipes-batch-6.js';
import more from './recipes-more.js';
import snacks from './snacks.js';

export const RECIPE_TEXT=Object.assign({},main,meat,fresh,extra,batch2,batch3,batch4,batch5,batch6,more,snacks);