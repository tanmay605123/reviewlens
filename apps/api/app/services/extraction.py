"""Structured paper extraction with strict passage-ID validation & Claude API integration."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Extraction, Paper, Passage
from app.services.embeddings import ensure_passage_embeddings

EXTRACTION_FIELDS: tuple[str, ...] = (
    "problem",
    "method",
    "dataset",
    "metrics",
    "results",
    "sample_size",
    "limitations",
    "future_work",
)

NOT_REPORTED = "Not reported in this paper"


@dataclass
class ValidatedExtraction:
    field: str
    value: str
    confidence: str
    passage_ids: list[str]
    tone: str


def validate_passage_ids(candidate_ids: list[str], valid_ids: set[str]) -> list[str]:
    """Strip any fabricated or cross-paper passage IDs (hard hallucination guard)."""
    seen: set[str] = set()
    kept: list[str] = []
    for pid in candidate_ids:
        clean = str(pid).strip()
        if clean in valid_ids and clean not in seen:
            kept.append(clean)
            seen.add(clean)
    return kept


def _classify_tone(field: str, value: str, passage_ids: list[str]) -> str:
    if not passage_ids or value == NOT_REPORTED or "not reported" in value.lower():
        return "not_reported"
    lower = value.lower()
    if any(w in lower for w in ("proprietary", "private", "unavailable", "nda", "missing", "no ")):
        return "weak"
    if field in {"results", "method", "dataset", "metrics"}:
        if any(
            w in lower for w in ("rmse", "mae", "f1", "accuracy", "p <", "p<", "niwe", "public")
        ):
            return "strong"
        return "limited"
    if field == "limitations":
        return "limited"
    return "strong"


def _find_by_sections(passages: list[Passage], sections: tuple[str, ...]) -> list[Passage]:
    wanted = {s.lower() for s in sections}
    return [p for p in passages if p.section.lower() in wanted]


def _find_by_keywords(passages: list[Passage], pattern: str) -> list[Passage]:
    regex = re.compile(pattern, re.IGNORECASE)
    return [p for p in passages if regex.search(p.text)]


def _summarize_passage(text: str, max_len: int = 190) -> str:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if len(cleaned) <= max_len:
        return cleaned
    return cleaned[: max_len - 1].rsplit(" ", 1)[0] + "…"


def _extract_locally(passages: list[Passage]) -> dict[str, ValidatedExtraction]:
    """Deterministic grounded extractor — NEVER invents values or missing passages."""
    valid_ids = {p.id for p in passages}
    out: dict[str, ValidatedExtraction] = {}

    def pick(
        field: str,
        candidates: list[Passage],
        custom_value: str | None = None,
        conf: str = "medium",
    ) -> None:
        if not candidates:
            out[field] = ValidatedExtraction(
                field=field,
                value=NOT_REPORTED,
                confidence="low",
                passage_ids=[],
                tone="not_reported",
            )
            return
        chosen = candidates[:2]
        pids = validate_passage_ids([p.id for p in chosen], valid_ids)
        value = custom_value if custom_value is not None else _summarize_passage(chosen[0].text)
        tone = _classify_tone(field, value, pids)
        out[field] = ValidatedExtraction(
            field=field,
            value=value,
            confidence=conf if pids else "low",
            passage_ids=pids,
            tone=tone,
        )

    # Problem
    prob = _find_by_sections(passages, ("Abstract", "Introduction"))
    pick("problem", prob, conf="medium")

    # Method
    meth = _find_by_sections(passages, ("Method",)) or _find_by_keywords(
        passages, r"\b(transformer|lstm|gru|cnn|informer|model|architecture|attention|algorithm)\b"
    )
    pick("method", meth, conf="high" if _find_by_sections(passages, ("Method",)) else "medium")

    # Dataset
    ds = _find_by_sections(passages, ("Dataset",)) or _find_by_keywords(
        passages, r"\b(dataset|data were collected|stations|rooftop|microgrid|corpus|records)\b"
    )
    pick("dataset", ds, conf="high" if _find_by_sections(passages, ("Dataset",)) else "medium")

    # Metrics
    metric_hits = _find_by_keywords(
        passages, r"\b(rmse|mae|mse|mape|f1[- ]?score|accuracy|auc|precision|recall|bleu|rouge)\b"
    )
    metric_labels: list[str] = []
    for p in metric_hits:
        for m in re.findall(
            r"\b(nRMSE|RMSE|MAE|MSE|MAPE|F1[- ]?score|accuracy|AUC|precision|recall)\b",
            p.text,
            re.IGNORECASE,
        ):
            upper = m.upper() if len(m) <= 5 else m.title()
            if upper not in metric_labels:
                metric_labels.append(upper)
    pick(
        "metrics",
        metric_hits,
        custom_value=", ".join(metric_labels) if metric_labels else None,
        conf="high" if metric_labels else "medium",
    )

    # Results
    res = _find_by_sections(passages, ("Results",)) or metric_hits
    pick("results", res, conf="high" if _find_by_sections(passages, ("Results",)) else "medium")

    # Sample size
    ss_hits = _find_by_keywords(
        passages,
        r"(\bn\s*=\s*\d[\d,]*|\b\d+\s+(stations|sites|records|samples|participants|months|days|datasets)\b)",
    )
    ss_match = None
    if ss_hits:
        m = re.search(
            r"(\bn\s*=\s*\d[\d,]*|\b\d[\d,]*\s+(?:hourly\s+|solar\s+|rural\s+)?(?:stations|sites|records|samples|participants|months|days|datasets)\b|five\s+\w+\s+stations|four\s+rural\s+microgrid\s+datasets|two\s+public\s+solar\s+sites)",
            ss_hits[0].text,
            re.IGNORECASE,
        )
        ss_match = m.group(1) if m else None
    pick("sample_size", ss_hits, custom_value=ss_match, conf="high" if ss_match else "medium")

    # Limitations
    lim = _find_by_sections(passages, ("Limitations",)) or _find_by_keywords(
        passages,
        r"\b(limitation|proprietary|nda|not provided|fewer than|cannot be released|only)\b",
    )
    pick("limitations", lim, conf="medium")

    # Future work
    fw = _find_by_sections(passages, ("Future Work",)) or _find_by_keywords(
        passages, r"\b(future work|next step|open challenge|plan to explore)\b"
    )
    pick("future_work", fw, conf="medium")

    return out


def _try_claude_extraction(
    paper: Paper, passages: list[Passage]
) -> dict[str, ValidatedExtraction] | None:
    """Call Claude Messages API when ANTHROPIC_API_KEY is configured; validate strict JSON."""
    settings = get_settings()
    if not settings.anthropic_api_key or not passages:
        return None

    valid_ids = {p.id for p in passages}
    context_lines = [f"[{p.id}] ({p.section}, p.{p.page}): {p.text}" for p in passages[:30]]
    prompt = (
        "Extract structured research fields strictly from the passages below.\n"
        f"Fields: {', '.join(EXTRACTION_FIELDS)}.\n"
        "Return ONLY valid JSON object mapping each field to "
        '{"value": string, "confidence": "high"|"medium"|"low", "passage_ids": [string]}.\n'
        f'If a field is absent, set value to "{NOT_REPORTED}", '
        'confidence to "low", passage_ids to [].\n'
        "Never invent passage IDs, numbers, or claims.\n\n"
        f"Paper: {paper.title}\n\nPassages:\n" + "\n".join(context_lines)
    )

    for _attempt in range(2):
        try:
            resp = httpx.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": settings.anthropic_api_key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": settings.anthropic_model,
                    "max_tokens": 1400,
                    "messages": [{"role": "user", "content": prompt}],
                },
                timeout=30.0,
            )
            if resp.status_code != 200:
                return None
            raw_text = resp.json()["content"][0]["text"]
            json_match = re.search(r"\{.*\}", raw_text, re.DOTALL)
            if not json_match:
                continue
            parsed: dict[str, Any] = json.loads(json_match.group(0))
            validated: dict[str, ValidatedExtraction] = {}
            for field in EXTRACTION_FIELDS:
                entry = parsed.get(field) or {}
                raw_pids = entry.get("passage_ids") or []
                clean_pids = validate_passage_ids(raw_pids, valid_ids)
                value = str(entry.get("value") or NOT_REPORTED).strip()
                if not clean_pids:
                    value = NOT_REPORTED
                    conf = "low"
                else:
                    conf = str(entry.get("confidence") or "medium").lower()
                    if conf not in {"high", "medium", "low"}:
                        conf = "medium"
                validated[field] = ValidatedExtraction(
                    field=field,
                    value=value,
                    confidence=conf,
                    passage_ids=clean_pids,
                    tone=_classify_tone(field, value, clean_pids),
                )
            return validated
        except Exception:
            continue
    return None


def extract_paper_fields(db: Session, paper: Paper, force: bool = False) -> list[Extraction]:
    """Ensure embeddings exist, extract all 8 fields, and preserve any user-edited rows."""
    passages = (
        db.execute(
            select(Passage).where(Passage.paper_id == paper.id).order_by(Passage.page, Passage.id)
        )
        .scalars()
        .all()
    )
    ensure_passage_embeddings(passages)

    existing_rows = (
        db.execute(select(Extraction).where(Extraction.paper_id == paper.id)).scalars().all()
    )
    existing_by_field = {row.field: row for row in existing_rows}

    if len(existing_by_field) == len(EXTRACTION_FIELDS) and not force:
        db.commit()
        return existing_rows

    results = _try_claude_extraction(paper, passages) or _extract_locally(passages)

    saved: list[Extraction] = []
    for field in EXTRACTION_FIELDS:
        current = existing_by_field.get(field)
        if current and current.user_edited:
            # Hard rule: user edits are never overwritten by AI re-runs
            saved.append(current)
            continue
        item = results[field]
        if current:
            current.value = item.value
            current.confidence = item.confidence
            current.passage_ids = item.passage_ids
            saved.append(current)
        else:
            row = Extraction(
                paper_id=paper.id,
                field=field,
                value=item.value,
                confidence=item.confidence,
                passage_ids=item.passage_ids,
                user_edited=False,
            )
            db.add(row)
            saved.append(row)

    db.commit()
    for row in saved:
        db.refresh(row)
    return saved
