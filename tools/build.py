"""Build the derived files from api/me.json, the site's single source of truth.

    python tools/build.py

Checks every reference in me.json, then writes:
  api/resume.json  the same data in the JSON Resume 1.0.0 format (English)
  abdou.vcf        a vCard 3.0 contact card
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "api" / "me.json"


def en(v):
    return v["en"] if isinstance(v, dict) else v


def check(me):
    errors = []
    skills = {s["id"] for s in me["skills"]}
    if len(skills) != len(me["skills"]):
        errors.append("duplicate skill id")
    for group in ("experience", "projects", "competitions"):
        for item in me[group]:
            for sid in item.get("skills", []):
                if sid not in skills:
                    errors.append(f"{group}/{item['id']}: unknown skill {sid!r}")
    for m in me["market"]:
        for sid in m["near"]:
            if sid not in skills:
                errors.append(f"market/{en(m['name'])}: unknown near skill {sid!r}")
    seen = {}
    for s in me["skills"]:
        for a in s["aliases"]:
            if a in seen:
                errors.append(f"alias {a!r} used by {seen[a]} and {s['id']}")
            seen[a] = s["id"]
    for m in me["market"]:
        for a in m["aliases"]:
            if a in seen:
                errors.append(f"alias {a!r} used by {seen[a]} and market/{en(m['name'])}")
            seen[a] = "market"
    return errors


def resume(me):
    p, c = me["person"], me["person"]["contact"]
    tiers = {"daily": "Daily", "solid": "Solid", "explored": "Explored"}
    return {
        "$schema": "https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json",
        "basics": {
            "name": p["name"],
            "label": en(p["title"]),
            "image": p["photo"],
            "email": c["email"],
            "url": c["site"],
            "summary": en(p["summary"]) + " " + en(me["availability"]["note"]),
            "location": {"city": p["location"]["city"], "countryCode": p["location"]["code"]},
            "profiles": [
                {"network": "LinkedIn", "username": c["linkedin"].rstrip("/").split("/")[-1], "url": c["linkedin"]},
                {"network": "GitHub", "username": c["github"].rstrip("/").split("/")[-1], "url": c["github"]},
            ],
        },
        "work": [
            {k: v for k, v in {
                "name": x["org"] + (f" · {x['team']}" if x.get("team") else ""),
                "position": en(x["role"]),
                "startDate": x["start"],
                "endDate": x["end"] if x["end"] != x["start"] or x["id"] != "ovh" else None,
                "summary": en(x["summary"]),
                "highlights": [en(h) for h in x.get("highlights", [])],
                "url": x["link"] if x.get("link", "").startswith("http") else None,
            }.items() if v}
            for x in me["experience"]
        ],
        "education": [
            {"institution": x["org"], "studyType": en(x["degree"]), "area": "Computer Science",
             "startDate": x["start"], "endDate": x["end"]}
            for x in me["education"]
        ],
        "awards": [
            {"title": en(x["short"]), "date": x["date"], "awarder": x["by"], "summary": en(x["summary"])}
            for x in me["competitions"]
        ],
        "projects": [
            {k: v for k, v in {
                "name": x["name"], "description": en(x["summary"]), "startDate": x["when"],
                "highlights": [en(h) for h in x.get("highlights", [])],
                "keywords": [en(s["name"]) for s in me["skills"] if s["id"] in x["skills"]],
                "url": x["link"] if x["link"].startswith("http") else c["site"] + x["link"],
            }.items() if v}
            for x in me["projects"]
        ],
        "skills": [
            {"name": tiers[t], "level": t, "keywords": [en(s["name"]) for s in me["skills"] if s["level"] == t]}
            for t in tiers
        ],
        "languages": [{"language": en(l["name"]), "fluency": en(l["level"]).capitalize()} for l in p["languages"]],
        "interests": [
            {"name": "Sport", "keywords": [en(d["name"]) for d in me["discipline"]]},
            {"name": "Stories", "keywords": ["Anime", "Manga", "Video games"]},
        ],
        "meta": {"canonical": c["site"] + "api/resume.json", "version": me["meta"]["version"], "lastModified": me["meta"]["updated"]},
    }


def vcard(me):
    p, c = me["person"], me["person"]["contact"]
    esc = lambda s: s.replace("\\", "\\\\").replace(",", "\\,").replace(";", "\\;")
    lines = [
        "BEGIN:VCARD", "VERSION:3.0",
        f"N:{esc(p['family'])};{esc(p['given'])};;;",
        f"FN:{esc(p['name'])}",
        f"TITLE:{esc(en(p['title']))}",
        f"EMAIL;TYPE=INTERNET:{c['email']}",
        f"URL:{c['site']}",
        f"X-SOCIALPROFILE;TYPE=linkedin:{c['linkedin']}",
        f"X-SOCIALPROFILE;TYPE=github:{c['github']}",
        f"ADR;TYPE=HOME:;;;{p['location']['city']};;;{p['location']['country']}",
        f"NOTE:{esc(en(me['availability']['note']))}",
        f"PHOTO;VALUE=URI:{p['photo']}",
        "END:VCARD",
    ]
    return "\r\n".join(lines) + "\r\n"


def main():
    me = json.loads(SRC.read_text(encoding="utf-8"))
    errors = check(me)
    if errors:
        print("me.json has problems:\n  " + "\n  ".join(errors))
        sys.exit(1)
    (ROOT / "api" / "resume.json").write_text(json.dumps(resume(me), ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    (ROOT / "abdou.vcf").write_text(vcard(me), encoding="utf-8", newline="")
    print(f"ok: {len(me['skills'])} skills, {len(me['market'])} market terms, wrote api/resume.json and abdou.vcf")


if __name__ == "__main__":
    main()
