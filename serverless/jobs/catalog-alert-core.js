// Only the fixed owner receives operational notifications; no user mailing list.
const OWNER_ID=340780041,DAY=24*3600*1000;
export async function notifyCatalog({db,api,report,now=Date.now()}){
 if(typeof report?.ok!=='boolean'||!/^[a-f0-9]{64}$/.test(report.fingerprint)||typeof report.text!=='string'||report.text.length>3500)throw Error('Invalid catalog report');
 await db.run('CREATE TABLE IF NOT EXISTS mp_catalog_watch(id INTEGER PRIMARY KEY, fingerprint TEXT NOT NULL, ok INTEGER NOT NULL, sent INTEGER NOT NULL)',{});
 const old=await db.get('SELECT fingerprint,ok,sent FROM mp_catalog_watch WHERE id=1',{});
 const changed=!old||old.fingerprint!==report.fingerprint||Boolean(old.ok)!==report.ok;
 const due=changed||(!report.ok&&now-old.sent>=DAY);
 if(!due)return {sent:false,healthy:report.ok};
 const prefix=!old&&report.ok?'Контроль цен включён.\n':report.ok?'Обновление цен восстановлено.\n':'';
 await api.sendMessage({chat_id:OWNER_ID,text:prefix+report.text+'\n\nhttps://github.com/AngryVirus/serbia-meal-planner/actions',link_preview_options:{is_disabled:true}});
 await db.run('INSERT INTO mp_catalog_watch(id,fingerprint,ok,sent) VALUES(1,:fingerprint,:ok,:sent) ON CONFLICT(id) DO UPDATE SET fingerprint=excluded.fingerprint,ok=excluded.ok,sent=excluded.sent',{':fingerprint':report.fingerprint,':ok':report.ok?1:0,':sent':now});
 return {sent:true,healthy:report.ok};
}
