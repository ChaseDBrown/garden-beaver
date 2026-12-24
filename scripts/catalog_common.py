"""Shared helpers for GardenBeaver starter Plant Species catalog generators."""
import re
import sys
from pathlib import Path

SLUG_RE = re.compile(r"[^a-z0-9]+")
KIND = {"T": "Tree", "S": "Shrub", "P": "Perennial", "G": "Groundcover"}
STRATUM_RANK = {"G": 0, "P": 1, "S": 2, "T": 3}
MOIST = {"D": "'Dry'", "M": "'Medium'", "W": "'Wet'"}
YEAR1 = {"T": 0.25, "S": 0.35, "P": 0.6, "G": 0.5}
ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def slug(name: str) -> str:
    return SLUG_RE.sub("-", name.lower().replace("'", "")).strip("-")


def num(value: float) -> str:
    return str(int(value)) if float(value).is_integer() else str(value)


def esc(value: str) -> str:
    return value.replace("\\", "\\\\").replace("'", "\\'")


def make_code(name: str, used: set[str], allow_global_fallback: bool = False) -> str:
    letters = re.sub(r"[^A-Za-z]", "", name).upper()
    if len(letters) >= 3:
        cands = [letters[:3]]
        cons = re.sub(r"[AEIOU]", "", letters)
        if len(cons) >= 3:
            cands.append((letters[0] + cons[1:3])[:3])
        for i in range(1, len(letters) - 1):
            for j in range(i + 1, len(letters)):
                cands.append(letters[0] + letters[i] + letters[j])
        for cand in cands:
            if len(cand) == 3 and cand not in used:
                return cand
    if allow_global_fallback:
        first = letters[0] if letters else "A"
        for a in [first] + [ch for ch in ALPHABET if ch != first]:
            for b in ALPHABET:
                for c in ALPHABET:
                    code = a + b + c
                    if code not in used:
                        return code
    raise RuntimeError(f"Exhausted 3-letter codes for {name}")


def load_existing(files: list[Path]):
    existing_ids: set[str] = set()
    existing_codes: set[str] = set()
    existing_common: set[str] = set()
    existing_botanical: set[str] = set()
    existing_pairs: set[str] = set()
    for ef in files:
        text = ef.read_text()
        existing_ids.update(re.findall(r"id: '([^']+)'", text))
        existing_codes.update(re.findall(r"code: '([A-Z]{3})'", text))
        for m in re.finditer(r"commonName: '((?:[^'\\]|\\.)*)'", text):
            existing_common.add(m.group(1).replace("\\'", "'").lower())
        for m in re.finditer(r"botanicalName: '((?:[^'\\]|\\.)*)'", text):
            existing_botanical.add(m.group(1).replace("\\'", "'"))
        for block in re.findall(r"\{[^}]*id:\s*'[^']+'[^}]*\}", text, re.S):
            cn = re.search(r"commonName: '((?:[^'\\]|\\.)*)'", block)
            bn = re.search(r"botanicalName: '((?:[^'\\]|\\.)*)'", block)
            if cn and bn:
                c = cn.group(1).replace("\\'", "'")
                b = bn.group(1).replace("\\'", "'")
                existing_pairs.add(f"{b}|{c}".lower())
    return existing_ids, existing_codes, existing_common, existing_botanical, existing_pairs


def format_entry(sid: str, code: str, row: tuple) -> str:
    (common, bot, st, fol, w, h, smin, smax, zmin, zmax, moist, bloom, bhex, fhex, note) = row
    y1 = max(0.3, round(w * YEAR1[st] * 2) / 2)
    y1 = min(y1, w)
    return (
        "  {\n"
        f"    id: '{sid}',\n    code: '{code}',\n"
        f"    commonName: '{esc(common)}',\n    botanicalName: '{esc(bot)}',\n"
        f"    stratum: '{KIND[st]}',\n    foliage: '{'Evergreen' if fol == 'E' else 'Deciduous'}',\n"
        f"    matureWidthFt: {num(w)},\n    yearOneWidthFt: {num(y1)},\n    matureHeightFt: {num(h)},\n"
        f"    sunMinHours: {num(smin)},\n    sunMaxHours: {num(smax)},\n"
        f"    zoneMin: {zmin},\n    zoneMax: {zmax},\n"
        f"    moisture: [{', '.join(MOIST[m] for m in moist)}],\n"
        f"    bloomSeason: '{esc(bloom)}',\n    bloomColor: '{bhex}',\n    foliageColor: '{fhex}',\n"
        f"    notes: '{esc(note)}',\n"
        "  },"
    )


def write_or_check(out_path: Path, content: str, check_only: bool, summary: str) -> None:
    if check_only:
        existing = out_path.read_text() if out_path.exists() else ""
        if existing != content:
            print(
                f"ERROR: {out_path.name} is out of date. Re-run the generator script.",
                file=sys.stderr,
            )
            sys.exit(1)
        print(f"OK ({out_path.name} up to date): {summary}")
        return
    out_path.write_text(content)
    print(summary)
