import unittest
from datetime import date
from collector.prices import cents, clean_text, parse_prices

class RowLimitTests(unittest.TestCase):
    def test_price_above_the_validator_limit_drops_only_that_row(self):
        self.assertIsNone(cents('600000,00'))
        self.assertEqual(cents('500000,00'), 50000000)
        body=('Naziv proizvoda;Redovna cena;Datum cenovnika\n'
              'RICE 1KG;600000,00;2026-12-13\n'
              'SUGAR 1KG;123;2026-12-13\n').encode()
        offers,_=parse_prices(body,{'id':'x','name':'Shop','quotechar':'"'},today=date(2026,12,13))
        self.assertEqual([o['name'] for o in offers],['SUGAR 1KG'])
    def test_names_are_one_line_and_fit_the_validator(self):
        self.assertEqual(clean_text('Rice\n  1KG\t',200),'Rice 1KG')
        self.assertEqual(len(clean_text('x'*400,200)),200)
        self.assertLessEqual(len(clean_text('\U0001F600'*150,200).encode('utf-16-le'))//2,200)
    def test_quoted_name_with_a_line_break_is_kept_as_one_line(self):
        body='Naziv proizvoda;Redovna cena;Datum cenovnika\n"RICE\n1KG";123;2026-12-13\n'.encode()
        offers,_=parse_prices(body,{'id':'x','name':'Shop','quotechar':'"'},today=date(2026,12,13))
        self.assertEqual(offers[0]['name'],'RICE 1KG')

if __name__=='__main__':
    unittest.main()
