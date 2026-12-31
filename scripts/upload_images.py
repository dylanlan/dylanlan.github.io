"""Make WebP copies of the PNG images, record picture sizes, then upload the image folder to S3.

    python scripts/upload_images.py --dry-run   # say what would happen, change nothing
    python scripts/upload_images.py             # convert, then upload
    python scripts/upload_images.py --include-old-copies   # assets and _data too

Needs Pillow (pip install pillow) and the AWS CLI, signed in (aws login).

Converting: every PNG without a WebP of the same name beside it gets one, and the
PNG is kept. Both a lossless and a high quality lossy version are tried. Lossless
is used unless it is much bigger.

Sizes: the width and height of every picture the posts use are written to
_data/image-sizes.json, so that pages keep room for them while they load. Run this
again after adding pictures to a post (--no-upload is enough if they are uploaded).

The assets and _data subfolders hold old copies from this repository, so both steps
leave them out unless --include-old-copies is given.

Uploading: the folder goes to the site's folder in the bucket, the img_url
in _config.yml. Nothing is ever deleted from the bucket. A file is uploaded if it is new or its
size differs; times are ignored, as downloaded copies all look newer. To replace a
file with another of exactly the same size, upload it by hand.
"""
import argparse
import io
import json
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path
from urllib.parse import unquote

REPOSITORY = Path(__file__).resolve().parent.parent
SIZES = REPOSITORY / "_data" / "image-sizes.json"
# pages whose pictures get their sizes recorded, as every post's do
SIZED_PAGES = ["pages/records.md"]
# how posts name a picture: in the text, and the header in their front matter
PICTURES = [re.compile(r'\{\{\s*site\.img_url\s*\}\}/([^)"\s]+)'), re.compile(r"^header:[ \t]*[\"']?([^\"'\s]+)", re.M)]

FOLDER = Path(r"F:\DA Screenshots\darkages-site-images")
SITE = "s3://darkages-screenshot-archive/dylanlan-projects/ninja-site"

# lossy quality, and how much bigger a lossless copy may be and still be preferred
QUALITY = 92
LOSSLESS_ALLOWANCE = 1.25
# old copies from the repository, which the site doesn't load from the bucket
OLD_COPIES = ["assets", "_data"]
JUNK = ["*Thumbs.db", "*desktop.ini", "*.DS_Store", "*.tmp"]


def unconverted(folder, skip):
    """The PNGs with no WebP beside them."""
    found = []
    for directory, subfolders, files in os.walk(folder):
        here = Path(directory).relative_to(folder)
        subfolders[:] = [s for s in subfolders if (here / s).as_posix() not in skip]
        names = {f.lower() for f in files}
        for name in files:
            stem, extension = os.path.splitext(name)
            if extension.lower() == ".png" and f"{stem.lower()}.webp" not in names:
                found.append(Path(directory) / name)
    return sorted(found)


def encode(image, **options):
    out = io.BytesIO()
    image.save(out, "WEBP", method=6, icc_profile=image.info.get("icc_profile"), **options)
    return out.getvalue()


def convert(png):
    """Writes the WebP beside a PNG. Returns (PNG size, WebP size, was it lossless)."""
    from PIL import Image

    with Image.open(png) as image:
        if getattr(image, "is_animated", False):
            raise ValueError("animated, so left alone")
        if image.mode not in ("RGB", "RGBA"):
            transparent = "A" in image.mode or "transparency" in image.info
            image = image.convert("RGBA" if transparent else "RGB")
        lossy = encode(image, quality=QUALITY, alpha_quality=100)
        # for lossless, "quality" is how hard to try
        lossless = encode(image, lossless=True, quality=80)

    use_lossless = len(lossless) <= len(lossy) * LOSSLESS_ALLOWANCE
    data = lossless if use_lossless else lossy
    webp = png.with_suffix(".webp")
    # so that stopping halfway never leaves a broken .webp behind
    partial = webp.with_suffix(".webp.tmp")
    partial.write_bytes(data)
    partial.replace(webp)
    return png.stat().st_size, len(data), use_lossless


def convert_all(pngs, jobs):
    before = after = lossless = 0
    failed = []
    with ProcessPoolExecutor(jobs) as pool:
        futures = {pool.submit(convert, png): png for png in pngs}
        for done, future in enumerate(as_completed(futures), 1):
            try:
                old, new, was_lossless = future.result()
                before, after, lossless = before + old, after + new, lossless + was_lossless
            except Exception as error:  # one bad file shouldn't stop the rest
                failed.append((futures[future], error))
            if done % 100 == 0 or done == len(pngs):
                print(f"  {done} of {len(pngs)}", flush=True)
    converted = len(pngs) - len(failed)
    print(f"Converted {converted} ({lossless} lossless): {before / 1e6:.0f} MB of PNG -> {after / 1e6:.0f} MB of WebP")
    for png, error in failed:
        print(f"  could not convert {png}: {error}")


def used_pictures(files):
    """The picture paths, relative to img_url, that the posts and pages use."""
    found = set()
    for file in files:
        text = file.read_text(encoding="utf-8")
        for pattern in PICTURES:
            found.update(pattern.findall(text))
    return sorted(found)


def record_sizes(folder, dry_run):
    """Writes the [width, height] of each picture the posts and SIZED_PAGES use to SIZES."""
    from PIL import Image

    old = json.loads(SIZES.read_text(encoding="utf-8")) if SIZES.exists() else {}
    sizes = {}
    missing = []
    pages = [REPOSITORY / page for page in SIZED_PAGES if (REPOSITORY / page).is_file()]
    for name in used_pictures([*(REPOSITORY / "_posts").iterdir(), *pages]):
        file = folder / unquote(name)
        if file.is_file():
            with Image.open(file) as image:
                sizes[name] = list(image.size)
        elif name in old:
            sizes[name] = old[name]
        else:
            missing.append(name)

    changed = sum(old.get(name) != size for name, size in sizes.items()) + len(old.keys() - sizes.keys())
    print(f"Picture sizes: {len(sizes)} recorded, {changed} changed")
    for name in missing:
        print(f"  no size for {name}: it is not in {folder}")
    if changed and not dry_run:
        # one picture to a line, so that changes are easy to read
        lines = ",\n".join(f"  {json.dumps(name)}: {json.dumps(size)}" for name, size in sizes.items())
        SIZES.write_text(f"{{\n{lines}\n}}\n", encoding="utf-8", newline="\n")


def sync_commands(folder, skip, dry_run):
    """The `aws s3 sync` commands to run."""
    excluded = JUNK + [f"{s}/*" for s in skip]
    base = ["aws", "s3", "sync", str(folder), SITE, "--size-only", "--no-progress"]
    if dry_run:
        base.append("--dryrun")
    leave_out = [word for pattern in excluded for word in ("--exclude", pattern)]
    # WebP on its own, as the AWS tool doesn't always label it as an image
    return [base + leave_out + ["--exclude", "*.webp"],
            base + ["--exclude", "*", "--include", "*.webp"] + leave_out + ["--content-type", "image/webp"]]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--folder", type=Path, default=FOLDER, help="the images (default: %(default)s)")
    parser.add_argument("--dry-run", action="store_true", help="change nothing, only say what would happen")
    parser.add_argument("--no-upload", action="store_true", help="only convert")
    parser.add_argument("--skip", nargs="+", default=[], metavar="SUBFOLDER",
                        help="more subfolders to leave out of both steps")
    parser.add_argument("--include-old-copies", action="store_true",
                        help=f"don't leave out {' and '.join(OLD_COPIES)}, as happens otherwise")
    parser.add_argument("--jobs", type=int, default=os.cpu_count(), help="images converted at once")
    args = parser.parse_args()
    skip = [s.replace("\\", "/").strip("/") for s in args.skip]
    if not args.include_old_copies:
        skip += [s for s in OLD_COPIES if s not in skip]

    if not args.folder.is_dir():
        sys.exit(f"No folder at {args.folder}")
    if not args.no_upload:
        if not shutil.which("aws"):
            sys.exit("The AWS CLI is not installed")
        # ask before converting for ages, not after
        if subprocess.run(["aws", "sts", "get-caller-identity"], capture_output=True).returncode:
            sys.exit("Not signed in to AWS. Run `aws login`, or use --no-upload to only convert.")

    if skip:
        print(f"Leaving out: {', '.join(skip)}")
    pngs = unconverted(args.folder, skip)
    size = sum(p.stat().st_size for p in pngs) / 1e6
    print(f"{len(pngs)} PNGs without a WebP copy ({size:.0f} MB)")
    try:
        import PIL  # noqa: F401
    except ImportError:
        sys.exit("Pillow is not installed: pip install pillow")
    if pngs and not args.dry_run:
        convert_all(pngs, args.jobs)
    record_sizes(args.folder, args.dry_run)

    if args.no_upload:
        return
    for command in sync_commands(args.folder, skip, args.dry_run):
        print(f"\nUploading {'WebP' if '--include' in command else 'other files'} to {SITE}", flush=True)
        if subprocess.run(command).returncode:
            sys.exit("The upload failed; run this again to carry on")


if __name__ == "__main__":
    main()
