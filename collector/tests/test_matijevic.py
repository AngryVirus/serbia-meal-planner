import io
import unittest
from datetime import date
from unittest.mock import Mock, patch
from collector.fetch import Fetcher, SourceUnavailable
from collector.publisher import matijevic_resources, publisher_csv
from collector.prices import parse_prices

PAGE='https://matijevic.rs/cenovnici/'
HOSTS={'matijevic.rs'}
SOURCE={'id':'test','name':'Matijevic','publisher_adapter':'matijevic'}

def page(day='14.12.2026.',row_day=None,scope=True,url='/cenovnik/1.csv'):
    return (f'<p>154 prodajnih objekata · cenovnik važi od {day}</p>'
            f'<table><tr class="nsbmc-red"><td class="nsbmc-c-datum"><span></span>{row_day or day}</td>'
            f'<td><a class="nsbmc-csv" href="{url}">CSV</a></td></tr></table>'
            + ('<p>Cene su iste u svim prodajnim objektima.</p>' if scope else '')).encode()

CSV=('NAZIV PROIZVODA;REDOVNA CENA;VRSTA CENOVNIKA;SNIZENA CENA;AKCIJA OD;AKCIJA DO\n'
     'RICE 1KG;300;MESECNI_PRESEK;;;\n'
     'RICE 1KG;100;VAZECI_CENOVNIK;80;14.12.2026.;20.12.2026.\n').encode()

class MatijevicTests(unittest.TestCase):
    def test_official_row_date_and_current_rows_are_used(self):
        resource=matijevic_resources(page(),PAGE,HOSTS)[0]
        self.assertEqual(resource,{'url':'https://matijevic.rs/cenovnik/1.csv','date':'2026-12-14'})
        body=publisher_csv(CSV,SOURCE,resource)
        offers,stats=parse_prices(body,SOURCE,today=date(2026,12,14))
        self.assertEqual(stats['date'],'2026-12-14')
        self.assertEqual(len(offers),1)
        self.assertEqual((offers[0]['regular'],offers[0]['discount']),(10000,8000))
        self.assertEqual(offers[0]['end'],'2026-12-20')

    def test_stale_future_and_missing_dates_remain_unusable(self):
        for day in ['11.12.2026.','15.12.2026.']:
            resource=matijevic_resources(page(day),PAGE,HOSTS)[0]
            with self.assertRaises(ValueError):
                parse_prices(publisher_csv(CSV,SOURCE,resource),SOURCE,today=date(2026,12,14))
        with self.assertRaises(ValueError): publisher_csv(CSV,SOURCE,{})

    def test_page_must_confirm_scope_and_consistent_row_dates(self):
        for body in [page(scope=False),page(row_day='13.12.2026.'),page().replace(b'nsbmc-c-datum',b'unrelated-date'),page().replace(b'nsbmc-red',b'unrelated-row')]:
            with self.assertRaises(ValueError):matijevic_resources(body,PAGE,HOSTS)

    def test_unreviewed_downloads_are_rejected(self):
        for url in ['https://other.test/cenovnik/1.csv','http://matijevic.rs/cenovnik/1.csv','/other/1.csv']:
            with self.assertRaises(ValueError):matijevic_resources(page(url=url),PAGE,HOSTS)

    def test_truncated_or_changed_schema_is_not_silently_repaired(self):
        for body in [CSV+b'partial;100\n',CSV.replace(b'VRSTA CENOVNIKA',b'Datum cenovnika'),CSV.replace(b'VRSTA CENOVNIKA',b'NAZIV PROIZVODA')]:
            with self.assertRaises(ValueError):publisher_csv(body,SOURCE,{'date':'2026-12-14'})

    def test_dated_download_filename_must_match_page(self):
        for filename in ['1_NOVI_SAD_20261214.csv','1_NOVI_SAD_20261213.csv',None]:
            response=Mock(); response.headers={'Content-Length':'3'}
            if filename:response.headers['Content-Disposition']=f'attachment; filename="{filename}"'
            response.read=io.BytesIO(b'csv').read
            response.__enter__=Mock(return_value=response);response.__exit__=Mock(return_value=False)
            opener=Mock();opener.open.return_value=response
            with patch('collector.fetch.build_opener',return_value=opener):
                read=lambda:Fetcher()._get('https://matijevic.rs/cenovnik/1.csv',HOSTS,100,filename_date='2026-12-14')
                if filename=='1_NOVI_SAD_20261214.csv':self.assertEqual(read(),b'csv')
                else:
                    with self.assertRaisesRegex(SourceUnavailable,'publisher_file_date_mismatch'):read()

if __name__=='__main__':unittest.main()
