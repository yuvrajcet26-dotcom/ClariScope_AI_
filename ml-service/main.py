"""FastAPI ML inference and Computer Vision preprocessing service for ClariScope AI."""
from __future__ import annotations
import base64
import io
import json
from pathlib import Path

import numpy as np
from fastapi import FastAPI, HTTPException
from PIL import Image
from pydantic import BaseModel

from data.generate_dataset import LABELS
from pipeline.models import BiLSTMTagger, BriefAutoencoder, ElmanRNNTagger, GRUTagger
from train_and_evaluate import encode_tokens, extract_brief_completeness_features

ROOT = Path(__file__).resolve().parent
ARTIFACTS = ROOT / "artifacts"

app = FastAPI(title="ClariScope AI ML & CV Service", version="1.0.0")


class PredictRequest(BaseModel):
    text: str


class ImageAnalyzeRequest(BaseModel):
    filename: str
    mime_type: str
    data_base64: str


def _load_bundle():
    report_path = ARTIFACTS / "evaluation_report.json"
    vocab_path = ARTIFACTS / "vocab.json"
    if not report_path.exists() or not vocab_path.exists():
        return None
    report = json.loads(report_path.read_text(encoding="utf-8"))
    vocab = json.loads(vocab_path.read_text(encoding="utf-8"))
    best = report["best_sequence_model"]

    if best == "Bidirectional_LSTM":
        tagger = BiLSTMTagger(len(vocab), len(LABELS))
    elif best == "GRU":
        tagger = GRUTagger(len(vocab), len(LABELS))
    else:
        tagger = ElmanRNNTagger(len(vocab), len(LABELS))

    weights = np.load(ARTIFACTS / f"{best.lower()}.npz")
    tagger.load_state(weights)

    ae = BriefAutoencoder(input_dim=8, latent_dim=3)
    ae.load_state(np.load(ARTIFACTS / "autoencoder.npz"))
    return {"report": report, "vocab": vocab, "tagger": tagger, "autoencoder": ae}


@app.get("/health")
def health():
    bundle = _load_bundle()
    return {
        "status": "ok",
        "models_trained": bundle is not None,
        "best_model": bundle["report"]["best_sequence_model"] if bundle else None,
        "supported_language": "en",
    }


@app.get("/models")
def models():
    bundle = _load_bundle()
    if not bundle:
        return {"trained": False, "message": "Run train_and_evaluate.py to train and evaluate models."}
    return {"trained": True, "evaluation": bundle["report"]}


@app.post("/predict")
def predict(req: PredictRequest):
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is required")

    bundle = _load_bundle()
    if not bundle:
        return {
            "trained": False,
            "warning": "ML models not yet trained on disk; using rule-based baseline only.",
            "tokens": [],
            "missing_info_warning": False,
        }

    tokens = text.replace(".", "").replace(",", "").split()
    tids = encode_tokens(tokens, bundle["vocab"])
    pred_ids = bundle["tagger"].predict_sequence(tids)
    pred_tags = [LABELS[i] for i in pred_ids]

    feats = extract_brief_completeness_features(tokens, pred_tags).reshape(1, -1)
    recon_err = float(bundle["autoencoder"].reconstruction_error(feats)[0])
    threshold = bundle["autoencoder"].threshold
    missing_warning = recon_err > threshold

    return {
        "trained": True,
        "model_used": bundle["report"]["best_sequence_model"],
        "model_version": bundle["report"]["version"],
        "tokens": [{"token": t, "suggested_tag": tag} for t, tag in zip(tokens, pred_tags)],
        "autoencoder": {
            "reconstruction_error": round(recon_err, 5),
            "threshold": round(threshold, 5),
            "missing_info_warning": missing_warning,
            "note": "Warning mechanism only — Quote Lock verifies all confirmed facts.",
        },
    }


@app.post("/analyze-image")
def analyze_image(req: ImageAnalyzeRequest):
    try:
        raw = base64.b64decode(req.data_base64)
        img = Image.open(io.BytesIO(raw)).convert("RGB")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid image payload: {exc}") from exc

    width, height = img.size
    arr = np.asarray(img, dtype=np.float32) / 255.0
    gray = arr.mean(axis=2)
    top_band = float(gray[: max(1, height // 6), :].mean())
    center_var = float(gray[height // 6 : (5 * height) // 6, :].std())
    left_band = float(gray[:, : max(1, width // 5)].std())

    observations = [
        f"Image dimensions: {width}x{height}px ({req.mime_type}).",
    ]
    if top_band > 0.85 or abs(top_band - float(gray.mean())) > 0.08:
        observations.append("Detected distinct top header / navigation band region (unconfirmed).")
    if left_band > 0.14 and width >= height:
        observations.append("Detected left-side vertical structure / potential sidebar navigation (unconfirmed).")
    if center_var > 0.16:
        observations.append("Detected high-contrast content blocks / cards or form components in main viewport (unconfirmed).")

    return {
        "filename": req.filename,
        "width": width,
        "height": height,
        "ocr_text": "",
        "observations": observations,
        "confirmed": False,
    }
