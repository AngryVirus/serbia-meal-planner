import unittest
from unittest.mock import Mock,patch
from datetime import date
from collector.publisher import csv_links,publisher_resources
from collector.prices import parse_prices
from collector.meal_catalog import resources

class PublisherTests(unittest.TestCase):
    def test_only_reviewed_https_csv_links(self):
        page=b'<a href="/a.csv?rev=1&amp;x=2">CSV</a><a href="https://evil.test/a.csv">x</a><a href="http://shop.test/b.csv">x</a><a href="/index.html">x</a>'
        self.assertEqual(csv_links(page,'https://shop.test/prices',{'shop.test'}),['https://shop.test/a.csv?rev=1&x=2'])
    def test_publisher_does_not_need_directory(self):
        f=Mock(); f.read.return_value=b'<a href="https://cdn.test/current.csv">CSV</a>'
        s={'hosts':['shop.test','cdn.test'],'publisher_page':'https://shop.test/'}
        self.assertEqual(publisher_resources(f,s),[{'url':'https://cdn.test/current.csv'}]);f.read.assert_called_once()
    def test_stale_and_missing_dates_are_still_refused(self):
        for body in [b'Naziv proizvoda;Redovna cena;Datum cenovnika\nRice;100;2026-12-01\n',b'Naziv proizvoda;Redovna cena\nRice;100\n']:
            with self.assertRaises(ValueError):parse_prices(body,{'id':'x','name':'Shop'},today=date(2026,12,13))
    def test_directory_identity_and_license_checks_remain(self):
        with self.assertRaises(ValueError):resources({'id':'other','license':'sodl'}, {'id':'expected'})
        with self.assertRaises(ValueError):resources({'id':'expected','license':'changed'}, {'id':'expected'})
    def test_publisher_apostrophe_barcode_is_not_a_csv_quote(self):
        body=("Naziv proizvoda;Barkod proizvoda;Redovna cena;Datum cenovnika\nRice 1KG;'123;100;2026-12-13\nRice 2KG;'456;200;2026-12-13\n").encode()
        offers,stats=parse_prices(body,{'id':'x','name':'Shop','quotechar':'"'},today=date(2026,12,13))
        self.assertEqual(len(offers),2);self.assertEqual(offers[0]['regular'],10000)
    def test_known_publisher_suffix_is_removed_without_altering_price(self):
        body=b'Naziv proizvoda;Redovna cena;Datum cenovnika\nRICE 1KG-STAND.-VAR.;123.45;2026-12-13\n'
        offers,_=parse_prices(body,{'id':'x','name':'Metro CashCarry','name_suffix':'-STAND.-VAR.'},today=date(2026,12,13))
        self.assertEqual(offers[0]['name'],'RICE 1KG');self.assertEqual(offers[0]['regular'],12345)
    def test_invalid_encoding_row_is_excluded_not_repaired(self):
        body='Naziv proizvoda;Redovna cena;Datum cenovnika\nRICE 1KG;123;2026-12-13\nBAD \ufffd;1;2026-12-13\n'.encode()
        offers,_=parse_prices(body,{'id':'x','name':'Shop'},today=date(2026,12,13))
        self.assertEqual(len(offers),1);self.assertEqual(offers[0]['name'],'RICE 1KG')
    def test_directory_failure_uses_direct_publisher_with_original_date(self):
        import json,tempfile,sys
        from pathlib import Path
        from collector import meal_catalog
        from urllib.error import HTTPError
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);(root/'collector').mkdir()
            source={'id':'x','alias':'test','name':'Shop','hosts':['shop.test'],'publisher_urls':['https://shop.test/current.csv']}
            (root/'collector/sources.json').write_text(json.dumps([source]))
            body=b'Naziv proizvoda;Redovna cena;Datum cenovnika\nRice;100;2026-12-13\n'
            fetcher=Mock();fetcher.read.side_effect=[HTTPError('https://data.gov.rs',403,'Forbidden',{},None),body]
            captured=[]
            def exported(cmd,**kwargs):captured.append(json.loads(Path(cmd[2]).read_text()))
            with patch.object(meal_catalog,'ROOT',root),patch.object(meal_catalog,'Fetcher',return_value=fetcher),patch.object(meal_catalog,'parse_prices',side_effect=lambda b,s:parse_prices(b,s,today=date(2026,12,13))),patch.object(meal_catalog.subprocess,'run',side_effect=exported),patch.object(sys,'argv',['test']):
                meal_catalog.main()
            self.assertEqual(captured[0]['sources'][0]['date'],'2026-12-13');self.assertEqual(captured[0]['failures'],[])
            self.assertEqual(fetcher.read.call_args_list[1].args[0],'https://shop.test/current.csv')
if __name__=='__main__': unittest.main()
