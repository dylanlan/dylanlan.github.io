"""Check a built copy of the site for broken links and missing images.

    bundle exec jekyll build --safe
    python .github/scripts/check_links.py build
    python .github/scripts/check_links.py build --external

Links within the site are looked up among the built files (case-sensitively, as
GitHub Pages does). Everything linked in the S3 bucket is requested to make sure they
exist. Links in the legend mark data, which the
checklist page adds in the browser, are checked too.

Links to other websites fail too often for reasons outside this repository, so
they are left out unless --external is given, which checks those and nothing else.
It fails for links that are dead, and only lists the ones it couldn't tell about,
such as sites that turn scripts away.
"""
import csv
import os
import posixpath
import re
import socket
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MARK_DATA = "all-mark-data.csv"
SITE_HOSTS = {"dylanlan.ninja", "www.dylanlan.ninja"}
# broken in the original copy of the game manual, which we keep as it was
KNOWN_BROKEN = {
    ("assets/da-manual/client-guide/sidebar.html", "../../portrait.html"),
    ("assets/da-manual/appendix/shortcuts.html", "links.html"),
}
# not uploaded to the bucket yet; take a name out once it is
KNOWN_MISSING = {
    "dylanlan-projects/ninja-site/legend-marks/%s.webp" % name
    for name in (
        # "-disreputable",
    )
}
# old records, whose missing images aren't worth restoring
UNCHECKED_BUCKET_PAGES = {"records-all/index.html"}
# third-party code, and the old game manual, which we keep as it was
UNCHECKED_EXTERNAL = ("assets/bower_components/", "assets/da-manual/")
YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "youtu.be", "www.youtube-nocookie.com"}


def bucket_host():
    config = (ROOT / "_config.yml").read_text(encoding="utf-8")
    images = re.search(r'^img_url:\s*"?([^"\s]+)', config, re.M).group(1)
    parts = urllib.parse.urlsplit(images)
    return f"{parts.scheme}://{parts.netloc}/"


class Links(HTMLParser):
    """Collects every address a page asks for. Comments and scripts are ignored."""

    def __init__(self):
        super().__init__()
        self.found = []
        self.in_style = False

    def handle_starttag(self, tag, attrs):
        self.in_style = tag == "style"
        for name, value in attrs:
            if not value:
                continue
            if name in ("href", "src", "poster", "data-src", "data-index"):
                # preconnect hints name a server, not a file
                if not (tag == "link" and dict(attrs).get("rel") in ("preconnect", "dns-prefetch")):
                    self.found.append(value)
            elif name in ("srcset", "data-responsive"):
                self.found.extend(part.split()[0] for part in value.split(",") if part.strip())
            elif name == "content" and value.startswith(("https://", "http://")):
                self.found.append(value)  # social media preview images
            elif name == "style":
                self.add_css(value)

    def handle_data(self, data):
        if self.in_style:
            self.add_css(data)

    def handle_endtag(self, tag):
        self.in_style = False

    def add_css(self, css):
        css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
        self.found.extend(re.findall(r"""url\(\s*["']?([^"')]+)""", css))


def csv_links(text):
    """The links the checklist shows from the mark data: [name](address), or a bare address."""
    pattern = r"""\]\(((?:https?://|/(?!/))(?:[^\s()]|\([^\s()]*\))+)\)|(https?://[^\s<>"]*[^\s<>"'.,;:!?)\]])"""
    found = []
    for row in csv.DictReader(text.splitlines()):
        for column in ("acquiredFrom", "details"):
            found.extend(a or b for a, b in re.findall(pattern, row[column] or ""))
    return found


def links_in(path):
    text = path.read_text(encoding="utf-8", errors="replace")
    if path.name == MARK_DATA:
        return csv_links(text)
    parser = Links()
    if path.suffix == ".css":
        parser.add_css(text)
    else:
        parser.feed(text)
    return parser.found


def exists(path, files):
    """Whether GitHub Pages would serve something for this path."""
    if path == "":
        return "index.html" in files
    if path.endswith("/"):
        return path + "index.html" in files
    return any(p in files for p in (path, path + ".html", path + "/index.html"))


def missing_remotely(url):
    """Returns why an image can't be fetched, or None if it can."""
    parts = urllib.parse.urlsplit(url)
    url = urllib.parse.urlunsplit(parts._replace(path=urllib.parse.quote(parts.path, safe="/%+()'!,@")))
    for attempt in range(3):
        try:
            urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=30).close()
            return None
        except urllib.error.HTTPError as error:
            reason = f"HTTP {error.code}"
            if error.code in (403, 404):
                break
        except OSError as error:
            reason = str(error)
        time.sleep(2)
    return reason


def youtube_lookup(url):
    """A removed video's page still loads, so ask YouTube about the video itself."""
    parts = urllib.parse.urlsplit(url)
    if parts.hostname not in YOUTUBE_HOSTS:
        return url
    if parts.hostname == "youtu.be":
        video = parts.path.strip("/")
    elif parts.path.startswith(("/embed/", "/shorts/", "/live/")):
        video = parts.path.split("/")[2]
    else:
        video = urllib.parse.parse_qs(parts.query).get("v", [""])[0]
    if not video or video == "videoseries":
        return url
    watch = urllib.parse.quote(f"https://www.youtube.com/watch?v={video}", safe="")
    return f"https://www.youtube.com/oembed?format=json&url={watch}"


def check_external(url):
    """Returns (is it certainly dead, what went wrong), or None if the link works."""
    address = youtube_lookup(url)
    parts = urllib.parse.urlsplit(address)
    safe = "/%+()'!,@:;=&$*~?"
    address = urllib.parse.urlunsplit(parts._replace(
        path=urllib.parse.quote(parts.path, safe=safe),
        query=urllib.parse.quote(parts.query, safe=safe),
        fragment=""))
    for attempt in range(3):
        # some servers answer HEAD wrongly, so only believe a failure from GET
        for method in ("HEAD", "GET"):
            request = urllib.request.Request(address, method=method, headers={
                "User-Agent": "Mozilla/5.0 (compatible; link-checker)", "Accept": "*/*"})
            try:
                urllib.request.urlopen(request, timeout=30).close()
                return None
            except urllib.error.HTTPError as error:
                result = (error.code in (404, 410), f"HTTP {error.code}")
            except (OSError, ValueError) as error:
                cause = getattr(error, "reason", error)
                # other certificate errors can be the fault of the computer checking
                bad_certificate = (isinstance(cause, ssl.SSLCertVerificationError)
                                   and cause.verify_code in (10, 62))  # expired, or for another site
                gone = bad_certificate or isinstance(cause, (socket.gaierror, ConnectionRefusedError))
                result = (gone, str(cause))
        time.sleep(2 * (attempt + 1))
    return result


def external_links(site, pages):
    """Addresses on other websites -> the pages using them."""
    ours = SITE_HOSTS | {"localhost", "127.0.0.1", urllib.parse.urlsplit(bucket_host()).hostname}
    found = {}
    for page in pages:
        if page.startswith(UNCHECKED_EXTERNAL):
            continue
        for link in links_in(site / page):
            link = link.strip()
            if link.startswith("//"):
                link = "https:" + link
            try:
                parts = urllib.parse.urlsplit(link)
            except ValueError:
                continue  # the main check reports these
            if parts.scheme in ("http", "https") and parts.hostname and parts.hostname not in ours:
                found.setdefault(link.split("#")[0], set()).add(page)
    return found


def used_on(pages):
    return ", ".join(sorted(pages)[:3]) + (f" and {len(pages) - 3} more" if len(pages) > 3 else "")


def report_external(site, pages):
    links = external_links(site, pages)
    with ThreadPoolExecutor(8) as pool:
        results = {url: result for url, result in zip(links, pool.map(check_external, links)) if result}
    dead = sorted(url for url, (gone, _) in results.items() if gone)
    unsure = sorted(url for url, (gone, _) in results.items() if not gone)

    print(f"Checked {len(links)} links to other websites.")
    for heading, urls in (("dead", dead), ("couldn't be checked (not counted)", unsure)):
        if urls:
            print(f"\n{len(urls)} {heading}:")
            for url in urls:
                print(f"  {url}\n      {results[url][1]}; used by {used_on(links[url])}")

    # shown on the workflow run's page
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
            summary.write(f"Checked {len(links)} links to other websites.\n")
            for heading, urls in (("Dead", dead), ("Couldn't be checked", unsure)):
                if urls:
                    summary.write(f"\n### {heading} ({len(urls)})\n\n")
                    summary.writelines(f"- <{url}>: {results[url][1]}; used by {used_on(links[url])}\n" for url in urls)

    if dead:
        sys.exit(1)
    print("\nNo dead links.")


def main():
    arguments = [a for a in sys.argv[1:] if a != "--external"]
    site = Path(arguments[0] if arguments else "build")
    files = {p.relative_to(site).as_posix() for p in site.rglob("*") if p.is_file()}
    pages = sorted(f for f in files if f.endswith((".html", ".css", MARK_DATA)))
    if "index.html" not in files:
        sys.exit(f"No built site found in '{site}'")

    if not any(p.endswith(MARK_DATA) for p in pages):
        sys.exit(f"The built site has no {MARK_DATA}")

    if "--external" in sys.argv:
        report_external(site, pages)
        return

    bucket = bucket_host()
    broken = {}  # address -> (reason, pages using it)
    remote = {}  # image address -> pages using it
    for page in pages:
        # third-party libraries come with references we don't use
        if page.startswith("assets/bower_components/"):
            continue
        for link in links_in(site / page):
            link = link.strip()
            if link.startswith(bucket):
                address = link.split("#")[0]
                if page not in UNCHECKED_BUCKET_PAGES and address[len(bucket):] not in KNOWN_MISSING:
                    remote.setdefault(address, set()).add(page)
                continue
            try:
                parts = urllib.parse.urlsplit(link)
            except ValueError:
                broken.setdefault(link, ("not a valid address", set()))[1].add(page)
                continue
            if parts.scheme not in ("", "http", "https"):
                continue  # mailto:, data:, javascript: and so on
            # a local `jekyll serve` build points at localhost
            if parts.netloc and parts.hostname not in SITE_HOSTS | {"localhost", "127.0.0.1"}:
                continue
            if not parts.path and not parts.netloc:
                continue  # "#heading" or "?query" on the same page
            path = urllib.parse.unquote(parts.path)
            if parts.netloc or path.startswith("/"):
                target = path.lstrip("/")
            else:
                target = posixpath.join(posixpath.dirname(page), path)
            if target:
                slash = "/" if target.endswith("/") else ""
                target = posixpath.normpath(target) + slash
                target = "" if target in (".", "./") else target
            if not exists(target, files) and (page, link) not in KNOWN_BROKEN:
                broken.setdefault(link, ("not in the built site", set()))[1].add(page)

    with ThreadPoolExecutor(16) as pool:
        for url, reason in zip(remote, pool.map(missing_remotely, remote)):
            if reason:
                broken[url] = (reason, remote[url])

    print(f"Checked {len(pages)} pages, stylesheets and data files, and {len(remote)} hosted files.")
    if not broken:
        print("No broken links or missing images.")
        return
    print(f"\n{len(broken)} broken:")
    for link, (reason, used_by) in sorted(broken.items()):
        print(f"  {link}\n      {reason}; used by {used_on(used_by)}")
    sys.exit(1)


if __name__ == "__main__":
    main()
