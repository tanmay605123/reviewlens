"""Passage embeddings and cosine similarity retrieval (OpenAI API or local deterministic)."""

from __future__ import annotations

import hashlib
import math
import re
from collections.abc import Sequence

import httpx

from app.config import get_settings

LOCAL_EMBEDDING_DIM = 128
TOKEN_RE = re.compile(r"[a-z0-9]{2,}")

STOP_WORDS = {
    "the",
    "and",
    "for",
    "with",
    "that",
    "this",
    "from",
    "are",
    "was",
    "were",
    "have",
    "has",
    "had",
    "not",
    "but",
    "into",
    "over",
    "across",
    "using",
    "used",
    "our",
    "their",
    "they",
    "which",
    "also",
    "can",
    "more",
    "than",
}


def _local_embed_text(text: str, dim: int = LOCAL_EMBEDDING_DIM) -> list[float]:
    """Deterministic L2-normalized feature-hashing vector (works fully offline)."""
    vec = [0.0] * dim
    tokens = [t for t in TOKEN_RE.findall(text.lower()) if t not in STOP_WORDS]
    if not tokens:
        return vec

    features = list(tokens)
    # Add word bigrams for stronger phrase matching
    features.extend(f"{tokens[i]}_{tokens[i + 1]}" for i in range(len(tokens) - 1))

    for feat in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        h = int.from_bytes(digest[:4], "little")
        idx = h % dim
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign

    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0:
        vec = [round(v / norm, 6) for v in vec]
    return vec


def embed_text(text: str) -> list[float]:
    """Compute embedding via configured provider, falling back to deterministic local vectors."""
    settings = get_settings()
    if settings.embedding_provider == "openai" and getattr(settings, "openai_api_key", ""):
        try:
            resp = httpx.post(
                "https://api.openai.com/v1/embeddings",
                headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                json={"model": settings.embedding_model, "input": text[:8000]},
                timeout=10.0,
            )
            if resp.status_code == 200:
                return resp.json()["data"][0]["embedding"]
        except Exception:
            pass
    return _local_embed_text(text)


def cosine_similarity(a: Sequence[float] | None, b: Sequence[float] | None) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=False))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


def ensure_passage_embeddings(passages: list[object]) -> int:
    """Populate missing passage.embedding vectors in-place. Returns count updated."""
    updated = 0
    for p in passages:
        if not getattr(p, "embedding", None):
            p.embedding = embed_text(getattr(p, "text", ""))
            updated += 1
    return updated


def retrieve_top_passages(
    query: str,
    passages: list[object],
    top_k: int = 5,
    min_score: float = 0.05,
) -> list[tuple[object, float]]:
    """Return top-k passages ranked by cosine similarity + lexical boost."""
    query_vec = embed_text(query)
    query_tokens = {t for t in TOKEN_RE.findall(query.lower()) if t not in STOP_WORDS}
    scored: list[tuple[object, float]] = []

    for p in passages:
        text = str(getattr(p, "text", ""))
        section = str(getattr(p, "section", ""))
        emb = getattr(p, "embedding", None) or embed_text(text)
        cos = cosine_similarity(query_vec, emb)
        p_tokens = set(TOKEN_RE.findall(f"{section} {text}".lower()))
        overlap = len(query_tokens & p_tokens) / len(query_tokens) if query_tokens else 0.0
        combined = 0.55 * max(0.0, cos) + 0.45 * overlap
        if combined >= min_score:
            scored.append((p, round(combined, 4)))

    scored.sort(key=lambda item: item[1], reverse=True)
    return scored[:top_k]
