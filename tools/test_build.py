import json, sys, unittest
sys.path.insert(0, __import__("os").path.dirname(__file__))
import build_papers as b

LONG = "word " * 30
def work(i, abstract=True, retracted=False, doi=True):
    inv = {w: [k] for k, w in enumerate(("alpha beta " * 30).split())} if abstract else None
    # inverted index maps each distinct word to all its positions
    inv2 = {}
    for k, w in enumerate(("alpha beta " * 30).split()):
        inv2.setdefault(w, []).append(k)
    return {"display_name": f"Paper {i}", "doi": f"https://doi.org/10.1000/p{i}" if doi else None, "publication_year": 2022,
            "authorships": [{"author": {"display_name": "A One"}}, {"author": {"display_name": "B Two"}}],
            "primary_location": {"source": {"display_name": "J Test"}}, "abstract_inverted_index": inv2 if abstract else None, "is_retracted": retracted}

class T(unittest.TestCase):
    def test_rebuild(self):
        self.assertEqual(b.rebuild_abstract({"hello": [0, 2], "big": [1], "world": [3]}), "hello big hello world")
        self.assertEqual(b.rebuild_abstract(None), "")
    def test_to_paper(self):
        p = b.to_paper(work(1))
        self.assertEqual((p["doi"], p["journal"], p["year"], p["authors"]), ("10.1000/p1", "J Test", "2022", ["A One", "B Two"]))
        self.assertTrue(p["abstract"].startswith("alpha beta alpha beta"))
        self.assertIsNone(b.to_paper(work(2, abstract=False)))
        self.assertIsNone(b.to_paper(work(3, retracted=True)))
    def test_build_paging_and_dedupe(self):
        pages = {"*": {"results": [work(1), work(2), work(1)], "meta": {"next_cursor": "c2"}},
                 "c2": {"results": [work(3), work(4, retracted=True)], "meta": {"next_cursor": None}}}
        calls = []
        def fetch(url):
            calls.append(url)
            cur = url.split("cursor=")[1].split("&")[0]
            return pages[cur.replace("%2A", "*")]
        out = b.build("I1", 2020, "me@x.org", fetch=fetch, sleep=0)
        self.assertEqual([p["doi"] for p in out], ["10.1000/p1", "10.1000/p2", "10.1000/p3"])
        self.assertIn("authorships.institutions.id:I1", calls[0]); self.assertIn("mailto=me%40x.org", calls[0])
    def test_find(self):
        r = b.find_institutions("x", fetch=lambda u: {"results": [{"id": "https://openalex.org/I99", "display_name": "Tarbiat Modares University", "country_code": "IR", "works_count": 5}]})
        self.assertEqual(r[0][:2], ("I99", "Tarbiat Modares University"))

unittest.main()
