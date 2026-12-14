"""Reviewed public publisher fallbacks, independent of the open-data directory."""
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
import csv
import io
import re
from .prices import normalize, parse_date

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
        body=fetcher.read(page,hosts,max_bytes=4*1024*1024)
        if source.get('publisher_adapter') == 'matijevic':
            return matijevic_resources(body,page,hosts)
        urls.extend(csv_links(body,page,hosts))
    return [{'url':u} for u in dict.fromkeys(urls)]


class MatijevicRows(HTMLParser):
    """Bind each download to the date in the same public store-table row."""
    def __init__(self):
        super().__init__(); self.rows=[]; self.row=None; self.in_date=False; self.text=[]
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs); classes=attrs.get('class','').split()
        if tag=='tr' and 'nsbmc-red' in classes:
            self.row={'dates':[],'urls':[]}
        if self.row is not None:
            if tag=='td' and 'nsbmc-c-datum' in classes:
                self.in_date=True; self.row['dates'].append('')
            if tag=='a' and 'nsbmc-csv' in classes and attrs.get('href'):
                self.row['urls'].append(attrs['href'])
    def handle_data(self,data):
        self.text.append(data)
        if self.row is not None and self.in_date:
            self.row['dates'][-1]+=data
    def handle_endtag(self,tag):
        if tag=='td': self.in_date=False
        if tag=='tr' and self.row is not None:
            self.rows.append(self.row); self.row=None; self.in_date=False


def matijevic_resources(body,page,hosts):
    parser=MatijevicRows(); parser.feed(body.decode('utf-8-sig'))
    text=' '.join(' '.join(parser.text).split())
    # A single store's file may represent this chain only while the publisher
    # explicitly confirms identical prices in all its stores.
    if 'Cene su iste u svim prodajnim objektima.' not in text:
        raise ValueError('Publisher no longer confirms chain-wide prices')
    dates=re.findall(r'cenovnik važi od (\d{2}\.\d{2}\.\d{4}\.)',text)
    if len(dates)!=1 or not (published:=parse_date(dates[0])):
        raise ValueError('Missing or ambiguous publisher price-list date')
    result=[]
    for row in parser.rows:
        if len(row['dates'])!=1 or parse_date(row['dates'][0])!=published:
            raise ValueError('Publisher table dates disagree')
        for href in row['urls']:
            url=urljoin(page,href); parts=urlsplit(url)
            if parts.scheme=='https' and parts.hostname in hosts and re.fullmatch(r'/cenovnik/\d+\.csv',parts.path):
                result.append({'url':url,'date':published.isoformat()})
    if not result: raise ValueError('No dated publisher CSV links')
    return result[:4]


def publisher_csv(body,source,resource):
    if source.get('publisher_adapter')!='matijevic': return body
    published=parse_date(resource.get('date'))
    if not published: raise ValueError('Missing publisher price-list date')
    # These CSVs omit the list date; it is explicitly attached to the download
    # by the official page. Never use the HTTP/download date or promotion dates.
    rows=list(csv.reader(io.StringIO(body.decode('utf-8-sig')),delimiter=';',quotechar='"',strict=True))
    if len(rows)<2 or any(len(row)!=len(rows[0]) for row in rows[1:]):
        raise ValueError('Empty or truncated publisher CSV')
    headings=[normalize(h) for h in rows[0]]
    if len(set(headings))!=len(headings) or not {'naziv proizvoda','redovna cena','vrsta cenovnika'}.issubset(headings):
        raise ValueError('Unsupported publisher CSV columns')
    if normalize('Datum cenovnika') in headings:
        raise ValueError('Publisher now supplies CSV dates; review adapter')
    aliases={'akcija od':'Datum početka sniženja','akcija do':'Datum kraja sniženja'}
    rows[0]=[aliases.get(normalize(h),h) for h in rows[0]]+['Datum cenovnika']
    for row in rows[1:]: row.append(published.isoformat())
    output=io.StringIO(); csv.writer(output,delimiter=';',lineterminator='\n').writerows(rows)
    return output.getvalue().encode('utf-8')
