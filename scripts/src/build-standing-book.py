"""One-off: lays out the standing book from the author's text file. Wording is untouched."""
import glob, json, re

lines = [l.strip() for l in open(glob.glob("attached_assets/Pasted-Theoretical*.txt")[0], encoding="utf-8").read().split("\n")]
# The front matter is a run-together contents list; the reader offers a chapter menu instead.
starts = [i for i, l in enumerate(lines) if l.startswith("Chapter 1 ")]
lines = lines[starts[1]:]
first = "Chapter 1 Inferential knowledge and logical dependence"
lines[0:1] = [first, "", lines[0][len(first):].strip()]

blocks, block = [], []
for l in lines + [""]:
    if l:
        block.append(l)
    elif block:
        blocks.append(block)
        block = []

LABEL = re.compile(r"^([A-Z]\w{0,3}\*?:|\(|\d|\[)")
# Lines that look like headings but are really the start of a sentence.
PROSE = ("Freud says that", "Statements of the form", "Ordinarily the meaning", "There are three problems",
         "According to Hempel, if", "If it is always", "According to Hume, we", "For Hempel, as for",
         "P doesn t entail", "Sometimes they turn")

def heading(l):
    return (not l.startswith(PROSE) and len(l) <= 150 and l[0].isupper() and not LABEL.match(l)
            and not re.search(r"[.,;:!)\"'\]]$", l) and len(l.split()) >= 2
            and not re.search(r"\b(and|or|the|of|that|a|is|if|then)$", l))

out = []
def add(text, kind):
    out.append({"text": text, "kind": kind})

for b in blocks:
    while b and (re.match(r"^Chapter \d+ ", b[0]) or (heading(b[0]) and (len(b) == 1 or len(b[1].split()) >= 6))):
        add(b.pop(0), "heading")
    current, words = [], 0
    for l in b:
        if current and words + len(l.split()) > 450:
            add("\n".join(current), "body")
            current, words = [], 0
        current.append(l)
        words += len(l.split())
    if current:
        add("\n".join(current), "body")

notes = [i for i, p in enumerate(out) if p["text"].startswith("[1]") and i > len(out) * 0.9]
if notes:
    out.insert(notes[0], {"text": "Notes", "kind": "heading"})

n = 0
for i, p in enumerate(out):
    p["id"] = f"p{i+1}"
    p["n"] = None
    if p["kind"] == "body":
        n += 1
        p["n"] = n
json.dump(out, open("artifacts/living-book/src/books/theoretical-knowledge.json", "w"), ensure_ascii=False)
print(len(out), n, sum(len(p["text"].split()) for p in out), max(len(p["text"].split()) for p in out))
for p in out:
    if p["kind"] == "heading":
        print(p["id"], p["text"])
