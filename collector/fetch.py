"""Bounded HTTPS downloads restricted to reviewed publisher hosts."""
import ipaddress
import re
import socket
import time
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser


class SourceUnavailable(RuntimeError):
    pass


def safe_url(url, hosts):
    parts = urlsplit(url)
    if parts.scheme != 'https' or parts.username or parts.password or parts.port not in (None, 443) or parts.hostname not in hosts:
        raise SourceUnavailable('unapproved_url')
    try:
        addresses = socket.getaddrinfo(parts.hostname, 443, type=socket.SOCK_STREAM)
    except OSError:
        raise SourceUnavailable('dns_unavailable') from None
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise SourceUnavailable('nonpublic_host')
    return url


class Redirects(HTTPRedirectHandler):
    def __init__(self, hosts):
        super().__init__(); self.hosts = hosts
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        safe_url(newurl, self.hosts)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class Fetcher:
    def __init__(self, *, max_bytes=32*1024*1024, deadline=None):
        self.max_bytes = max_bytes
        self.deadline = deadline or time.monotonic()+1200
        self.robots = {}; self.last = {}

    def read(self, url, hosts, *, metadata=False, max_bytes=None, filename_date=None):
        safe_url(url, hosts)
        host = urlsplit(url).netloc
        if time.monotonic() >= self.deadline:
            raise SourceUnavailable('time_budget')
        if not metadata and host not in self.robots:
            robots_url = 'https://'+host+'/robots.txt'
            for attempt in range(3):
                try:
                    body = self._get(robots_url, hosts, 65536)
                    rules = RobotFileParser(); rules.parse(body.decode(errors='replace').splitlines())
                    self.robots[host] = rules
                    break
                except HTTPError as e:
                    # RFC 9309 §2.3.1.3: a 4xx robots response means that no
                    # robots policy is available. This does not authorize the
                    # CSV itself: its own HTTP errors still propagate below.
                    if e.code in {400,403,404,410}:
                        self.robots[host] = None
                        break
                    if e.code not in {408,429,500,502,503,504} or attempt == 2:
                        raise SourceUnavailable(f'robots_http_{e.code}') from None
                except (URLError, TimeoutError):
                    if attempt == 2:
                        raise SourceUnavailable('robots_network_error') from None
                if time.monotonic()+2 >= self.deadline:
                    raise SourceUnavailable('time_budget')
                time.sleep(2)
        rules = self.robots.get(host)
        if rules and not rules.can_fetch('SerbiaDealsBot', url):
            raise SourceUnavailable('robots_disallowed')
        return self._get(url, hosts, max_bytes or self.max_bytes, filename_date=filename_date)

    def _get(self, url, hosts, limit, *, filename_date=None):
        host = urlsplit(url).netloc
        delay = max(0, self.last.get(host, 0)+1.5-time.monotonic())
        if time.monotonic()+delay >= self.deadline:
            raise SourceUnavailable('time_budget')
        if delay: time.sleep(delay)
        self.last[host] = time.monotonic()
        request = Request(url, headers={'User-Agent': 'SerbiaDealsBot/1.0 (official open price lists)', 'Accept-Encoding': 'identity'})
        with build_opener(Redirects(hosts)).open(request, timeout=min(25, max(1, self.deadline-time.monotonic()))) as response:
            if filename_date is not None:
                # A dated page and its mutable CSV link can be cached separately.
                # The publisher's download filename must confirm the same date.
                disposition=response.headers.get('Content-Disposition','')
                filename=re.search(r'filename="([^"\r\n]+)"',disposition)
                if not filename or not filename[1].endswith('_'+filename_date.replace('-','')+'.csv'):
                    raise SourceUnavailable('publisher_file_date_mismatch')
            declared = response.headers.get('Content-Length')
            if declared and int(declared) > limit:
                raise SourceUnavailable('size_budget')
            chunks, size = [], 0
            while True:
                if time.monotonic() >= self.deadline:
                    raise SourceUnavailable('time_budget')
                chunk = response.read(min(65536, limit+1-size))
                if not chunk: break
                chunks.append(chunk); size += len(chunk)
                if size > limit: raise SourceUnavailable('size_budget')
            if declared and size != int(declared):
                raise SourceUnavailable('incomplete_download')
            return b''.join(chunks)
