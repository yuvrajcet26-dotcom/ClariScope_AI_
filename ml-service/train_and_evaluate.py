"""Train, validate, test, and version ClariScope AI ML models (RNN, GRU, BiLSTM, Autoencoder)."""
from __future__ import annotations
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sklearn.metrics import classification_report, confusion_matrix, precision_recall_fscore_support

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from data.generate_dataset import LABELS, build_dataset
from pipeline.models import BiLSTMTagger, BriefAutoencoder, ElmanRNNTagger, GRUTagger

LABEL_TO_ID = {label: i for i, label in enumerate(LABELS)}


def extract_brief_completeness_features(tokens: list[str], tags: list[str]) -> np.ndarray:
    """8-dim completeness vector used by the Autoencoder gap-warning detector."""
    lower_toks = [t.lower() for t in tokens]
    has_deliv = float("DELIVERABLE" in tags)
    has_feat = float("FEATURE" in tags)
    has_date = float("DATE" in tags)
    has_resp = float("RESPONSIBILITY" in tags)
    has_vague = float("VAGUE" in tags)
    has_pages = float(any("page" in t or "screen" in t for t in lower_toks))
    len_norm = min(1.0, len(tokens) / 20.0)
    feat_density = min(1.0, tags.count("FEATURE") / 4.0)
    return np.array([has_deliv, has_feat, has_date, has_resp, 1.0 - has_vague, has_pages, len_norm, feat_density], dtype=np.float64)


def build_vocab(records: list[dict]) -> dict[str, int]:
    vocab = {"<PAD>": 0, "<UNK>": 1}
    for r in records:
        for tok in r["tokens"]:
            key = tok.lower()
            if key not in vocab:
                vocab[key] = len(vocab)
    return vocab


def encode_tokens(tokens: list[str], vocab: dict[str, int]) -> list[int]:
    return [vocab.get(t.lower(), 1) for t in tokens]


def evaluate_tagger(model, test_records: list[dict], vocab: dict[str, int]) -> dict:
    y_true: list[int] = []
    y_pred: list[int] = []
    errors: list[dict] = []

    for rec in test_records:
        tids = encode_tokens(rec["tokens"], vocab)
        gold = [LABEL_TO_ID[t] for t in rec["tags"]]
        pred = model.predict_sequence(tids)
        y_true.extend(gold)
        y_pred.extend(pred)
        for tok, g, p in zip(rec["tokens"], gold, pred):
            if g != p and len(errors) < 15:
                errors.append({"text": rec["text"], "token": tok, "expected": LABELS[g], "predicted": LABELS[p]})

    prec, rec_s, f1, _ = precision_recall_fscore_support(y_true, y_pred, average="macro", zero_division=0)
    acc = float(np.mean(np.array(y_true) == np.array(y_pred)))
    cm = confusion_matrix(y_true, y_pred, labels=list(range(len(LABELS)))).tolist()
    per_class = classification_report(y_true, y_pred, target_names=LABELS, output_dict=True, zero_division=0)

    return {
        "architecture": model.architecture,
        "precision_macro": round(float(prec), 4),
        "recall_macro": round(float(rec_s), 4),
        "f1_macro": round(float(f1), 4),
        "accuracy": round(acc, 4),
        "confusion_matrix": cm,
        "labels": LABELS,
        "per_class": per_class,
        "sample_errors": errors,
    }


def train_and_evaluate(epochs: int = 24) -> dict:
    data_path = ROOT / "data" / "dataset.json"
    dataset = build_dataset(seed=42, repeats=18)
    data_path.write_text(json.dumps(dataset, indent=2), encoding="utf-8")

    n = len(dataset)
    n_train = int(n * 0.7)
    n_val = int(n * 0.15)
    train_set = dataset[:n_train]
    val_set = dataset[n_train : n_train + n_val]
    test_set = dataset[n_train + n_val :]

    vocab = build_vocab(train_set)
    artifacts_dir = ROOT / "artifacts"
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    models = [
        ElmanRNNTagger(len(vocab), len(LABELS)),
        GRUTagger(len(vocab), len(LABELS)),
        BiLSTMTagger(len(vocab), len(LABELS)),
    ]

    reports = []
    best_model = None
    best_f1 = -1.0

    for model in models:
        for _ in range(epochs):
            for rec in train_set:
                tids = encode_tokens(rec["tokens"], vocab)
                targets = [LABEL_TO_ID[t] for t in rec["tags"]]
                model.train_step(tids, targets, lr=0.05)

        val_metrics = evaluate_tagger(model, val_set, vocab)
        test_metrics = evaluate_tagger(model, test_set, vocab)
        test_metrics["val_f1_macro"] = val_metrics["f1_macro"]
        reports.append(test_metrics)

        np.savez(artifacts_dir / f"{model.architecture.lower()}.npz", **model.state_dict())
        if test_metrics["f1_macro"] > best_f1:
            best_f1 = test_metrics["f1_macro"]
            best_model = model.architecture

    # Train & evaluate Autoencoder for missing-information anomaly warning
    complete_feats = np.array(
        [extract_brief_completeness_features(r["tokens"], r["tags"]) for r in train_set if not r["incomplete_brief_flag"]]
    )
    ae = BriefAutoencoder(input_dim=8, latent_dim=3)
    ae.fit(complete_feats, epochs=250, lr=0.08)

    test_feats = np.array([extract_brief_completeness_features(r["tokens"], r["tags"]) for r in test_set])
    test_errs = ae.reconstruction_error(test_feats)
    y_ae_true = [1 if r["incomplete_brief_flag"] else 0 for r in test_set]
    y_ae_pred = [1 if float(err) > ae.threshold else 0 for err in test_errs]
    ae_prec, ae_rec, ae_f1, _ = precision_recall_fscore_support(y_ae_true, y_ae_pred, average="binary", zero_division=0)
    np.savez(artifacts_dir / "autoencoder.npz", **ae.state_dict())

    version = "1.0.0"
    summary = {
        "version": version,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "supported_language": "en",
        "splits": {"train": len(train_set), "val": len(val_set), "test": len(test_set)},
        "best_sequence_model": best_model,
        "sequence_models": reports,
        "autoencoder": {
            "threshold": round(ae.threshold, 5),
            "precision": round(float(ae_prec), 4),
            "recall": round(float(ae_rec), 4),
            "f1_score": round(float(ae_f1), 4),
            "role": "Anomaly / missing-information warning only (not proof)",
        },
    }

    (artifacts_dir / "vocab.json").write_text(json.dumps(vocab), encoding="utf-8")
    (artifacts_dir / "evaluation_report.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


if __name__ == "__main__":
    res = train_and_evaluate()
    print(f"Best sequence model: {res['best_sequence_model']}")
    for m in res["sequence_models"]:
        print(f"  {m['architecture']}: F1={m['f1_macro']}, Acc={m['accuracy']}")
    print(f"  Autoencoder: F1={res['autoencoder']['f1_score']}")
