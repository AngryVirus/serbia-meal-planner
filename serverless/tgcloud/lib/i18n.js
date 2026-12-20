// Interface languages of the bot: Russian (default), Serbian (Latin script) and English.
// The language follows the Telegram app language of the person (from.language_code).
// Texts for the owner stay in Russian: the owner is the only person who reads them.
export const LANGS = ['ru', 'sr', 'en'];

export function langOf(code) {
  const c = typeof code === 'string' ? code.toLowerCase() : '';
  if (c.startsWith('sr') || c.startsWith('bs') || c.startsWith('hr')) return 'sr';
  if (c.startsWith('en')) return 'en';
  return 'ru';
}

// t(lang, S.key, { name: value }) — {name} placeholders are replaced; missing languages fall back to Russian.
export function t(lang, entry, vars = {}) {
  const text = entry[lang] ?? entry.ru;
  return text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

export const S = {
  help: {
    ru: [
      '<b>Как пользоваться</b>', '',
      '1. Нажмите «🍽 Меню на неделю» внизу экрана.',
      '2. Ответьте на несколько вопросов: бюджет, сколько вас, что вы не едите, в каких магазинах покупаете.',
      '3. Получите меню на 7 дней с рецептами и ценой каждого блюда.', '',
      'Нажмите на блюдо, чтобы открыть рецепт. Не нравится блюдо — нажмите «Заменить». Сердечко добавляет блюдо в избранное: такие блюда будут попадаться чаще. Ответы можно поменять кнопкой «Настройки».', '',
      'Список покупок можно отправить сюда, в чат: нажимайте на продукт, когда положили его в корзину.', '',
      'Цены берутся из открытых прайсов магазинов Сербии и обновляются каждый день. Цена в магазине может немного отличаться.', '',
      '«🔔 Напоминание» — раз в неделю напомню собрать новое меню.', '',
      'Что хранится о вас и как удалить свои данные — /privacy.', '',
      'Вопрос по оплате звёздами — /paysupport.',
    ].join('\n'),
    sr: [
      '<b>Kako se koristi</b>', '',
      '1. Pritisnite „🍽 Jelovnik za nedelju“ na dnu ekrana.',
      '2. Odgovorite na nekoliko pitanja: budžet, koliko vas je, šta ne jedete, u kojim prodavnicama kupujete.',
      '3. Dobićete jelovnik za 7 dana sa receptima i cenom svakog jela.', '',
      'Pritisnite jelo da biste otvorili recept. Ako vam jelo ne odgovara, pritisnite „Zameni“. Srce dodaje jelo u omiljena: takva jela će se češće pojavljivati. Odgovore možete promeniti dugmetom „Podešavanja“.', '',
      'Spisak za kupovinu možete poslati ovde, u četu: pritisnite proizvod kada ga stavite u korpu.', '',
      'Cene su iz javnih cenovnika prodavnica u Srbiji i ažuriraju se svakog dana. Cena u prodavnici može se malo razlikovati.', '',
      '„🔔 Podsetnik“ — jednom nedeljno ću vas podsetiti da sastavite novi jelovnik.', '',
      'Šta se čuva o vama i kako obrisati svoje podatke — /privacy.', '',
      'Pitanje o plaćanju zvezdama — /paysupport.',
    ].join('\n'),
    en: [
      '<b>How to use</b>', '',
      '1. Tap “🍽 Weekly menu” at the bottom of the screen.',
      '2. Answer a few questions: budget, how many people, what you do not eat, which shops you buy from.',
      '3. Get a 7-day menu with recipes and the price of each dish.', '',
      'Tap a dish to open its recipe. Do not like a dish? Tap “Replace”. The heart adds a dish to favourites: those dishes come up more often. You can change your answers with the “Settings” button.', '',
      'You can send the shopping list here, in the chat: tap a product when you have put it in the basket.', '',
      'Prices come from open price lists of Serbian shops and are updated every day. The price in a shop may differ a little.', '',
      '“🔔 Reminder” — once a week I will remind you to make a new menu.', '',
      'What is stored about you and how to delete your data — /privacy.', '',
      'Question about payment with Stars — /paysupport.',
    ].join('\n'),
  },
  start: {
    ru: '<b>План питания на неделю</b>\n\nНажмите «🍽 Меню на неделю» внизу экрана: приложение составит меню из рецептов по ценам магазинов Сербии.\n\nКнопки внизу можно спрятать и снова открыть значком ⌘ справа от поля ввода.',
    sr: '<b>Plan ishrane za nedelju</b>\n\nPritisnite „🍽 Jelovnik za nedelju“ na dnu ekrana: aplikacija će sastaviti jelovnik od recepata po cenama prodavnica u Srbiji.\n\nDugmad na dnu možete sakriti i ponovo otvoriti znakom ⌘ desno od polja za unos.',
    en: '<b>Weekly meal plan</b>\n\nTap “🍽 Weekly menu” at the bottom of the screen: the app will build a menu from recipes with prices from Serbian shops.\n\nYou can hide the buttons at the bottom and open them again with the ⌘ icon to the right of the input field.',
  },
  btnMenu: { ru: '🍽 Меню на неделю', sr: '🍽 Jelovnik za nedelju', en: '🍽 Weekly menu' },
  btnRemind: { ru: '🔔 Напоминание', sr: '🔔 Podsetnik', en: '🔔 Reminder' },
  btnHelp: { ru: '❓ Как пользоваться', sr: '❓ Kako se koristi', en: '❓ How to use' },
  placeholder: { ru: 'Выберите кнопку ниже', sr: 'Izaberite dugme ispod', en: 'Choose a button below' },
  inlinePlan: { ru: '🍽 План питания на неделю', sr: '🍽 Plan ishrane za nedelju', en: '🍽 Weekly meal plan' },
  inlineOpen: { ru: '🍽 Открыть меню', sr: '🍽 Otvori jelovnik', en: '🍽 Open menu' },
  remindOn: {
    ru: '🔔 Напоминание включено: раз в неделю, по четвергам вечером, напомню собрать меню на новую неделю.',
    sr: '🔔 Podsetnik je uključen: jednom nedeljno, četvrtkom uveče, podsetiću vas da sastavite jelovnik za novu nedelju.',
    en: '🔔 Reminder is on: once a week, on Thursday evening, I will remind you to plan the menu for the new week.',
  },
  remindOff: {
    ru: '🔕 Напоминание выключено. Включите — и раз в неделю, по четвергам вечером, я напомню собрать меню по свежим ценам.',
    sr: '🔕 Podsetnik je isključen. Uključite ga — i jednom nedeljno, četvrtkom uveče, podsetiću vas da sastavite jelovnik po svežim cenama.',
    en: '🔕 Reminder is off. Turn it on — and once a week, on Thursday evening, I will remind you to plan the menu with fresh prices.',
  },
  remindBtnOn: { ru: '🔔 Напоминать раз в неделю', sr: '🔔 Podsećaj jednom nedeljno', en: '🔔 Remind me once a week' },
  remindBtnOff: { ru: '🔕 Не напоминать', sr: '🔕 Ne podsećaj me', en: '🔕 Do not remind me' },
  remindAckOn: { ru: 'Готово: напомню раз в неделю собрать новое меню.', sr: 'Gotovo: podsetiću vas jednom nedeljno da sastavite novi jelovnik.', en: 'Done: I will remind you once a week to make a new menu.' },
  remindAckOff: { ru: 'Напоминания выключены.', sr: 'Podsetnici su isključeni.', en: 'Reminders are off.' },
  remindTitle: { ru: '🛒 <b>Пора собрать меню на неделю</b>', sr: '🛒 <b>Vreme je da sastavite jelovnik za nedelju</b>', en: '🛒 <b>Time to plan the menu for the week</b>' },
  remindBody: {
    ru: 'Цены в магазинах обновились. Соберите меню на неделю: приложение подберёт блюда под ваш бюджет.',
    sr: 'Cene u prodavnicama su se promenile. Sastavite jelovnik za nedelju: aplikacija će izabrati jela prema vašem budžetu.',
    en: 'Prices in the shops have been updated. Make a menu for the week: the app will choose dishes for your budget.',
  },
  remindCollect: { ru: '🍽 Собрать меню', sr: '🍽 Sastavi jelovnik', en: '🍽 Make a menu' },
  listTitle: { ru: '🛒 <b>Список покупок</b>', sr: '🛒 <b>Spisak za kupovinu</b>', en: '🛒 <b>Shopping list</b>' },
  listHint: { ru: 'Нажимайте на продукт, когда положили его в корзину.', sr: 'Pritisnite proizvod kada ga stavite u korpu.', en: 'Tap a product when you have put it in the basket.' },
  listDone: { ru: 'Куплено: {done} из {total}', sr: 'Kupljeno: {done} od {total}', en: 'Bought: {done} of {total}' },
  listAll: { ru: ' — всё куплено! 🎉', sr: ' — sve je kupljeno! 🎉', en: ' — all bought! 🎉' },
  openMenuBtn: { ru: '🍽 Открыть меню', sr: '🍽 Otvori jelovnik', en: '🍽 Open menu' },
  unitPcs: { ru: 'шт.', sr: 'kom.', en: 'pcs' },
  unitG: { ru: 'г', sr: 'g', en: 'g' },
  unitMl: { ru: 'мл', sr: 'ml', en: 'ml' },
  unitKg: { ru: 'кг', sr: 'kg', en: 'kg' },
  unitL: { ru: 'л', sr: 'l', en: 'l' },
  little: { ru: 'немного', sr: 'malo', en: 'a little' },
  privacyText: {
    ru: [
      '<b>Ваши данные и конфиденциальность</b>', '',
      'Что хранит бот:',
      '• номер вашего аккаунта Telegram;',
      '• даты первого и последнего визита и число списков покупок, которые вы отправили в бот (без содержимого списков);',
      '• включено ли напоминание раз в неделю;',
      '• язык, на котором вы пользуетесь ботом (по языку Telegram);',
      '• если вы отключили рекламу за звёзды, — отметка об этом, запись об оплате и служебная запись о последнем счёте;',
      '• нажатия на ссылки в рассылках;',
      '• служебные записи: число ваших сообщений за последнюю минуту (очищается раз в неделю) и номера обработанных сообщений Telegram (7 дней), чтобы одно сообщение не обрабатывалось дважды;', '',
      'Чего бот не хранит: меню, рецепты, список покупок и настройки приложения. Они остаются в браузере вашего устройства, приложение не отправляет их на сервер. В этом боте текст ваших сообщений (кроме команд и кнопок) не сохраняется. Текст /paysupport передаётся владельцу в Telegram и в базе не остаётся.', '',
      'Сроки хранения: записи о нажатиях на ссылки хранятся 90 дней (после этого остаётся только общее число нажатий у рассылки). Служебные записи очищаются каждую неделю. Записи об оплатах хранятся для учёта и возвратов: возвращённые — 3 года после оплаты; оплата, за которую реклама отключена навсегда, — пока реклама отключена. Остальные данные хранятся, пока вы сами их не удалите.', '',
      'Владелец бота может присылать объявления и рекламу. Под рекламой есть кнопка «Отключить рекламу» за 50 ⭐ — навсегда.', '',
      'Удалить свои данные можно кнопкой ниже. Удаляется всё перечисленное выше, кроме записей об оплатах и отметки «реклама отключена», пока она оплачена.', '',
      'Вопросы по оплате и данным — /paysupport.',
    ].join('\n'),
    sr: [
      '<b>Vaši podaci i privatnost</b>', '',
      'Šta bot čuva:',
      '• broj vašeg Telegram naloga;',
      '• datume prve i poslednje posete i broj spiskova za kupovinu koje ste poslali botu (bez sadržaja spiskova);',
      '• da li je podsetnik jednom nedeljno uključen;',
      '• jezik na kojem koristite bot (prema jeziku Telegrama);',
      '• ako ste isključili reklame za zvezde — oznaku o tome, zapis o plaćanju i servisni zapis o poslednjem računu;',
      '• klikove na linkove u obaveštenjima;',
      '• servisne zapise: broj vaših poruka u poslednjem minutu (briše se jednom nedeljno) i brojeve obrađenih Telegram poruka (7 dana), da se jedna poruka ne obradi dvaput;', '',
      'Šta bot ne čuva: jelovnike, recepte, spisak za kupovinu i podešavanja aplikacije. Ostaju u pregledaču vašeg uređaja, aplikacija ih ne šalje na server. U ovom botu tekst vaših poruka (osim komandi i dugmadi) se ne čuva. Tekst /paysupport se prosleđuje vlasniku u Telegramu i ne ostaje u bazi.', '',
      'Rokovi čuvanja: zapisi o klikovima na linkove čuvaju se 90 dana (posle toga ostaje samo ukupan broj klikova za obaveštenje). Servisni zapisi se čiste svake nedelje. Zapisi o plaćanjima čuvaju se radi evidencije i povraćaja: vraćena plaćanja — 3 godine od plaćanja; plaćanje za trajno isključene reklame — dok su reklame isključene. Ostali podaci čuvaju se dok ih sami ne obrišete.', '',
      'Vlasnik bota može slati objave i reklame. Ispod reklame postoji dugme „Isključi reklame“ za 50 ⭐ — trajno.', '',
      'Svoje podatke možete obrisati dugmetom ispod. Briše se sve navedeno, osim zapisa o plaćanjima i oznake „reklame isključene“ dok je plaćena.', '',
      'Pitanja o plaćanju i podacima — /paysupport.',
    ].join('\n'),
    en: [
      '<b>Your data and privacy</b>', '',
      'What the bot stores:',
      '• your Telegram account number;',
      '• the dates of your first and last visit and the number of shopping lists you sent to the bot (not the content of the lists);',
      '• whether the weekly reminder is on;',
      '• the language you use the bot in (from your Telegram language);',
      '• if you turned off ads for Stars — a mark about it, the payment record and a service record of the last invoice;',
      '• clicks on links in broadcasts;',
      '• service records: the number of your messages in the last minute (cleared every week) and the numbers of processed Telegram messages (7 days), so that one message is not processed twice;', '',
      'What the bot does not store: menus, recipes, shopping lists and app settings. They stay in the browser of your device; the app does not send them to the server. In this bot the text of your messages (except commands and buttons) is not kept. The text of /paysupport is passed to the owner in Telegram and is not kept in the database.', '',
      'Retention: records of link clicks are kept for 90 days (after that only the total number of clicks of a broadcast remains). Service records are cleared every week. Payment records are kept for accounting and refunds: refunded ones — 3 years after the payment; a payment for “no ads” forever — while ads stay off. Other data is kept until you delete it yourself.', '',
      'The owner of the bot may send announcements and ads. Under an ad there is a button “Turn off ads” for 50 ⭐ — forever.', '',
      'You can delete your data with the button below. Everything listed above is deleted, except payment records and the “ads off” mark while it is paid.', '',
      'Questions about payment and data — /paysupport.',
    ].join('\n'),
  },
  eraseQuestion: {
    ru: [
      '<b>Удалить ваши данные?</b>', '',
      'Будут удалены: напоминание, даты визитов и число списков, отметки о нажатиях на ссылки в рассылках, язык и служебная запись о счёте за рекламу.', '',
      'Записи об оплатах и оплаченная отметка «реклама отключена» останутся. Отменить удаление будет нельзя.',
    ].join('\n'),
    sr: [
      '<b>Obrisati vaše podatke?</b>', '',
      'Biće obrisani: podsetnik, datumi poseta i broj spiskova, oznake klikova na linkove u obaveštenjima, jezik i servisni zapis o računu za reklame.', '',
      'Zapisi o plaćanjima i plaćena oznaka „reklame isključene“ ostaju. Brisanje se ne može poništiti.',
    ].join('\n'),
    en: [
      '<b>Delete your data?</b>', '',
      'Will be deleted: the reminder, visit dates and the number of lists, marks of clicks on links in broadcasts, the language and the service record of the ads invoice.', '',
      'Payment records and the paid “ads off” mark will remain. Deletion cannot be undone.',
    ].join('\n'),
  },
  eraseYes: { ru: '🗑 Да, удалить мои данные', sr: '🗑 Da, obriši moje podatke', en: '🗑 Yes, delete my data' },
  eraseNo: { ru: 'Нет, оставить', sr: 'Ne, ostavi', en: 'No, keep them' },
  eraseAsk: { ru: '🗑 Удалить мои данные', sr: '🗑 Obriši moje podatke', en: '🗑 Delete my data' },
  eraseNone: { ru: 'Хорошо, ничего не удалено.', sr: 'U redu, ništa nije obrisano.', en: 'OK, nothing was deleted.' },
  eraseStale: { ru: 'Это подтверждение уже недействительно. Чтобы удалить данные, начните заново: /privacy.', sr: 'Ova potvrda više nije važeća. Da biste obrisali podatke, počnite ponovo: /privacy.', en: 'This confirmation is no longer valid. To delete your data, start again: /privacy.' },
  eraseDone: {
    ru: '✅ Готово: ваши данные удалены, напоминание выключено.\n\nЗаписи об оплатах, если они были, сохраняются для учёта — подробнее: /privacy.',
    sr: '✅ Gotovo: vaši podaci su obrisani, podsetnik je isključen.\n\nZapisi o plaćanjima, ako ih ima, čuvaju se radi evidencije — više: /privacy.',
    en: '✅ Done: your data is deleted, the reminder is off.\n\nPayment records, if there were any, are kept for accounting — more: /privacy.',
  },
  eraseFail: { ru: 'Не получилось удалить данные. Попробуйте позже или напишите /paysupport.', sr: 'Podaci nisu obrisani. Pokušajte kasnije ili napišite /paysupport.', en: 'Could not delete the data. Try again later or write /paysupport.' },
  planText: {
    ru: '<b>План питания на неделю</b>\n\nНажмите «🍽 Меню на неделю» внизу экрана: приложение составит меню из рецептов по ценам магазинов Сербии.\n\nКнопки внизу можно спрятать и снова открыть значком ⌘ справа от поля ввода.',
    sr: '<b>Plan ishrane za nedelju</b>\n\nPritisnite „🍽 Jelovnik za nedelju“ na dnu ekrana: aplikacija će sastaviti jelovnik od recepata po cenama prodavnica u Srbiji.\n\nDugmad na dnu možete sakriti i ponovo otvoriti znakom ⌘ desno od polja za unos.',
    en: '<b>Weekly meal plan</b>\n\nTap “🍽 Weekly menu” at the bottom of the screen: the app will build a menu from recipes with prices from Serbian shops.\n\nYou can hide the buttons at the bottom and open them again with the ⌘ icon to the right of the input field.',
  },
  // Messages to people about payments and ads (owner messages stay in Russian).
  paysupportAsk: {
    ru: 'Вопрос по оплате? Напишите его одним сообщением после команды, например:\n\n/paysupport реклама всё равно приходит\n\nЕсли вы оплатили «без рекламы» и передумали, звёзды можно вернуть.',
    sr: 'Pitanje o plaćanju? Napišite ga jednom porukom posle komande, na primer:\n\n/paysupport reklama i dalje dolazi\n\nAko ste platili „bez reklama“ i predomislili se, zvezde se mogu vratiti.',
    en: 'A question about payment? Write it in one message after the command, for example:\n\n/paysupport ads still come\n\nIf you paid for “no ads” and changed your mind, the Stars can be refunded.',
  },
  paysupportSent: { ru: 'Передал ваш вопрос. Ответим здесь, в боте.', sr: 'Prosledio sam vaše pitanje. Odgovorićemo ovde, u botu.', en: 'I passed on your question. We will answer here, in the bot.' },
  noAdsTitle: { ru: 'Без рекламы', sr: 'Bez reklama', en: 'No ads' },
  noAdsDescription: {
    ru: 'Бот больше не будет присылать вам рекламу — навсегда, оплата один раз. Объявления о новых функциях приложения останутся.',
    sr: 'Bot vam više neće slati reklame — zauvek, plaćanje jednom. Obaveštenja o novim funkcijama aplikacije ostaju.',
    en: 'The bot will no longer send you ads — forever, one payment. Announcements about new features of the app will stay.',
  },
  noAdsLabel: { ru: 'Без рекламы навсегда', sr: 'Bez reklama zauvek', en: 'No ads forever' },
  noAdsDone: {
    ru: '✅ Спасибо! Реклама отключена навсегда. Объявления о новых функциях приложения будут приходить как раньше.\n\nЕсли что-то не так с оплатой — /paysupport.',
    sr: '✅ Hvala! Reklame su trajno isključene. Obaveštenja o novim funkcijama aplikacije i dalje će stizati kao ranije.\n\nAko nešto nije u redu sa plaćanjem — /paysupport.',
    en: '✅ Thank you! Ads are off forever. Announcements about new features of the app will keep coming as before.\n\nIf something is wrong with the payment — /paysupport.',
  },
  noAdsAlreadyOff: { ru: 'Реклама уже отключена.', sr: 'Reklame su već isključene.', en: 'Ads are already off.' },
  noAdsStale: { ru: 'Этот счёт устарел. Нажмите кнопку под рекламой ещё раз.', sr: 'Ovaj račun je zastareo. Pritisnite dugme ispod reklame još jednom.', en: 'This invoice is out of date. Tap the button under the ad again.' },
  noAdsUnavailable: { ru: 'Покупка «без рекламы» пока недоступна.', sr: 'Kupovina „bez reklama“ trenutno nije dostupna.', en: 'Buying “no ads” is not available yet.' },
  adsOff: {
    ru: 'Реклама сейчас не отправляется: продажа и показ рекламы включатся позже. Объявления для всех (/news) работают как обычно.',
    sr: 'Reklame se trenutno ne šalju: prodaja i prikazivanje reklama biće uključeni kasnije. Obaveštenja za sve (/news) rade kao i obično.',
    en: 'Ads are not being sent now: selling and showing ads will be switched on later. Announcements for everyone (/news) work as usual.',
  },
  noAdsRepeat: { ru: 'Реклама уже отключена, повторно платить не нужно.', sr: 'Reklame su već isključene, ne treba ponovo plaćati.', en: 'Ads are already off, there is no need to pay again.' },
  paidNoId: { ru: 'Оплата получена, но Telegram не передал её номер. Владелец проверит её — /paysupport.', sr: 'Uplata je primljena, ali Telegram nije poslao njen broj. Vlasnik će je proveriti — /paysupport.', en: 'The payment was received, but Telegram did not pass its number. The owner will check it — /paysupport.' },
  paidMismatch: { ru: 'Оплата получена, но она не совпала с нашим счётом. Передал владельцу — он проверит и ответит здесь.', sr: 'Uplata je primljena, ali se ne poklapa sa našim računom. Prosledio sam vlasniku — proveriće i odgovoriti ovde.', en: 'The payment was received, but it does not match our invoice. I passed it to the owner — they will check and answer here.' },
  paidDuplicate: { ru: 'Реклама уже отключена, поэтому вторая оплата ({amount} ⭐) не нужна. Владелец получил вопрос и решит, вернуть ли её, — /paysupport.', sr: 'Reklame su već isključene, pa druga uplata ({amount} ⭐) nije potrebna. Vlasnik je dobio pitanje i odlučiće da li će se vratiti — /paysupport.', en: 'Ads are already off, so the second payment ({amount} ⭐) is not needed. The owner got the question and will decide whether to refund it — /paysupport.' },
  refundedNotice: {
    ru: '↩️ Вернули {amount} ⭐. {tail}',
    sr: '↩️ Vraćeno {amount} ⭐. {tail}',
    en: '↩️ Refunded {amount} ⭐. {tail}',
  },
  refundedStillOff: { ru: 'Реклама по-прежнему отключена: у вас есть другая оплата.', sr: 'Reklame su i dalje isključene: imate drugu uplatu.', en: 'Ads are still off: you have another payment.' },
  refundedOn: { ru: 'Реклама снова будет приходить, отключить её можно кнопкой под любой рекламой.', sr: 'Reklame će ponovo stizati, isključiti ih možete dugmetom ispod svake reklame.', en: 'Ads will come again; you can turn them off with the button under any ad.' },
  fixedDone: { ru: 'Описание бота обновлено.', sr: 'Opis bota je ažuriran.', en: 'The bot description is updated.' },
  wait: { ru: 'Бот ненадолго занят. Попробуйте ещё раз через минуту.', sr: 'Bot je trenutno zauzet. Pokušajte ponovo za minut.', en: 'The bot is busy for a moment. Try again in a minute.' },
  linkAgain: { ru: 'Нажмите кнопку ещё раз — откроется ссылка.', sr: 'Pritisnite dugme još jednom — otvoriće se link.', en: 'Tap the button once more — the link will open.' },
};

// Names of the shopping-list products, by product key (see SHOP_ITEMS in shop-code.js).
export const SHOP_NAMES = {
  flour: { sr: 'Brašno', en: 'Flour' }, buckwheat: { sr: 'Heljda', en: 'Buckwheat' }, beans: { sr: 'Pasulj', en: 'Beans' },
  zucchini: { sr: 'Tikvice', en: 'Zucchini' }, spinach: { sr: 'Spanać', en: 'Spinach' }, sourCream: { sr: 'Kisela pavlaka', en: 'Sour cream' },
  sausage: { sr: 'Kobasica', en: 'Sausage' }, cucumber: { sr: 'Krastavci', en: 'Cucumbers' }, butter: { sr: 'Puter', en: 'Butter' },
  oats: { sr: 'Ovsene pahuljice', en: 'Rolled oats' }, rice: { sr: 'Pirinač', en: 'Rice' }, pasta: { sr: 'Testenina', en: 'Pasta' },
  bread: { sr: 'Hleb', en: 'Bread' }, lentils: { sr: 'Sočivo', en: 'Lentils' }, potato: { sr: 'Krompir', en: 'Potatoes' },
  carrot: { sr: 'Šargarepa', en: 'Carrots' }, onion: { sr: 'Crni luk', en: 'Onions' }, tomato: { sr: 'Paradajz', en: 'Tomatoes' },
  pepper: { sr: 'Paprika', en: 'Peppers' }, cabbage: { sr: 'Kupus', en: 'Cabbage' }, apple: { sr: 'Jabuke', en: 'Apples' },
  banana: { sr: 'Banane', en: 'Bananas' }, mushroom: { sr: 'Pečurke', en: 'Mushrooms' }, chicken: { sr: 'Pileći file', en: 'Chicken fillet' },
  egg: { sr: 'Jaja', en: 'Eggs' }, milk: { sr: 'Mleko', en: 'Milk' }, yogurt: { sr: 'Jogurt', en: 'Yogurt' },
  cheese: { sr: 'Beli sir', en: 'White cheese' }, oil: { sr: 'Suncokretovo ulje', en: 'Sunflower oil' }, salt: { sr: 'So', en: 'Salt' },
  mince: { sr: 'Mleveno meso', en: 'Minced meat' }, pork: { sr: 'Svinjetina', en: 'Pork' }, beef: { sr: 'Govedina', en: 'Beef' },
  cevapi: { sr: 'Ćevapi', en: 'Ćevapi' }, pljeskavica: { sr: 'Pljeskavica', en: 'Pljeskavica' }, grillSausage: { sr: 'Kobasice za roštilj', en: 'Grill sausages' },
  bacon: { sr: 'Dimljena slanina', en: 'Smoked bacon' }, fish: { sr: 'Riblji file', en: 'Fish fillet' },
  tuna: { sr: 'Tunjevina iz konzerve', en: 'Canned tuna' }, sauerkraut: { sr: 'Kiseli kupus', en: 'Sauerkraut' },
  pear: { sr: 'Kruške', en: 'Pears' }, orange: { sr: 'Pomorandže', en: 'Oranges' }, mandarin: { sr: 'Mandarine', en: 'Mandarins' },
  kiwi: { sr: 'Kivi', en: 'Kiwi' }, grapes: { sr: 'Grožđe', en: 'Grapes' }, eggplant: { sr: 'Patlidžani', en: 'Eggplants' },
};

// Amount in the shopping list, in the given language. value: pieces, or grams / millilitres (0 = a little).
export function amountText(value, unit, lang) {
  if (lang === 'ru') {
    if (unit === 'pcs') return `${value} шт.`;
    if (value === 0) return 'немного';
    if (value < 1000) return `${value} ${unit === 'ml' ? 'мл' : 'г'}`;
    return `${String(value / 1000).replace('.', ',')} ${unit === 'ml' ? 'л' : 'кг'}`;
  }
  const comma = lang === 'sr' ? ',' : '.';
  if (unit === 'pcs') return `${value} ${t(lang, S.unitPcs)}`;
  if (value === 0) return t(lang, S.little);
  if (value < 1000) return `${value} ${unit === 'ml' ? t(lang, S.unitMl) : t(lang, S.unitG)}`;
  return `${String(value / 1000).replace('.', comma)} ${unit === 'ml' ? t(lang, S.unitL) : t(lang, S.unitKg)}`;
}

// The language of each person, remembered for messages sent without a reply to them
// (reminders, refund notices). Created on first use, like the other bot tables.
const LANG_TABLE = 'CREATE TABLE IF NOT EXISTS mp_lang(id INTEGER PRIMARY KEY,lang TEXT NOT NULL)';
export async function ensureLangTable(db) { await db.run(LANG_TABLE, {}); }

export async function rememberLang(db, uid, lang) {
  await ensureLangTable(db);
  await db.run('INSERT INTO mp_lang(id,lang) VALUES(:id,:lang) ON CONFLICT(id) DO UPDATE SET lang=excluded.lang WHERE lang<>excluded.lang', { ':id': uid, ':lang': lang });
}

export async function storedLang(db, uid) {
  await ensureLangTable(db);
  const row = await db.get('SELECT lang FROM mp_lang WHERE id=:id', { ':id': uid });
  return LANGS.includes(row?.lang) ? row.lang : 'ru';
}
