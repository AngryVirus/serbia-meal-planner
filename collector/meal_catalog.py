"""Build the meal planner's public price snapshot from official data.gov.rs price lists.

Read-only: no Telegram, no user data, no secrets. If every source fails, the
committed snapshot stays and the app hides prices older than two days.
"""
import argparse
from zoneinfo import ZoneInfo
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import tempfile
import time
from urllib.error import HTTPError, URLError
from .fetch import Fetcher, SourceUnavailable
from .prices import parse_prices
from .publisher import publisher_resources,publisher_csv

ROOT = Path(__file__).resolve().parents[1]


def failure_category(error):
    for _ in range(4):
        if isinstance(error, HTTPError): return f'http_{error.code}'
        if isinstance(error, URLError): return 'network_error'
        if isinstance(error, SourceUnavailable): return str(error)
        error = error.__cause__
        if error is None: break
    return 'source_error'


def resources(dataset, source):
    if dataset.get('id') != source['id'] or dataset.get('license') != 'sodl':
        raise ValueError('Dataset identity or license changed')
    found = [r for r in dataset.get('resources', []) if r.get('format', '').lower() == 'csv'
             and r.get('url', '').startswith('https://') and r.get('title', '').upper() != 'EAN']
    found.sort(key=lambda r: (not r['url'].startswith('https://data.gov.rs/s/'), r.get('last_modified', '')), reverse=True)
    return found[:2]


def current_stores(catalog, today):
    failed = {f['source'] for f in catalog.get('failures', [])}
    return {s['alias'] for s in catalog['sources']
            if s['date'] == today and s['count'] > 0 and s['alias'] not in failed}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--budget', type=int, default=900)
    parser.add_argument('--output', default=str(ROOT/'miniapp/data/catalog.json'))
    parser.add_argument('--retry-missing', action='store_true',
                        help='Only retry stores missing a successful price list for today')
    args = parser.parse_args()
    sources = json.loads((ROOT/'collector/sources.json').read_text())
    snapshot = {'fetchedAt': datetime.now(timezone.utc).isoformat(), 'sources': [], 'failures': []}
    today = datetime.now(ZoneInfo('Europe/Belgrade')).date().isoformat()
    if args.retry_missing:
        previous = json.loads(Path(args.output).read_text(encoding='utf-8'))
        skip = current_stores(previous, today)
        snapshot['skipped'] = sorted(skip)
        sources = [s for s in sources if s['alias'] not in skip]
        if not sources:
            print('All stores already current; no publication needed.')
            return
        print('Retrying:', ', '.join(s['alias'] for s in sources), flush=True)
    fetcher = Fetcher(deadline=time.monotonic()+max(30, min(2400, args.budget)))
    for source in sources:
        try:
            candidates=[]; last=None
            try:
                dataset=json.loads(fetcher.read('https://data.gov.rs/api/1/datasets/'+source['id']+'/', {'data.gov.rs'}, metadata=True))
                candidates=resources(dataset,source)
            except Exception as exc:
                last=exc
                print(json.dumps({'source':source['alias'],'directory':failure_category(exc),'fallback':bool(source.get('publisher_urls') or source.get('publisher_page'))}),flush=True)
            accepted=False
            # Try directory resources first; only use reviewed publisher links if they fail.
            for publisher in (False,True):
                if accepted: break
                if publisher:
                    try: candidates=publisher_resources(fetcher,source)
                    except Exception as exc: last=exc; continue
                for resource in candidates:
                    try:
                        download_options={'max_bytes':source.get('max_bytes')}
                        if publisher and source.get('publisher_adapter')=='matijevic':
                            download_options['filename_date']=resource['date']
                        body=fetcher.read(resource['url'],set(source['hosts']),**download_options)
                        if publisher and source.get('publisher_encoding'):
                            try: body.decode('utf-8-sig')
                            except UnicodeDecodeError: body=body.decode(source['publisher_encoding'],errors='replace').encode('utf-8')
                        if publisher: body=publisher_csv(body,source,resource)
                        parse_source=dict(source)
                        if publisher:
                            for field in ('name_suffix','quotechar'):
                                if source.get('publisher_'+field): parse_source[field]=source['publisher_'+field]
                            if source.get('publisher_format'): parse_source['name']=source['publisher_format']
                        offers,stats=parse_prices(body,parse_source)
                        if args.retry_missing and stats['date'] < today:
                            raise SourceUnavailable('not_updated_today')
                        snapshot['sources'].append({'source':source,'offers':offers,'date':stats['date']})
                        print(json.dumps({'source':source['alias'],'accepted':len(offers),'date':stats['date'],'publisher_fallback':publisher}),flush=True)
                        accepted=True; break
                    except Exception as exc: last=exc
            if not accepted: raise ValueError('No usable current resource') from last
        except Exception as exc:
            snapshot['failures'].append({'source': source['alias'], 'reason': failure_category(exc)})
            print(json.dumps(snapshot['failures'][-1]), flush=True)
    if not snapshot['sources']:
        raise SystemExit('No fresh sources. Existing snapshot retained.')
    output = Path(args.output).resolve()
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp)/'public-prices.json'; path.write_text(json.dumps(snapshot, ensure_ascii=False))
        subprocess.run(['node', str(ROOT/'miniapp/export-catalog.mjs'), str(path), str(output)], check=True)


if __name__ == '__main__': main()
