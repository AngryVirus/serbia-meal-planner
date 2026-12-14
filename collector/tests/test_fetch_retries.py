import unittest
from unittest.mock import patch,Mock
from urllib.error import HTTPError
from collector.fetch import Fetcher,SourceUnavailable
URL='https://shop.test/prices.csv'
def http(code):return HTTPError(URL,code,'test',{},None)
class RetryTests(unittest.TestCase):
 def run_read(self,sequence):
  f=Fetcher();f._get=Mock(side_effect=sequence)
  with patch('collector.fetch.safe_url'),patch('collector.fetch.time.sleep'):
   return f.read(URL,{'shop.test'})
 def test_temporary_robots_error_recovers(self):
  self.assertEqual(self.run_read([http(503),b'User-agent: *\nAllow: /',b'csv']),b'csv')
 def test_missing_robots_policy_does_not_block_public_csv(self):
  self.assertEqual(self.run_read([http(403),b'csv']),b'csv')
 def test_csv_auth_denial_is_not_bypassed(self):
  with self.assertRaises(HTTPError):self.run_read([http(403),http(403)])
 def test_explicit_disallow_is_respected(self):
  with self.assertRaisesRegex(SourceUnavailable,'robots_disallowed'):self.run_read([b'User-agent: *\nDisallow: /'])
 def test_persistent_server_error_is_not_ignored(self):
  with self.assertRaisesRegex(SourceUnavailable,'robots_http_503'):self.run_read([http(503)]*3)
