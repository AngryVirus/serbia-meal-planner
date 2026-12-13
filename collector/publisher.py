"""Reviewed public publisher fallbacks, independent of the open-data directory."""
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

class Links(HTMLParser):
    def __init__(self):
        super().__init__(); self.urls=[]
    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            self.urls.extend(v for k,v in attrs if k == 'href' and v)

def csv_links(body, page, hosts):
    parser=Links(); parser.feed(body.decode('utf-8-sig'))
    urls=[urljoin(page,u) for u in parser.urls]
    return list(dict.fromkeys(u for u in urls if urlsplit(u).scheme=='https'
        and urlsplit(u).hostname in hosts and urlsplit(u).path.lower().endswith('.csv')))[:4]

def publisher_resources(fetcher,source):
    hosts=set(source['hosts'])
    urls=list(source.get('publisher_urls',[]))
    if source.get('publisher_page'):
        page=source['publisher_page']
        urls.extend(csv_links(fetcher.read(page,hosts,max_bytes=4*1024*1024),page,hosts))
    return [{'url':u} for u in dict.fromkeys(urls)]
