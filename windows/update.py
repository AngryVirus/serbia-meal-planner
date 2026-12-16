import base64, json, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

repo = 'AngryVirus/serbia-meal-planner'
url = 'https://angryvirus.github.io/serbia-meal-planner/data/catalog.json'
root = Path(__file__).resolve().parents[1]

def download():
    with urllib.request.urlopen(url+'?check='+str(time.time_ns()),timeout=45) as response:
        body=response.read(20000001)
    if len(body)>20000000:
        raise ValueError('Catalog too large')
    return body

def update():
    with tempfile.TemporaryDirectory() as folder:
        path=Path(folder)/'catalog.json'
        path.write_bytes(download())
        def run(*args):
            subprocess.run(args,cwd=root,check=True)
        run('node','miniapp/catalog-verify.mjs','check',path)
        previous=json.loads(path.read_bytes())
        print('Загружаю цены. Это может занять несколько минут.',flush=True)
        run(sys.executable,'-X','utf8','-m','collector.meal_catalog','--output',path)
        data=json.loads(path.read_bytes())
        failed={f['source'] for f in data['failures']}
        old={s['alias']:s['date'] for s in previous['sources']}
        good={s['alias']:s['date'] for s in data['sources'] if s['alias'] not in failed and s['count'] and s['date']>=old.get(s['alias'],'')}
        print('Получены прайсы:',good,'Ошибки:',sorted(failed),flush=True)
        if not good:
            raise SystemExit('Нет подходящих цен. Публикация отменена.')
        if '--check' in sys.argv:
            return
        endpoint='repos/'+repo+'/contents/windows/prices.json'
        def api(*args,body=None):
            return json.loads(subprocess.check_output(['gh','api',*args],input=body))
        files=api('repos/'+repo+'/contents/windows?ref=main')
        payload=dict(message='Refresh official store prices from Windows',branch='main',content=base64.b64encode(path.read_bytes()).decode())
        for item in files:
            if item['name']=='prices.json':
                payload['sha']=item['sha']
        if input('Опубликовать цены в открытом репозитории? [Y/N] ').strip().lower()!='y':
            return
        result=api(endpoint,'--method','PUT','--input','-',body=json.dumps(payload).encode())
        print('Отправлено:',result['commit']['html_url'],flush=True)
        print('Проверяю публикацию...',flush=True)
        for _ in range(30):
            time.sleep(10)
            try:
                live=json.loads(download())
            except (OSError,ValueError):
                continue
            if live['fetchedAt']==data['fetchedAt']:
                for alias,date in good.items():
                    print(alias,date,'OK' if any(s['alias']==alias and s['date']==date for s in live['sources']) and not any(f['source']==alias for f in live['failures']) else 'не подтверждено')
                return
        raise SystemExit('Публикация не подтверждена. Проверьте https://github.com/'+repo+'/actions')

if __name__=='__main__':
    update()
