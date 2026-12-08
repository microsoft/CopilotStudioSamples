"""Retrieval test: run each answer-key question as a natural-language vector query against the
index (the same query type the Copilot Studio connector tool uses) and report whether the
expected document is in the top k.

This isolates retrieval from the agent: if the right chunk is not returned here, no instruction
change will fix the answer.

The key is read from AZURE_SEARCH_API_KEY and is never printed. A query key is enough.

Usage:
  python query_test.py --endpoint https://<service>.search.windows.net --index <index> \
      --answer-key answer-key.csv [--k 5] [--out retrieval-results.csv]

Answer-key columns used: case_id, question, expected_document, should_abstain.
expected_document may list several files separated by '+'; a match is any parent_id ending
with one of them.
"""
import argparse
import csv
import json
import os
import sys
import urllib.error
import urllib.request

API = "2024-07-01"


def fail(msg):
    sys.exit(f"ERROR: {msg}")


def search(endpoint, index, key, text, k):
    body = {"select": "title,parent_id,source_url", "top": k,
            "vectorQueries": [{"kind": "text", "text": text, "fields": "text_vector", "k": k}]}
    req = urllib.request.Request(
        f"{endpoint.rstrip('/')}/indexes('{index}')/docs/search?api-version={API}",
        data=json.dumps(body).encode(), method="POST",
        headers={"api-key": key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read()).get("value", [])
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:300]
        if "vectorizer" in detail.lower():
            fail("the index has no query vectorizer on text_vector. Add one, then re-run.")
        fail(f"{e.code}: {detail}")
    except urllib.error.URLError as e:
        fail(f"cannot reach {endpoint}: {e.reason}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--endpoint", required=True)
    ap.add_argument("--index", required=True)
    ap.add_argument("--answer-key", required=True)
    ap.add_argument("--k", type=int, default=5)
    ap.add_argument("--out", default="retrieval-results.csv")
    args = ap.parse_args()
    key = os.environ.get("AZURE_SEARCH_API_KEY")
    if not key:
        fail("set AZURE_SEARCH_API_KEY in this shell first (do not paste keys into chat)")

    with open(args.answer_key, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    for col in ("case_id", "question", "expected_document", "should_abstain"):
        if rows and col not in rows[0]:
            fail(f"answer key is missing column '{col}'")

    out, misses = [], 0
    for r in rows:
        hits = search(args.endpoint, args.index, key, r["question"], args.k)
        abstain = r["should_abstain"].strip().lower() in ("yes", "true", "y", "1")
        targets = [t.strip().replace("\\", "/") for t in r["expected_document"].split("+") if t.strip()]
        rank = next((i + 1 for i, h in enumerate(hits)
                     if any((h.get("parent_id") or "").replace("\\", "/").endswith(t) for t in targets)), None)
        top = hits[0] if hits else {}
        if abstain:
            verdict = "ABSTAIN-CASE"
        elif rank:
            verdict = "HIT"
        else:
            verdict = "MISS"
            misses += 1
        out.append({"case_id": r["case_id"], "verdict": verdict, "expected_rank": rank or "",
                    "top_score": f"{top.get('@search.score', 0):.3f}" if hits else "",
                    "top_title": top.get("title", ""),
                    "top_k_titles": " | ".join(h.get("title", "") for h in hits)})
        print(f"{r['case_id']:<6} {verdict:<12} rank={rank or '-':<3} top={out[-1]['top_score']:<6} {out[-1]['top_title']}")

    with open(args.out, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0].keys()))
        w.writeheader()
        w.writerows(out)
    print(f"\n{len(out) - misses} of {len(out)} cases OK at k={args.k}. Details: {args.out}")
    print("ABSTAIN-CASE rows: compare top_score with answered cases; the agent instructions must abstain.")
    sys.exit(1 if misses else 0)


if __name__ == "__main__":
    main()
