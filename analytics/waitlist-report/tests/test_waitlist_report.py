"""python -m unittest discover -s analytics/waitlist-report/tests -v"""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import bk_waitlist_report as R  # noqa: E402


class Sample(unittest.TestCase):
    def setUp(self):
        self.doc = R.sample_doc("2027-01-03")
        self.plan = R.load_plan()

    def test_shape_matches_the_store_function(self):
        d = self.doc
        self.assertEqual(d["schema"], R.SCHEMA)
        for k in ("status", "traffic", "list", "funnel", "attribution", "preorders", "conversion", "email", "series"):
            self.assertIn(k, d)
        self.assertEqual(len(d["series"]), 28)
        self.assertEqual(d["preorders"]["units"], sum(b["units"] for b in d["preorders"]["by_product"]))
        self.assertEqual(d["preorders"]["units"], d["preorders"]["units_on_list"] + d["preorders"]["units_off_list"])
        self.assertEqual(d["series"][-1]["list_size"], d["list"]["size_end_of_day"])
        self.assertTrue(d["sample"])

    def test_flags_and_targets(self):
        a = R.analyse(self.doc, self.plan)
        codes = {f["code"] for f in a["flags"]}
        self.assertIn("sample", codes)
        self.assertIn("no_release", codes)
        self.assertEqual(a["flags"][0]["code"], "sample")
        self.assertIsNone(a["days_to_first_bake"])                 # no release in the store, no date in the plan
        d = json.loads(json.dumps(self.doc)); d["status"]["next_release"] = {"title": "First Bake", "opens_at": "2027-01-10T00:00:00Z"}
        self.assertEqual(R.analyse(d, self.plan)["days_to_first_bake"], 7)
        self.assertEqual(len(a["targets"]), 2)
        self.assertEqual(a["release_capacity_units"], 87)   # the six home-line items the live store sells in Phase 1

    def test_writes_md_docx_pdf_without_personal_data(self):
        with tempfile.TemporaryDirectory() as t:
            files = R.run(self.doc, Path(t), ["md", "docx", "pdf"], review=True, plan=self.plan)
            names = {f.suffix for f in files}
            self.assertTrue({".md", ".docx", ".pdf", ".json", ".png"} <= names)
            md = next(f for f in files if f.suffix == ".md").read_text()
            self.assertIn("SAMPLE DATA", md)
            self.assertIn("Appendix: waitlist and pre-order protocol review", md)
            self.assertNotRegex(md, r"[\w.]+@[\w.]+\.\w+")
            self.assertGreater(next(f for f in files if f.suffix == ".pdf").stat().st_size, 20_000)

    def test_live_report_without_sample_banner(self):
        d = json.loads(json.dumps(self.doc)); d["sample"] = False
        a = R.analyse(d, self.plan)
        self.assertNotIn("sample", {f["code"] for f in a["flags"]})


class Live(unittest.TestCase):
    def test_fetch_sends_key_only_in_headers(self):
        seen = {}
        class Resp:
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self): return json.dumps({"schema": R.SCHEMA}).encode()
        def fake(req, timeout):
            seen["url"], seen["headers"], seen["body"] = req.full_url, dict(req.header_items()), req.data
            return Resp()
        with mock.patch("urllib.request.urlopen", fake):
            R.fetch_live("https://x.supabase.co/", "sb_secret_abc", "2027-01-03")
        self.assertEqual(seen["url"], "https://x.supabase.co/rest/v1/rpc/bk_waitlist_report_json")
        self.assertEqual(seen["headers"]["Apikey"], "sb_secret_abc")
        self.assertNotIn("Authorization", seen["headers"])
        self.assertEqual(json.loads(seen["body"]), {"p_day": "2027-01-03"})

    def test_wrong_answer_is_refused(self):
        class Resp:
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self): return b'{"hello": 1}'
        with mock.patch("urllib.request.urlopen", lambda r, timeout: Resp()):
            with self.assertRaises(SystemExit):
                R.fetch_live("https://x.supabase.co", "eyJ.k", None)


if __name__ == "__main__":
    unittest.main()
