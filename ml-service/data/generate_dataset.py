"""Consented synthetic requirement-engineering dataset builder for ClariScope AI."""
from __future__ import annotations
import json
import random
from pathlib import Path

LABELS = ["O", "DELIVERABLE", "FEATURE", "DATE", "RESPONSIBILITY", "VAGUE"]

TEMPLATES = [
    (
        [
            ("Build", "O"), ("a", "O"), ("modern", "VAGUE"), ("website", "DELIVERABLE"), ("quickly", "VAGUE"),
        ],
        True,
    ),
    (
        [
            ("Develop", "O"), ("a", "O"), ("three-page", "O"), ("portfolio", "DELIVERABLE"), ("website", "DELIVERABLE"),
            ("with", "O"), ("gallery", "FEATURE"), ("and", "O"), ("contact", "FEATURE"), ("form", "FEATURE"),
            ("by", "DATE"), ("20", "DATE"), ("December", "DATE"), ("2026", "DATE"),
        ],
        False,
    ),
    (
        [
            ("Create", "O"), ("an", "O"), ("e-commerce", "DELIVERABLE"), ("website", "DELIVERABLE"),
            ("with", "O"), ("product", "FEATURE"), ("listings", "FEATURE"), ("shopping", "FEATURE"), ("cart", "FEATURE"),
            ("and", "O"), ("online", "FEATURE"), ("payments", "FEATURE"),
        ],
        False,
    ),
    (
        [
            ("Build", "O"), ("a", "O"), ("simple", "VAGUE"), ("website", "DELIVERABLE"),
            ("for", "O"), ("my", "O"), ("coaching", "O"), ("institute", "O"),
        ],
        True,
    ),
    (
        [
            ("Need", "O"), ("a", "O"), ("mobile", "DELIVERABLE"), ("app", "DELIVERABLE"),
            ("with", "O"), ("user", "FEATURE"), ("login", "FEATURE"), ("and", "O"), ("booking", "FEATURE"),
            ("within", "DATE"), ("3", "DATE"), ("weeks", "DATE"),
            ("client", "RESPONSIBILITY"), ("will", "RESPONSIBILITY"), ("provide", "RESPONSIBILITY"), ("photos", "RESPONSIBILITY"),
        ],
        False,
    ),
    (
        [
            ("Improve", "O"), ("my", "O"), ("existing", "O"), ("website", "DELIVERABLE"),
            ("and", "O"), ("make", "O"), ("it", "O"), ("user-friendly", "VAGUE"), ("asap", "VAGUE"),
        ],
        True,
    ),
    (
        [
            ("Create", "O"), ("a", "O"), ("clean", "VAGUE"), ("dashboard", "DELIVERABLE"),
            ("with", "O"), ("analytics", "FEATURE"), ("and", "O"), ("notifications", "FEATURE"),
            ("by", "DATE"), ("Friday", "DATE"),
        ],
        False,
    ),
    (
        [
            ("Build", "O"), ("a", "O"), ("cheap", "VAGUE"), ("landing", "DELIVERABLE"), ("page", "DELIVERABLE"),
            ("soon", "VAGUE"), ("with", "O"), ("enquiry", "FEATURE"), ("form", "FEATURE"),
        ],
        True,
    ),
    (
        [
            ("Design", "O"), ("a", "O"), ("web", "DELIVERABLE"), ("platform", "DELIVERABLE"),
            ("with", "O"), ("search", "FEATURE"), ("blog", "FEATURE"), ("and", "O"), ("checkout", "FEATURE"),
            ("we", "RESPONSIBILITY"), ("will", "RESPONSIBILITY"), ("send", "RESPONSIBILITY"), ("copy", "RESPONSIBILITY"),
            ("before", "DATE"), ("15", "DATE"), ("January", "DATE"),
        ],
        False,
    ),
    (
        [
            ("Need", "O"), ("a", "O"), ("sleek", "VAGUE"), ("scalable", "VAGUE"), ("portal", "DELIVERABLE"),
            ("with", "O"), ("admin", "FEATURE"), ("panel", "FEATURE"), ("and", "O"), ("chat", "FEATURE"),
        ],
        True,
    ),
    (
        [
            ("Launch", "O"), ("a", "O"), ("basic", "VAGUE"), ("storefront", "DELIVERABLE"),
            ("quickly", "VAGUE"), ("with", "O"), ("online", "FEATURE"), ("ordering", "FEATURE"),
        ],
        True,
    ),
    (
        [
            ("Build", "O"), ("a", "O"), ("website", "DELIVERABLE"),
            ("with", "O"), ("registration", "FEATURE"), ("and", "O"), ("payments", "FEATURE"),
            ("in", "DATE"), ("2", "DATE"), ("months", "DATE"),
            ("team", "RESPONSIBILITY"), ("handles", "RESPONSIBILITY"), ("hosting", "RESPONSIBILITY"),
        ],
        False,
    ),
]


def build_dataset(seed: int = 42, repeats: int = 18) -> list[dict]:
    rng = random.Random(seed)
    prefixes = [[], [("Please", "O")], [("Hi", "O"), ("we", "O"), ("need", "O")], [("Client", "O"), ("asked", "O"), ("to", "O")]]
    suffixes = [[], [("thanks", "O")], [("for", "O"), ("our", "O"), ("business", "O")]]

    records = []
    idx = 0
    for _ in range(repeats):
        for tokens_labels, is_incomplete in TEMPLATES:
            pref = rng.choice(prefixes)
            suff = rng.choice(suffixes)
            combined = pref + list(tokens_labels) + suff
            tokens = [t for t, _ in combined]
            tags = [l for _, l in combined]
            records.append(
                {
                    "id": f"req_{idx:04d}",
                    "text": " ".join(tokens),
                    "tokens": tokens,
                    "tags": tags,
                    "incomplete_brief_flag": is_incomplete,
                    "consent_source": "synthetic_consented_benchmark",
                }
            )
            idx += 1
    rng.shuffle(records)
    return records


if __name__ == "__main__":
    out_path = Path(__file__).resolve().parent / "dataset.json"
    dataset = build_dataset()
    out_path.write_text(json.dumps(dataset, indent=2), encoding="utf-8")
    print(f"Wrote {len(dataset)} annotated examples to {out_path}")
