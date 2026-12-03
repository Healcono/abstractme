#!/usr/bin/env python3
"""Builds data/papers.json for Abstractme from OpenAlex (https://openalex.org).

Run it yourself on a computer that can reach api.openalex.org, then put the output in
abstractme/data/papers.json (or import it from the extension's settings page).

  python3 build_papers.py --find "Tarbiat Modares University"          # list institution ids
  python3 build_papers.py --institution I123456789 --from-year 2018 --email you@example.com

Only papers that have an abstract and are not flagged as retracted are kept.
Check the institution id and a few papers you know before trusting the file.
"""
import argparse, json, sys, time, urllib.parse, urllib.request

API = "https://api.openalex.org"


def get_json(url, fetch=None):
    if fetch:
        return fetch(url)
    req = urllib.request.Request(url, headers={"User-Agent": "abstractme-build"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def rebuild_abstract(inv):
    """OpenAlex stores abstracts as {word: [positions]}; put the words back in order."""
    if not inv:
        return ""
    words = {}
    for w, pos in inv.items():
        for p in pos:
            words[p] = w
    return " ".join(words[i] for i in sorted(words))


def clean_doi(d):
    if not d:
        return ""
    return d.replace("https://doi.org/", "").replace("http://doi.org/", "")


def to_paper(w):
    abstract = rebuild_abstract(w.get("abstract_inverted_index"))
    if len(abstract) < 100 or w.get("is_retracted"):
        return None
    src = ((w.get("primary_location") or {}).get("source") or {}).get("display_name") or ""
    authors = [(a.get("author") or {}).get("display_name", "") for a in w.get("authorships", [])]
    authors = [a for a in authors if a]
    return {
        "title": w.get("display_name") or "",
        "abstract": abstract,
        "authors": authors,
        "journal": src,
        "year": str(w.get("publication_year") or ""),
        "doi": clean_doi(w.get("doi")),
    }


def find_institutions(name, fetch=None):
    j = get_json(f"{API}/institutions?search={urllib.parse.quote(name)}&per-page=10", fetch)
    return [(i["id"].rsplit("/", 1)[-1], i.get("display_name"), i.get("country_code"), i.get("works_count")) for i in j.get("results", [])]


def build(inst, from_year, email, fetch=None, limit=None, sleep=0.1):
    flt = f"authorships.institutions.id:{inst},has_abstract:true,is_retracted:false,from_publication_date:{from_year}-01-01"
    cursor, out, seen = "*", [], set()
    sel = "id,doi,display_name,publication_year,authorships,primary_location,abstract_inverted_index,is_retracted"
    while cursor:
        url = f"{API}/works?filter={flt}&select={sel}&per-page=200&cursor={urllib.parse.quote(cursor)}"
        if email:
            url += "&mailto=" + urllib.parse.quote(email)
        j = get_json(url, fetch)
        for w in j.get("results", []):
            p = to_paper(w)
            key = (p or {}).get("doi") or (p or {}).get("title")
            if p and key not in seen:
                seen.add(key)
                out.append(p)
        cursor = (j.get("meta") or {}).get("next_cursor")
        if not j.get("results") or (limit and len(out) >= limit):
            break
        time.sleep(sleep)
    return out[:limit] if limit else out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--find")
    ap.add_argument("--institution")
    ap.add_argument("--from-year", type=int, default=2018)
    ap.add_argument("--email", default="")
    ap.add_argument("--out", default="papers.json")
    a = ap.parse_args()
    if a.find:
        for row in find_institutions(a.find):
            print(*row, sep="\t")
        return
    if not a.institution:
        sys.exit("Give --institution (find it with --find).")
    papers = build(a.institution, a.from_year, a.email)
    json.dump(papers, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"wrote {len(papers)} papers to {a.out}")


if __name__ == "__main__":
    main()
