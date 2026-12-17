import unittest
from collector.meal_catalog import current_stores


class TargetedRefresh(unittest.TestCase):
    def test_only_successful_current_stores_are_skipped(self):
        today = '2026-12-17'
        catalog = dict(sources=[
            dict(alias='lidl', date='2026-12-16', count=265),
            dict(alias='maxi', date=today, count=1534),
            dict(alias='metro', date=today, count=610),
            dict(alias='idea', date=today, count=0),
        ], failures=[dict(source='metro', reason='network_error')])
        self.assertEqual(current_stores(catalog, today), {'maxi'})
