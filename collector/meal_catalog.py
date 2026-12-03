"""Build the meal planner's public price snapshot from official data.gov.rs price lists.

Read-only: no Telegram, no user data, no secrets. If every source fails, the
committed snapshot stays and the app hides prices older than two days.
"""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import tempfile
import time
from urllib.error import HTTPError, URLError
from .fetch import Fetcher, SourceUnavailable
from .prices import parse_prices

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


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--budget', type=int, default=900)
    parser.add_argument('--output', default=str(ROOT/'miniapp/data/catalog.json'))
    args = parser.parse_args()
    sources = json.loads((ROOT/'collector/sources.json').read_text())
    snapshot = {'fetchedAt': datetime.now(timezone.utc).isoformat(), 'sources': [], 'failures': []}
    fetcher = Fetcher(deadline=time.monotonic()+max(30, min(2400, args.budget)))
    for source in sources:
        try:
            dataset = json.loads(fetcher.read('https://data.gov.rs/api/1/datasets/'+source['id']+'/', {'data.gov.rs'}, metadata=True))
            last = None
            for resource in resources(dataset, source):
                try:
                    body = fetcher.read(resource['url'], set(source['hosts']), max_bytes=source.get('max_bytes'))
                    offers, stats = parse_prices(body, source)
                    snapshot['sources'].append({'source': source, 'offers': offers, 'date': stats['date']})
                    print(json.dumps({'source': source['alias'], 'accepted': len(offers), 'date': stats['date']}), flush=True)
                    break
                except (OSError, ValueError, SourceUnavailable) as exc: last = exc
            else: raise ValueError('No usable current resource') from last
        except (OSError, ValueError, SourceUnavailable) as exc:
            snapshot['failures'].append({'source': source['alias'], 'reason': failure_category(exc)})
            print(json.dumps(snapshot['failures'][-1]), flush=True)
    if not snapshot['sources']:
        raise SystemExit('No fresh sources. Existing snapshot retained.')
    output = Path(args.output).resolve()
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp)/'public-prices.json'; path.write_text(json.dumps(snapshot, ensure_ascii=False))
        subprocess.run(['node', str(ROOT/'miniapp/export-catalog.mjs'), str(path), str(output)], check=True)


if __name__ == '__main__': main()
