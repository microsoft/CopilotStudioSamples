"""Apply the known fixes to a Logic App created by the Azure AI Search Import data wizard
(SharePoint source, RAG scenario).

Input: the JSON copied from the Logic App designer's Code view (with or without the outer
"definition" wrapper). Output: a patched copy. The input file is never modified.

Fixes applied (each is idempotent):
  1. Get files (properties only): viewScopeOption = RecursiveAll (Include Nested Items = Yes).
  2. chunk_id: URL-safe base64 of {FullPath} plus the chunk index. The template default
     concat({Name}, index) fails on periods and collides on duplicate filenames.
  3. source_url: mapped from the SharePoint {Link} column (skip with --no-source-url).
  4. Empty-text gate: chunk, embed, and index run only when Parse a document returned text.
     Files with no text (scanned PDFs, images) go to a "No_extracted_text" Compose instead.

Usage:
  python patch_workflow.py wizard-codeview.json patched.json
"""
import argparse
import json
import sys
from pathlib import Path

GATE = "Has_extracted_text"


def fail(msg):
    sys.exit(f"ERROR: {msg}")


def walk(actions):
    """Yield (name, action, containing_dict) for every action, depth first."""
    for name, action in list(actions.items()):
        yield name, action, actions
        if isinstance(action.get("actions"), dict):
            yield from walk(action["actions"])
        if isinstance(action.get("else"), dict) and isinstance(action["else"].get("actions"), dict):
            yield from walk(action["else"]["actions"])


def find_one(actions, predicate, label):
    hits = [(n, a, c) for n, a, c in walk(actions) if predicate(n, a)]
    if len(hits) != 1:
        fail(f"expected exactly one {label}, found {len(hits)}. Is this an Import data wizard Logic App?")
    return hits[0]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input")
    ap.add_argument("output")
    ap.add_argument("--no-source-url", action="store_true", help="do not add the source_url mapping")
    args = ap.parse_args()

    src = Path(args.input)
    dst = Path(args.output)
    if src.resolve() == dst.resolve():
        fail("output must be a different file from input")
    doc = json.loads(src.read_text(encoding="utf-8-sig"))
    definition = doc.get("definition", doc)
    actions = definition.get("actions")
    if not isinstance(actions, dict):
        fail("no 'actions' object found")

    changes = []

    # 1. Include nested items
    _, getfiles, _ = find_one(
        actions,
        lambda n, a: a.get("type") == "ApiConnection" and str(a.get("inputs", {}).get("path", "")).endswith("/getfileitems"),
        "SharePoint 'Get files (properties only)' action",
    )
    queries = getfiles["inputs"].setdefault("queries", {})
    if queries.get("viewScopeOption") != "RecursiveAll":
        queries["viewScopeOption"] = "RecursiveAll"
        changes.append("Get files: Include Nested Items = Yes (viewScopeOption RecursiveAll)")

    # Loop name used in expressions
    loop_name, _, _ = find_one(actions, lambda n, a: a.get("type") == "Foreach", "For each loop")
    item = f"items('{loop_name}')"

    # 2 and 3. Field mapping
    _, select, _ = find_one(
        actions,
        lambda n, a: a.get("type") == "Select" and isinstance(a.get("inputs", {}).get("select"), dict)
        and "chunk_id" in a["inputs"]["select"],
        "Select action that maps chunk_id",
    )
    mapping = select["inputs"]["select"]
    chunk_id = (
        "@{concat('c_', replace(replace(replace(base64(" + item + "?['{FullPath}']), '+', '-'), '/', '_'), '=', ''), "
        "'_', string(item()))}"
    )
    if mapping.get("chunk_id") != chunk_id:
        mapping["chunk_id"] = chunk_id
        changes.append("chunk_id: URL-safe base64 of {FullPath} + chunk index")
    if not args.no_source_url:
        source_url = "@{" + item + "?['{Link}']}"
        if mapping.get("source_url") != source_url:
            mapping["source_url"] = source_url
            changes.append("source_url: mapped from SharePoint {Link} (add the field to the index first)")

    # 4. Empty-text gate
    parse_name, _, container = find_one(actions, lambda n, a: a.get("type") == "ParseDocument", "Parse a document action")
    if GATE not in container:
        chunk_name = next((n for n, a in container.items() if a.get("type") == "ChunkText"), None)
        if chunk_name is None:
            fail("Chunk text is not a sibling of Parse a document; cannot add the gate safely")
        # Everything except Parse a document and the actions it depends on moves into the gate.
        upstream = set()
        frontier = [parse_name]
        while frontier:
            cur = frontier.pop()
            for dep in container[cur].get("runAfter", {}):
                if dep in container and dep not in upstream:
                    upstream.add(dep)
                    frontier.append(dep)
        stay = upstream | {parse_name}
        moved = {n: a for n, a in container.items() if n not in stay}
        if chunk_name not in moved:
            fail("unexpected action order around Chunk text")
        moved[chunk_name]["runAfter"] = {}
        for n in moved:
            del container[n]
        container[GATE] = {
            "type": "If",
            "expression": {"and": [{"greater": [
                f"@length(trim(coalesce(body('{parse_name}')?['text'],'')))", 0]}]},
            "actions": moved,
            "else": {"actions": {"No_extracted_text": {
                "type": "Compose",
                "inputs": f"@concat('No extracted text: ', {item}?['{{FullPath}}'])",
                "runAfter": {},
            }}},
            "runAfter": {parse_name: ["Succeeded"]},
        }
        changes.append(f"Empty-text gate: {', '.join(moved)} now run only when text was extracted")

    dst.write_text(json.dumps(doc, indent=4), encoding="utf-8")
    if changes:
        print("Applied:")
        for c in changes:
            print(f"  - {c}")
    else:
        print("No changes needed: all fixes already present.")
    print(f"Wrote {dst}")
    print("Next: paste into Code view, Save, then switch every SharePoint action to your own connection.")


if __name__ == "__main__":
    main()
