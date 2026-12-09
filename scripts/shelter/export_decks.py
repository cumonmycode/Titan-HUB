"""Выгружает комплекты «Убежища» в JSON так же, как build_print.build_kit (тот же seed и порядок)."""
import json, os, random, sys

src, out = sys.argv[1], sys.argv[2]
sys.path.insert(0, src)
os.chdir(src)
import build_print as bp
import data, data18, data18c, data18x

KEYS = ["PROF", "HEALTH", "HOBBY", "PHOBIA", "TRAIT", "BAG", "FACT", "SPECIAL"]

def kit(sources, sets, adult, cats, shelters):
    rng = random.Random(bp.SEED)
    decks = {"BIO": [bp.biology(rng, adult) for _ in range(sets)]}
    for key in KEYS:
        items = bp.merged(sources, key)[:sets]
        rng.shuffle(items)
        decks[key] = items
    decks["SHELTER"] = shelters[:sets]
    def card(key, text):
        c = {"text": text}
        n = bp.notes(text, key)
        if n: c["notes"] = n
        if key == "SPECIAL" and ": " in text:
            t, e = text.split(": ", 1)
            c["title"], c["text"] = t, e[:1].upper() + e[1:]
        return c
    res = {k: [card(k, t) for t in v] for k, v in decks.items()}
    res["CATASTROPHE"] = [dict(title=c["title"], term=c["term"], text=c["card"], host=c["host"],
                               **({"notes": bp.notes(c["title"] + " " + c["card"], "CATASTROPHE")} if bp.notes(c["title"] + " " + c["card"], "CATASTROPHE") else {}))
                          for c in cats[:sets]]
    for k, v in res.items():
        assert len(v) == sets, (k, len(v))
    return res

std = kit([data], 100, False, bp.read_cats(["cats/std_1.txt", "cats/std_2.txt"]),
          bp.merged([data], "BUNKER") + bp.read_file_lines("cats/shelter_std.txt"))
adult = kit([data18, data18x, data18c], 200, True, bp.read_cats([f"cats/adult_{i}.txt" for i in range(1, 5)]),
            bp.merged([data18c], "BUNKER") + bp.read_file_lines("cats/shelter_adult.txt"))
os.makedirs(out, exist_ok=True)
for name, title, adultf, d in [("standard", "Стандарт", False, std), ("adult", "18+", True, adult)]:
    with open(os.path.join(out, f"{name}.json"), "w", encoding="utf-8") as f:
        json.dump({"id": name, "title": title, "adult": adultf, "cards": d}, f, ensure_ascii=False, indent=1)
    print(name, {k: len(v) for k, v in d.items()})
