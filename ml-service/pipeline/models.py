"""NumPy sequence taggers (RNN, GRU, Bidirectional LSTM) and Autoencoder for ClariScope AI."""
from __future__ import annotations
import numpy as np


def sigmoid(x: np.ndarray) -> np.ndarray:
    x_clip = np.clip(x, -20.0, 20.0)
    return 1.0 / (1.0 + np.exp(-x_clip))


def softmax(logits: np.ndarray) -> np.ndarray:
    shifted = logits - np.max(logits, axis=-1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.sum(exps, axis=-1, keepdims=True)


def clip_grads(grads: list[np.ndarray], max_norm: float = 5.0) -> list[np.ndarray]:
    total_norm = np.sqrt(sum(float(np.sum(g * g)) for g in grads))
    if total_norm > max_norm:
        scale = max_norm / (total_norm + 1e-8)
        return [g * scale for g in grads]
    return grads


class BaseSequenceTagger:
    def __init__(self, vocab_size: int, num_classes: int, emb_dim: int = 24, hidden_dim: int = 32, seed: int = 42):
        self.rng = np.random.default_rng(seed)
        self.vocab_size = vocab_size
        self.num_classes = num_classes
        self.emb_dim = emb_dim
        self.hidden_dim = hidden_dim
        self.E = self.rng.normal(0, 0.1, (vocab_size, emb_dim))
        self.Why = self.rng.normal(0, 0.1, (hidden_dim, num_classes))
        self.by = np.zeros(num_classes)

    def predict_sequence(self, token_ids: list[int]) -> list[int]:
        probs = self.forward_probs(token_ids)
        return [int(np.argmax(p)) for p in probs]


class ElmanRNNTagger(BaseSequenceTagger):
    architecture = "RNN"

    def __init__(self, vocab_size: int, num_classes: int, emb_dim: int = 24, hidden_dim: int = 32, seed: int = 42):
        super().__init__(vocab_size, num_classes, emb_dim, hidden_dim, seed)
        self.Wxh = self.rng.normal(0, 0.1, (emb_dim, hidden_dim))
        self.Whh = self.rng.normal(0, 0.1, (hidden_dim, hidden_dim))
        self.bh = np.zeros(hidden_dim)

    def forward_probs(self, token_ids: list[int]) -> np.ndarray:
        h = np.zeros(self.hidden_dim)
        probs = []
        for tid in token_ids:
            x = self.E[tid]
            h = np.tanh(x @ self.Wxh + h @ self.Whh + self.bh)
            probs.append(softmax(h @ self.Why + self.by))
        return np.array(probs)

    def train_step(self, token_ids: list[int], targets: list[int], lr: float = 0.05) -> float:
        T = len(token_ids)
        hs = [np.zeros(self.hidden_dim)]
        ps = []
        loss = 0.0
        for t in range(T):
            x = self.E[token_ids[t]]
            h = np.tanh(x @ self.Wxh + hs[-1] @ self.Whh + self.bh)
            p = softmax(h @ self.Why + self.by)
            hs.append(h)
            ps.append(p)
            loss -= float(np.log(max(p[targets[t]], 1e-9)))

        dWhy = np.zeros_like(self.Why)
        dby = np.zeros_like(self.by)
        dWxh = np.zeros_like(self.Wxh)
        dWhh = np.zeros_like(self.Whh)
        dbh = np.zeros_like(self.bh)
        dE = np.zeros_like(self.E)
        dh_next = np.zeros(self.hidden_dim)

        for t in reversed(range(T)):
            dy = ps[t].copy()
            dy[targets[t]] -= 1.0
            dWhy += np.outer(hs[t + 1], dy)
            dby += dy
            dh = dy @ self.Why.T + dh_next
            dtanh = (1.0 - hs[t + 1] ** 2) * dh
            dbh += dtanh
            x = self.E[token_ids[t]]
            dWxh += np.outer(x, dtanh)
            dWhh += np.outer(hs[t], dtanh)
            dE[token_ids[t]] += dtanh @ self.Wxh.T
            dh_next = dtanh @ self.Whh.T

        dWhy, dby, dWxh, dWhh, dbh, dE = clip_grads([dWhy, dby, dWxh, dWhh, dbh, dE])
        self.Why -= lr * dWhy
        self.by -= lr * dby
        self.Wxh -= lr * dWxh
        self.Whh -= lr * dWhh
        self.bh -= lr * dbh
        self.E -= lr * dE
        return loss / max(1, T)

    def state_dict(self) -> dict[str, np.ndarray]:
        return {"E": self.E, "Wxh": self.Wxh, "Whh": self.Whh, "bh": self.bh, "Why": self.Why, "by": self.by}

    def load_state(self, data: dict[str, np.ndarray]) -> None:
        self.E, self.Wxh, self.Whh, self.bh, self.Why, self.by = (
            data["E"], data["Wxh"], data["Whh"], data["bh"], data["Why"], data["by"]
        )


class GRUTagger(BaseSequenceTagger):
    architecture = "GRU"

    def __init__(self, vocab_size: int, num_classes: int, emb_dim: int = 24, hidden_dim: int = 32, seed: int = 43):
        super().__init__(vocab_size, num_classes, emb_dim, hidden_dim, seed)
        in_dim = emb_dim + hidden_dim
        self.Wz = self.rng.normal(0, 0.1, (in_dim, hidden_dim))
        self.bz = np.zeros(hidden_dim)
        self.Wr = self.rng.normal(0, 0.1, (in_dim, hidden_dim))
        self.br = np.zeros(hidden_dim)
        self.Wh = self.rng.normal(0, 0.1, (in_dim, hidden_dim))
        self.bh = np.zeros(hidden_dim)

    def forward_probs(self, token_ids: list[int]) -> np.ndarray:
        h = np.zeros(self.hidden_dim)
        probs = []
        for tid in token_ids:
            x = self.E[tid]
            concat = np.concatenate([x, h])
            z = sigmoid(concat @ self.Wz + self.bz)
            r = sigmoid(concat @ self.Wr + self.br)
            concat_r = np.concatenate([x, r * h])
            h_tilde = np.tanh(concat_r @ self.Wh + self.bh)
            h = (1.0 - z) * h + z * h_tilde
            probs.append(softmax(h @ self.Why + self.by))
        return np.array(probs)

    def train_step(self, token_ids: list[int], targets: list[int], lr: float = 0.05) -> float:
        T = len(token_ids)
        hs = [np.zeros(self.hidden_dim)]
        caches = []
        ps = []
        loss = 0.0

        for t in range(T):
            x = self.E[token_ids[t]]
            h_prev = hs[-1]
            concat = np.concatenate([x, h_prev])
            z = sigmoid(concat @ self.Wz + self.bz)
            r = sigmoid(concat @ self.Wr + self.br)
            concat_r = np.concatenate([x, r * h_prev])
            h_tilde = np.tanh(concat_r @ self.Wh + self.bh)
            h = (1.0 - z) * h_prev + z * h_tilde
            p = softmax(h @ self.Why + self.by)
            hs.append(h)
            ps.append(p)
            caches.append((x, h_prev, concat, z, r, concat_r, h_tilde))
            loss -= float(np.log(max(p[targets[t]], 1e-9)))

        dWhy = np.zeros_like(self.Why)
        dby = np.zeros_like(self.by)
        dWz = np.zeros_like(self.Wz)
        dbz = np.zeros_like(self.bz)
        dWr = np.zeros_like(self.Wr)
        dbr = np.zeros_like(self.br)
        dWh = np.zeros_like(self.Wh)
        dbh = np.zeros_like(self.bh)
        dE = np.zeros_like(self.E)
        dh_next = np.zeros(self.hidden_dim)

        for t in reversed(range(T)):
            x, h_prev, concat, z, r, concat_r, h_tilde = caches[t]
            dy = ps[t].copy()
            dy[targets[t]] -= 1.0
            dWhy += np.outer(hs[t + 1], dy)
            dby += dy

            dh = dy @ self.Why.T + dh_next
            dh_tilde = dh * z * (1.0 - h_tilde ** 2)
            dWh += np.outer(concat_r, dh_tilde)
            dbh += dh_tilde
            dconcat_r = dh_tilde @ self.Wh.T
            dx_from_h = dconcat_r[: self.emb_dim]
            drh = dconcat_r[self.emb_dim :]

            dr = drh * h_prev * r * (1.0 - r)
            dWr += np.outer(concat, dr)
            dbr += dr
            dconcat_from_r = dr @ self.Wr.T

            dz = dh * (h_tilde - h_prev) * z * (1.0 - z)
            dWz += np.outer(concat, dz)
            dbz += dz
            dconcat_from_z = dz @ self.Wz.T

            dconcat = dconcat_from_r + dconcat_from_z
            dE[token_ids[t]] += dx_from_h + dconcat[: self.emb_dim]
            dh_next = dh * (1.0 - z) + drh * r + dconcat[self.emb_dim :]

        grads = clip_grads([dWhy, dby, dWz, dbz, dWr, dbr, dWh, dbh, dE])
        dWhy, dby, dWz, dbz, dWr, dbr, dWh, dbh, dE = grads
        self.Why -= lr * dWhy
        self.by -= lr * dby
        self.Wz -= lr * dWz
        self.bz -= lr * dbz
        self.Wr -= lr * dWr
        self.br -= lr * dbr
        self.Wh -= lr * dWh
        self.bh -= lr * dbh
        self.E -= lr * dE
        return loss / max(1, T)

    def state_dict(self) -> dict[str, np.ndarray]:
        return {
            "E": self.E, "Wz": self.Wz, "bz": self.bz, "Wr": self.Wr,
            "br": self.br, "Wh": self.Wh, "bh": self.bh, "Why": self.Why, "by": self.by,
        }

    def load_state(self, data: dict[str, np.ndarray]) -> None:
        self.E = data["E"]
        self.Wz, self.bz = data["Wz"], data["bz"]
        self.Wr, self.br = data["Wr"], data["br"]
        self.Wh, self.bh = data["Wh"], data["bh"]
        self.Why, self.by = data["Why"], data["by"]


class BiLSTMTagger:
    """Bidirectional LSTM sequence tagger trained with BPTT."""
    architecture = "Bidirectional_LSTM"

    def __init__(self, vocab_size: int, num_classes: int, emb_dim: int = 24, hidden_dim: int = 28, seed: int = 44):
        self.rng = np.random.default_rng(seed)
        self.vocab_size = vocab_size
        self.num_classes = num_classes
        self.emb_dim = emb_dim
        self.hidden_dim = hidden_dim
        self.E = self.rng.normal(0, 0.1, (vocab_size, emb_dim))
        in_dim = emb_dim + hidden_dim
        self.Wf = self.rng.normal(0, 0.1, (in_dim, 4 * hidden_dim))
        self.bf = np.zeros(4 * hidden_dim)
        self.Wb = self.rng.normal(0, 0.1, (in_dim, 4 * hidden_dim))
        self.bb = np.zeros(4 * hidden_dim)
        self.Why = self.rng.normal(0, 0.1, (2 * hidden_dim, num_classes))
        self.by = np.zeros(num_classes)

    def _run_dir(self, embs: list[np.ndarray], W: np.ndarray, b: np.ndarray):
        H = self.hidden_dim
        hs = [np.zeros(H)]
        cs = [np.zeros(H)]
        caches = []
        for x in embs:
            h_prev, c_prev = hs[-1], cs[-1]
            concat = np.concatenate([x, h_prev])
            gates = concat @ W + b
            i = sigmoid(gates[:H])
            f = sigmoid(gates[H : 2 * H])
            o = sigmoid(gates[2 * H : 3 * H])
            g = np.tanh(gates[3 * H :])
            c = f * c_prev + i * g
            tanh_c = np.tanh(c)
            h = o * tanh_c
            hs.append(h)
            cs.append(c)
            caches.append((concat, c_prev, i, f, o, g, tanh_c))
        return hs[1:], caches

    def forward_probs(self, token_ids: list[int]) -> np.ndarray:
        embs = [self.E[tid] for tid in token_ids]
        hf, _ = self._run_dir(embs, self.Wf, self.bf)
        hb_rev, _ = self._run_dir(list(reversed(embs)), self.Wb, self.bb)
        hb = list(reversed(hb_rev))
        probs = []
        for t in range(len(token_ids)):
            h_bi = np.concatenate([hf[t], hb[t]])
            probs.append(softmax(h_bi @ self.Why + self.by))
        return np.array(probs)

    def predict_sequence(self, token_ids: list[int]) -> list[int]:
        probs = self.forward_probs(token_ids)
        return [int(np.argmax(p)) for p in probs]

    def _backward_dir(self, dhs: list[np.ndarray], caches: list, W: np.ndarray):
        H = self.hidden_dim
        dW = np.zeros_like(W)
        db = np.zeros(4 * H)
        dembs = [np.zeros(self.emb_dim) for _ in caches]
        dh_next = np.zeros(H)
        dc_next = np.zeros(H)

        for t in reversed(range(len(caches))):
            concat, c_prev, i, f, o, g, tanh_c = caches[t]
            dh = dhs[t] + dh_next
            do = dh * tanh_c * o * (1.0 - o)
            dc = dh * o * (1.0 - tanh_c ** 2) + dc_next
            df = dc * c_prev * f * (1.0 - f)
            di = dc * g * i * (1.0 - i)
            dg = dc * i * (1.0 - g ** 2)
            dgates = np.concatenate([di, df, do, dg])
            dW += np.outer(concat, dgates)
            db += dgates
            dconcat = dgates @ W.T
            dembs[t] = dconcat[: self.emb_dim]
            dh_next = dconcat[self.emb_dim :]
            dc_next = dc * f
        return dW, db, dembs

    def train_step(self, token_ids: list[int], targets: list[int], lr: float = 0.05) -> float:
        T = len(token_ids)
        embs = [self.E[tid] for tid in token_ids]
        hf, cf = self._run_dir(embs, self.Wf, self.bf)
        hb_rev, cb = self._run_dir(list(reversed(embs)), self.Wb, self.bb)
        hb = list(reversed(hb_rev))

        dWhy = np.zeros_like(self.Why)
        dby = np.zeros_like(self.by)
        dhf = []
        dhb = []
        loss = 0.0

        for t in range(T):
            h_bi = np.concatenate([hf[t], hb[t]])
            p = softmax(h_bi @ self.Why + self.by)
            loss -= float(np.log(max(p[targets[t]], 1e-9)))
            dy = p.copy()
            dy[targets[t]] -= 1.0
            dWhy += np.outer(h_bi, dy)
            dby += dy
            dh_bi = dy @ self.Why.T
            dhf.append(dh_bi[: self.hidden_dim])
            dhb.append(dh_bi[self.hidden_dim :])

        dWf, dbf, dembs_f = self._backward_dir(dhf, cf, self.Wf)
        dWb, dbb, dembs_b_rev = self._backward_dir(list(reversed(dhb)), cb, self.Wb)
        dembs_b = list(reversed(dembs_b_rev))

        dE = np.zeros_like(self.E)
        for t in range(T):
            dE[token_ids[t]] += dembs_f[t] + dembs_b[t]

        dWhy, dby, dWf, dbf, dWb, dbb, dE = clip_grads([dWhy, dby, dWf, dbf, dWb, dbb, dE])
        self.Why -= lr * dWhy
        self.by -= lr * dby
        self.Wf -= lr * dWf
        self.bf -= lr * dbf
        self.Wb -= lr * dWb
        self.bb -= lr * dbb
        self.E -= lr * dE
        return loss / max(1, T)

    def state_dict(self) -> dict[str, np.ndarray]:
        return {
            "E": self.E, "Wf": self.Wf, "bf": self.bf,
            "Wb": self.Wb, "bb": self.bb, "Why": self.Why, "by": self.by,
        }

    def load_state(self, data: dict[str, np.ndarray]) -> None:
        self.E = data["E"]
        self.Wf, self.bf = data["Wf"], data["bf"]
        self.Wb, self.bb = data["Wb"], data["bb"]
        self.Why, self.by = data["Why"], data["by"]


class BriefAutoencoder:
    """Autoencoder trained on complete briefs to raise missing-information anomaly warnings."""

    def __init__(self, input_dim: int = 8, latent_dim: int = 3, seed: int = 45):
        rng = np.random.default_rng(seed)
        self.input_dim = input_dim
        self.W1 = rng.normal(0, 0.2, (input_dim, latent_dim))
        self.b1 = np.zeros(latent_dim)
        self.W2 = rng.normal(0, 0.2, (latent_dim, input_dim))
        self.b2 = np.zeros(input_dim)
        self.threshold = 0.15

    def fit(self, X_complete: np.ndarray, epochs: int = 200, lr: float = 0.08) -> None:
        for _ in range(epochs):
            z = np.tanh(X_complete @ self.W1 + self.b1)
            recon = sigmoid(z @ self.W2 + self.b2)
            diff = recon - X_complete
            d_out = (2.0 / len(X_complete)) * diff * recon * (1.0 - recon)
            dW2 = z.T @ d_out
            db2 = np.sum(d_out, axis=0)
            dz = (d_out @ self.W2.T) * (1.0 - z ** 2)
            dW1 = X_complete.T @ dz
            db1 = np.sum(dz, axis=0)
            self.W2 -= lr * dW2
            self.b2 -= lr * db2
            self.W1 -= lr * dW1
            self.b1 -= lr * db1

        errors = self.reconstruction_error(X_complete)
        self.threshold = float(np.mean(errors) + 1.5 * np.std(errors) + 0.02)

    def reconstruction_error(self, X: np.ndarray) -> np.ndarray:
        z = np.tanh(X @ self.W1 + self.b1)
        recon = sigmoid(z @ self.W2 + self.b2)
        return np.mean((X - recon) ** 2, axis=-1)

    def state_dict(self) -> dict[str, np.ndarray]:
        return {"W1": self.W1, "b1": self.b1, "W2": self.W2, "b2": self.b2, "threshold": np.array([self.threshold])}

    def load_state(self, data: dict[str, np.ndarray]) -> None:
        self.W1, self.b1, self.W2, self.b2 = data["W1"], data["b1"], data["W2"], data["b2"]
        self.threshold = float(data["threshold"][0])
