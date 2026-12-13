import base64
import io
import sys
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from main import app
from train_and_evaluate import train_and_evaluate


def test_training_evaluation_and_inference():
    report = train_and_evaluate(epochs=14)
    assert report["best_sequence_model"] in {"RNN", "GRU", "Bidirectional_LSTM"}
    assert len(report["sequence_models"]) == 3
    for m in report["sequence_models"]:
        assert 0.0 <= m["f1_macro"] <= 1.0
        assert len(m["confusion_matrix"]) == 6

    client = TestClient(app)
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["models_trained"] is True

    pred = client.post("/predict", json={"text": "Build a modern website quickly."})
    assert pred.status_code == 200
    body = pred.json()
    assert body["trained"] is True
    assert len(body["tokens"]) >= 4
    assert "missing_info_warning" in body["autoencoder"]


def test_cv_image_preprocessing():
    img = Image.new("RGB", (320, 200), color=(248, 246, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    client = TestClient(app)
    resp = client.post("/analyze-image", json={"filename": "wireframe.png", "mime_type": "image/png", "data_base64": b64})
    assert resp.status_code == 200
    data = resp.json()
    assert data["width"] == 320
    assert data["height"] == 200
    assert data["confirmed"] is False
