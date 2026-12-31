"""Tests for scripts/upload_images.py. Nothing here reaches AWS or the real image folder.

    python -m unittest discover tests      # needs Pillow
"""
import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import upload_images  # noqa: E402


def picture(path, size=(4, 3), mode="RGB", **options):
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new(mode, size).save(path, **options)
    return path


class Folders(unittest.TestCase):
    """An image folder and a repository of one's own for each test."""

    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        self.images = root / "images"
        self.repository = root / "repository"
        self.posts = self.repository / "_posts"
        self.sizes = self.repository / "_data" / "image-sizes.json"
        for folder in (self.images, self.posts, self.sizes.parent):
            folder.mkdir(parents=True)
        self.patch(upload_images, "REPOSITORY", self.repository)
        self.patch(upload_images, "SIZES", self.sizes)
        self.output = io.StringIO()
        redirect = contextlib.redirect_stdout(self.output)
        redirect.__enter__()
        self.addCleanup(redirect.__exit__, None, None, None)

    def patch(self, target, name, value):
        patcher = mock.patch.object(target, name, value)
        patcher.start()
        self.addCleanup(patcher.stop)

    def post(self, text):
        (self.posts / "2026-01-01-post.md").write_text(text, encoding="utf-8")


class Converting(Folders):
    def test_finds_png_files_with_no_webp(self):
        wanted = picture(self.images / "a" / "one.png")
        picture(self.images / "two.PNG", format="PNG")
        picture(self.images / "Two.webp")
        picture(self.images / "assets" / "old.png")
        self.assertEqual(upload_images.unconverted(self.images, ["assets"]), [wanted])

    def test_writes_a_webp_and_keeps_the_png(self):
        png = picture(self.images / "one.png")
        upload_images.convert(png)
        self.assertTrue(png.exists())
        with Image.open(self.images / "one.webp") as webp:
            self.assertEqual((webp.format, webp.size), ("WEBP", (4, 3)))
        self.assertEqual(list(self.images.glob("*.tmp")), [])

    def test_leaves_animations_alone(self):
        png = self.images / "moving.png"
        Image.new("RGB", (4, 4), "red").save(png, save_all=True, append_images=[Image.new("RGB", (4, 4), "blue")])
        with self.assertRaisesRegex(ValueError, "animated"):
            upload_images.convert(png)
        self.assertFalse(png.with_suffix(".webp").exists())


class Sizes(Folders):
    def recorded(self):
        return json.loads(self.sizes.read_text(encoding="utf-8"))

    def test_finds_the_pictures_posts_use(self):
        self.post("---\nheader: thumbnails/head.webp\n---\n![a]({{ site.img_url }}/a/one.webp)\n"
                  '<img src="{{site.img_url}}/two%20words.webp">\n')
        self.assertEqual(upload_images.used_pictures(self.posts.iterdir()),
                         ["a/one.webp", "thumbnails/head.webp", "two%20words.webp"])

    def test_records_width_and_height(self):
        picture(self.images / "two words.webp", (7, 5))
        self.post('<img src="{{ site.img_url }}/two%20words.webp">')
        upload_images.record_sizes(self.images, dry_run=False)
        self.assertEqual(self.recorded(), {"two%20words.webp": [7, 5]})

    def test_records_the_pictures_on_sized_pages_too(self):
        picture(self.images / "record.webp", (6, 2))
        page = self.repository / "pages" / "records.md"
        page.parent.mkdir()
        page.write_text('<img src="{{ site.img_url }}/record.webp" />', encoding="utf-8")
        upload_images.record_sizes(self.images, dry_run=False)
        self.assertEqual(self.recorded(), {"record.webp": [6, 2]})

    def test_keeps_the_size_of_a_picture_no_longer_in_the_folder(self):
        self.sizes.write_text('{"kept.webp": [1, 2], "unused.webp": [3, 4]}', encoding="utf-8")
        self.post("![a]({{ site.img_url }}/kept.webp) ![b]({{ site.img_url }}/nowhere.webp)")
        upload_images.record_sizes(self.images, dry_run=False)
        self.assertEqual(self.recorded(), {"kept.webp": [1, 2]})
        self.assertIn("no size for nowhere.webp", self.output.getvalue())

    def test_dry_run_writes_nothing(self):
        picture(self.images / "one.webp")
        self.post("![a]({{ site.img_url }}/one.webp)")
        upload_images.record_sizes(self.images, dry_run=True)
        self.assertFalse(self.sizes.exists())


class Running(Folders):
    def run_script(self, *arguments, signed_in=True):
        """Runs the script with the AWS tool stood in for, and returns the commands it asked for."""
        run = mock.Mock(return_value=mock.Mock(returncode=0 if signed_in else 1))
        with mock.patch.object(upload_images.subprocess, "run", run), \
                mock.patch.object(upload_images.shutil, "which", return_value="aws"), \
                mock.patch.object(sys, "argv", ["upload_images.py", "--folder", str(self.images), "--jobs", "1", *arguments]):
            upload_images.main()
        return [call.args[0] for call in run.call_args_list]

    def test_dry_run_changes_nothing_here_or_in_the_bucket(self):
        picture(self.images / "one.png")
        self.post("![a]({{ site.img_url }}/one.png)")
        commands = self.run_script("--dry-run")
        uploads = [c for c in commands if "sync" in c]
        self.assertEqual(len(uploads), 2)
        for command in uploads:
            self.assertIn("--dryrun", command)
        self.assertFalse((self.images / "one.webp").exists())
        self.assertFalse(self.sizes.exists())

    def test_no_upload_never_calls_aws(self):
        self.assertEqual(self.run_script("--no-upload"), [])

    def test_stops_when_not_signed_in(self):
        with self.assertRaisesRegex(SystemExit, "Not signed in"):
            self.run_script(signed_in=False)

    def test_old_copies_are_left_out_unless_asked_for(self):
        for include, expected in ((False, True), (True, False)):
            arguments = ["--include-old-copies"] if include else []
            commands = [c for c in self.run_script(*arguments) if "sync" in c]
            self.assertEqual(all("assets/*" in c and "_data/*" in c for c in commands), expected)

    def test_webp_is_uploaded_labelled_as_an_image(self):
        others, webp = upload_images.sync_commands(self.images, [], dry_run=False)
        self.assertNotIn("--dryrun", others + webp)
        self.assertEqual(webp[-2:], ["--content-type", "image/webp"])
        self.assertNotIn("--delete", others + webp)


if __name__ == "__main__":
    unittest.main()
