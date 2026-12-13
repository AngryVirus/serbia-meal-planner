import {db,api} from 'sdk';
import {notifyCatalog} from '../lib/catalog-alert-core.js';
export default async function(input,ctx){
 if(ctx?.ownerRun!==true)throw Error('Owner run required');
 return notifyCatalog({db,api,report:input});
}
