"""Read-only health check for an Azure AI Search index built by the SharePoint ingestion pattern.

Checks the index definition (key, fields, vector dimensions, vectorizer, source_url) and the
content (record count, distinct source files, empty chunks, missing links). Optionally compares
indexed files with a list of expected SharePoint paths.

The key is read from the AZURE_SEARCH_API_KEY environment variable and is never printed.
A query key is enough for content checks; reading the index definition needs an admin key.

Usage:
  python check_index.py --endpoint https://<service>.search.windows.net --index <index>
  python check_index.py ... --expected-files 288
  python check_index.py ... --source-list paths.txt      (one SharePoint {FullPath} per line)
  python check_index.py ... --json report.json
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request

API = "2024-07-01"
PAGE = 1000


def fail(msg):
    sys.exit(f"ERROR: {msg}")


def call(endpoint, path, key, body=None):
    url = f"{endpoint.rstrip('/')}{path}{'&' if '?' in path else '?'}api-version={API}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method="POST" if body is not None else "GET",
                                 headers={"api-key": key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read().decode("utf-8-sig"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:300]
        fail(f"{e.code} on {path.split('?')[0]}: {detail}")
    except urllib.error.URLError as e:
        fail(f"cannot reach {endpoint}: {e.reason}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--endpoint", required=True)
    ap.add_argument("--index", required=True)
    ap.add_argument("--expected-files", type=int, help="number of files expected in the library")
    ap.add_argument("--source-list", help="text file of expected SharePoint {FullPath} values")
    ap.add_argument("--skip-definition", action="store_true", help="skip schema checks (query key only)")
    ap.add_argument("--json", help="write the full report to this file")
    args = ap.parse_args()

    key = os.environ.get("AZURE_SEARCH_API_KEY")
    if not key:
        fail("set AZURE_SEARCH_API_KEY in this shell first (do not paste keys into chat)")

    results = []  # (level, check, detail)

    def add(level, check, detail):
        results.append({"level": level, "check": check, "detail": detail})

    if not args.skip_definition:
        idx = call(args.endpoint, f"/indexes('{args.index}')", key)
        fields = {f["name"]: f for f in idx.get("fields", [])}
        key_field = next((f["name"] for f in idx.get("fields", []) if f.get("key")), None)
        add("PASS" if key_field == "chunk_id" else "WARN", "Key field", f"key = {key_field}")
        for name in ("chunk", "title", "parent_id", "text_vector"):
            add("PASS" if name in fields else "FAIL", f"Field {name}", "present" if name in fields else "missing")
        su = fields.get("source_url")
        if su is None:
            add("FAIL", "Field source_url", "missing: add Edm.String, retrievable, then map {Link} in the Logic App")
        else:
            add("PASS" if su.get("retrievable", True) else "FAIL", "Field source_url",
                "retrievable" if su.get("retrievable", True) else "not retrievable")
        tv = fields.get("text_vector", {})
        dims = tv.get("dimensions")
        add("PASS" if dims else "FAIL", "Vector dimensions", f"{dims}")
        vs = idx.get("vectorSearch") or {}
        vectorizers = {v["name"]: v for v in vs.get("vectorizers") or []}
        profiles = {p["name"]: p for p in vs.get("profiles") or []}
        prof = profiles.get(tv.get("vectorSearchProfile"))
        vz = vectorizers.get(prof.get("vectorizer")) if prof else None
        if vz:
            p = vz.get("azureOpenAIParameters") or {}
            add("PASS", "Query vectorizer", f"{vz['name']} ({vz.get('kind')}, deployment {p.get('deploymentId')}, model {p.get('modelName')})")
        else:
            add("FAIL", "Query vectorizer", "text_vector profile has no vectorizer: natural-language vector search from Copilot Studio will fail")

    count = call(args.endpoint, f"/indexes('{args.index}')/docs/$count", key)
    add("INFO", "Records", str(count))

    parents, empty, no_link, skip = {}, [], [], 0
    select = "chunk_id,parent_id,chunk" + ("" if args.skip_definition else ",source_url")
    while True:
        page = call(args.endpoint, f"/indexes('{args.index}')/docs/search", key,
                    {"search": "*", "select": select, "top": PAGE, "skip": skip, "orderby": "chunk_id"})
        docs = page.get("value", [])
        for d in docs:
            parents[d.get("parent_id")] = parents.get(d.get("parent_id"), 0) + 1
            if not (d.get("chunk") or "").strip():
                empty.append(d["chunk_id"])
            if "source_url" in d and not d.get("source_url"):
                no_link.append(d["chunk_id"])
        if len(docs) < PAGE:
            break
        skip += PAGE
        if skip >= 100000:
            add("WARN", "Paging", "stopped at 100,000 records (skip limit); counts below are partial")
            break

    add("INFO", "Distinct source files (parent_id)", str(len(parents)))
    add("PASS" if not empty else "FAIL", "Empty chunks",
        "none" if not empty else f"{len(empty)} (e.g. {empty[0]}): add the empty-text gate and delete these records")
    if not args.skip_definition:
        add("PASS" if not no_link else "FAIL", "Records missing source_url",
            "none" if not no_link else f"{len(no_link)}: re-run the Logic App after mapping {{Link}}")
    if args.expected_files is not None:
        gap = args.expected_files - len(parents)
        add("PASS" if gap == 0 else "FAIL", "Coverage vs expected files",
            f"{len(parents)} of {args.expected_files} indexed" + ("" if gap == 0 else f" ({gap} missing)"))
    if args.source_list:
        expected = {l.strip() for l in open(args.source_list, encoding="utf-8-sig") if l.strip()}
        missing = sorted(expected - set(parents))
        extra = sorted(set(parents) - expected)
        add("PASS" if not missing else "FAIL", "Source list coverage",
            f"{len(expected) - len(missing)} of {len(expected)} indexed; missing: {missing[:10]}{' ...' if len(missing) > 10 else ''}")
        if extra:
            add("WARN", "Indexed but not in source list", f"{len(extra)} (stale or renamed?): {extra[:5]}")

    width = max(len(r["check"]) for r in results)
    for r in results:
        print(f"[{r['level']:<4}] {r['check']:<{width}}  {r['detail']}")
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump({"index": args.index, "results": results, "chunks_per_file": parents}, f, indent=2)
    sys.exit(1 if any(r["level"] == "FAIL" for r in results) else 0)


if __name__ == "__main__":
    main()
