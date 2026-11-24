"""Convert an answer key into a Copilot Studio Evaluation test-set CSV.

Copilot Studio imports two columns: "Question" and "Expected response". Abstain rows get the
abstain phrase, which must match the phrase in the agent instructions exactly.

Usage:
  python make_eval_csv.py answer-key.csv eval-test-set.csv \
      [--abstain "I could not find this in the engineering documents."]
"""
import argparse
import csv
import sys

DEFAULT_ABSTAIN = "I could not find this in the engineering documents."


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("answer_key")
    ap.add_argument("output")
    ap.add_argument("--abstain", default=DEFAULT_ABSTAIN)
    args = ap.parse_args()
    with open(args.answer_key, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    if not rows:
        sys.exit("ERROR: answer key is empty")
    for col in ("question", "expected_answer", "should_abstain"):
        if col not in rows[0]:
            sys.exit(f"ERROR: answer key is missing column '{col}'")
    with open(args.output, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Question", "Expected response"])
        for r in rows:
            abstain = r["should_abstain"].strip().lower() in ("yes", "true", "y", "1")
            w.writerow([r["question"], args.abstain if abstain else r["expected_answer"]])
    print(f"Wrote {len(rows)} cases to {args.output}")


if __name__ == "__main__":
    main()
