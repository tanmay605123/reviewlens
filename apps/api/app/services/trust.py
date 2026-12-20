"""Trust layer: Crossref/OpenAlex verification, bias scanner, claims, head-to-head, originality."""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    Claim,
    ClaimLink,
    Extraction,
    Paper,
    Passage,
    ReferenceVerified,
    Review,
    ReviewSection,
    ReviewSentence,
)
from app.services.embeddings import retrieve_top_passages

SUSPICIOUS_VENUE_PATTERNS = re.compile(
    r"(international journal of (advanced|innovative|modern|recent) research|"
    r"global journal of|world journal of science)",
    re.IGNORECASE,
)

RETRACTION_KEYWORDS = re.compile(r"\b(retracted|retraction notice|withdrawn by editor)\b", re.I)

DEFAULT_CLAIMS: list[str] = [
    "Attention / Transformer models outperform recurrent baselines (LSTM/GRU)",
    "Statistical significance testing is reported for headline results",
    "Dataset and code are openly available for replication",
    "Evaluation covers a 24-hour forecast horizon",
]


def detect_predatory_venue(venue: str | None) -> bool:
    if not venue:
        return False
    return bool(SUSPICIOUS_VENUE_PATTERNS.search(venue))


def scan_paper_biases(paper: Paper, passages: list[Passage]) -> list[dict[str, str]]:
    """Identify methodological limitations and bias risks strictly from paper metadata/passages."""
    findings: list[dict[str, str]] = []
    full_text = " ".join(p.text for p in passages)
    lower = full_text.lower()
    repro = paper.reproducibility or {}

    if not repro.get("codeAvailable"):
        findings.append(
            {
                "severity": "amber",
                "code": "no_code",
                "title": "Code repository not reported",
                "detail": (
                    "No public code link detected; reproducing exact model results may be hard."
                ),
            }
        )
    if not repro.get("datasetAvailable") or re.search(r"proprietary|nda|cannot be released", lower):
        findings.append(
            {
                "severity": "red",
                "code": "private_dataset",
                "title": "Dataset unavailable / proprietary",
                "detail": "Evaluation data cannot be independently downloaded or audited.",
            }
        )
    if not repro.get("statisticalTestsReported"):
        findings.append(
            {
                "severity": "amber",
                "code": "no_stat_tests",
                "title": "No statistical significance test",
                "detail": "Improvements may reflect random variance rather than significant gains.",
            }
        )
    if re.search(r"single\s+(rooftop|site|array|city|hospital)", lower):
        findings.append(
            {
                "severity": "amber",
                "code": "single_site",
                "title": "Single-site evaluation bias",
                "detail": (
                    "Findings from one location may not generalize across regions or climates."
                ),
            }
        )
    if re.search(r"fewer than \d+ days|small sample|limited data", lower):
        findings.append(
            {
                "severity": "amber",
                "code": "small_sample",
                "title": "Short / limited observation window",
                "detail": (
                    "Short evaluation horizons can overstate stability across seasonal shifts."
                ),
            }
        )
    if paper.retracted_alert or RETRACTION_KEYWORDS.search(f"{paper.title} {full_text}"):
        findings.append(
            {
                "severity": "red",
                "code": "retracted",
                "title": "Retraction / withdrawal alert",
                "detail": (
                    "Check the publisher record before citing this paper in a thesis or journal."
                ),
            }
        )
    if detect_predatory_venue(paper.venue):
        findings.append(
            {
                "severity": "red",
                "code": "predatory_venue",
                "title": "Potential predatory venue warning",
                "detail": (
                    "Venue matches known low-rigor heuristics. Verify in UGC-CARE / Scopus."
                ),
            }
        )
    return findings


def verify_paper_reference(db: Session, paper: Paper) -> dict[str, Any]:
    """Verify DOI/reference against Crossref then OpenAlex. Never fabricate verified status."""
    settings = get_settings()
    registry = "unverified"
    verified = False
    retracted = bool(RETRACTION_KEYWORDS.search(paper.title))
    predatory = detect_predatory_venue(paper.venue)
    note = "Could not verify online; check DOI manually."

    doi = (paper.doi or "").strip()
    if doi.startswith("10."):
        # 1. Try Crossref
        try:
            resp = httpx.get(
                f"https://api.crossref.org/works/{doi}",
                params={"mailto": settings.crossref_mailto},
                timeout=6.0,
            )
            if resp.status_code == 200:
                msg = resp.json().get("message", {})
                if msg.get("DOI"):
                    verified = True
                    registry = "crossref"
                    updates = msg.get("update-to") or []
                    if any(str(u.get("type", "")).lower() == "retraction" for u in updates):
                        retracted = True
                    note = "DOI matched in Crossref registry."
        except Exception:
            note = "Crossref unreachable (offline or timeout)."

        # 2. Fallback to OpenAlex if not yet verified
        if not verified:
            try:
                oa = httpx.get(
                    f"https://api.openalex.org/works/https://doi.org/{doi}",
                    params={"mailto": settings.openalex_mailto},
                    timeout=6.0,
                )
                if oa.status_code == 200:
                    data = oa.json()
                    if data.get("id"):
                        verified = True
                        registry = "openalex"
                        if data.get("is_retracted"):
                            retracted = True
                        note = "DOI matched in OpenAlex."
            except Exception:
                note = "Crossref and OpenAlex unreachable (offline or timeout)."
    else:
        note = "No DOI attached — add a valid DOI (10.xxxx/...) to verify."

    paper.verified_reference = verified
    paper.retracted_alert = retracted

    rec = ReferenceVerified(
        paper_id=paper.id,
        doi=paper.doi,
        verification_registry=registry,
        verified=verified,
        retracted=retracted,
        predatory_venue_flag=predatory,
        checked_at=datetime.now(UTC),
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {
        "paperId": paper.id,
        "doi": rec.doi,
        "registry": rec.verification_registry,
        "verified": rec.verified,
        "retracted": rec.retracted,
        "predatoryVenueFlag": rec.predatory_venue_flag,
        "note": note,
        "checkedAt": rec.checked_at.isoformat(),
    }


def _evaluate_claim_for_paper(
    claim_text: str, paper: Paper, passages: list[Passage]
) -> tuple[str, list[str], str]:
    """Classify paper stance (supports / opposes / not_addressed) with source passage IDs."""
    lower_claim = claim_text.lower()
    full_text = " ".join(p.text for p in passages).lower()
    repro = paper.reproducibility or {}

    # Claim heuristics for core academic checks
    if "statistical significance" in lower_claim:
        sig_psg = [
            p
            for p in passages
            if re.search(
                r"p\s*[<≤]\s*0\.\d+|diebold[- ]mariano|wilcoxon|t-test|anova", p.text, re.I
            )
        ]
        if sig_psg:
            return "supports", [sig_psg[0].id], "Reports explicit statistical significance testing."
        if repro.get("statisticalTestsReported") is False:
            return "opposes", [], "No statistical significance test reported in paper."
        return "not_addressed", [], "Not addressed."

    if "openly available" in lower_claim or "replication" in lower_claim:
        priv = [
            p
            for p in passages
            if re.search(r"proprietary|nda|cannot be released|private", p.text, re.I)
        ]
        if priv:
            return "opposes", [priv[0].id], "Dataset is restricted / unavailable for replication."
        if repro.get("codeAvailable") and repro.get("datasetAvailable"):
            return (
                "supports",
                [passages[0].id] if passages else [],
                "Both code and dataset reported available.",
            )
        if repro.get("codeAvailable") or repro.get("datasetAvailable"):
            return "opposes", [], "Only partial artifacts (code or dataset) reported available."
        return "not_addressed", [], "Artifact availability not reported."

    if "24-hour" in lower_claim:
        h24 = [p for p in passages if re.search(r"\b24[- ]?(?:hour|h)\b", p.text, re.I)]
        h6 = [p for p in passages if re.search(r"\b6[- ]?(?:hour|h)\b", p.text, re.I)]
        if h24:
            return "supports", [h24[0].id], "Evaluates at the 24-hour horizon."
        if h6:
            return "opposes", [h6[0].id], "Evaluates a shorter 6-hour horizon instead of 24h."
        return "not_addressed", [], "Forecast horizon not stated."

    if "transformer" in lower_claim or "attention" in lower_claim:
        att = [
            p
            for p in passages
            if re.search(r"transformer|attention|informer", p.text, re.I)
            and re.search(r"outperform|rmse|accuracy|improv", p.text, re.I)
        ]
        if att:
            return "supports", [att[0].id], "Reports attention/transformer results."
        lstm_only = [p for p in passages if re.search(r"\blstm\b|\bgru\b", p.text, re.I)]
        if lstm_only:
            return (
                "opposes",
                [lstm_only[0].id],
                "Uses recurrent architecture without transformer benchmark.",
            )
        return "not_addressed", [], "Does not evaluate attention vs recurrent baselines."

    # General custom claim via passage retrieval
    hits = retrieve_top_passages(claim_text, passages, top_k=2, min_score=0.12)
    if not hits:
        return "not_addressed", [], "No matching passage found."
    top_p = hits[0][0]
    text_l = str(getattr(top_p, "text", "")).lower()
    if any(neg in text_l for neg in ("not provided", "cannot", "unavailable", "fails", "worse")):
        return (
            "opposes",
            [str(getattr(top_p, "id", ""))],
            "Passage notes limitation or contradiction.",
        )
    if full_text:
        return "supports", [str(getattr(top_p, "id", ""))], "Matching passage supports topic."
    return "not_addressed", [], "Not addressed."


def _compute_consensus(stances: list[str]) -> str:
    sup = stances.count("supports")
    opp = stances.count("opposes")
    if sup == 0 and opp == 0:
        return "insufficient"
    if sup > 0 and opp == 0:
        return "consensus"
    if sup > 0 and opp > 0:
        return "contradiction"
    return "mixed"


def analyze_project_claims(
    db: Session, project_id: str, custom_statement: str | None = None
) -> list[dict[str, Any]]:
    papers = db.execute(select(Paper).where(Paper.project_id == project_id)).scalars().all()
    paper_ids = [p.id for p in papers]
    passages = (
        db.execute(select(Passage).where(Passage.paper_id.in_(paper_ids))).scalars().all()
        if paper_ids
        else []
    )
    by_paper: dict[str, list[Passage]] = {}
    for p in passages:
        by_paper.setdefault(p.paper_id, []).append(p)

    statements = [custom_statement.strip()] if custom_statement else list(DEFAULT_CLAIMS)
    existing_claims = (
        db.execute(select(Claim).where(Claim.project_id == project_id)).scalars().all()
    )
    claim_by_stmt = {c.statement: c for c in existing_claims}

    for stmt in statements:
        claim = claim_by_stmt.get(stmt)
        if not claim:
            claim = Claim(project_id=project_id, statement=stmt, consensus_status="insufficient")
            db.add(claim)
            db.flush()
            claim_by_stmt[stmt] = claim

        # Refresh links for this claim
        old_links = (
            db.execute(select(ClaimLink).where(ClaimLink.claim_id == claim.id)).scalars().all()
        )
        for old in old_links:
            db.delete(old)
        db.flush()

        stances: list[str] = []
        for paper in papers:
            stance, pids, note = _evaluate_claim_for_paper(stmt, paper, by_paper.get(paper.id, []))
            stances.append(stance)
            db.add(
                ClaimLink(
                    paper_id=paper.id,
                    claim_id=claim.id,
                    stance=stance,
                    passage_ids=pids,
                    note=note,
                )
            )
        claim.consensus_status = _compute_consensus(stances)

    db.commit()
    return get_project_claims_payload(db, project_id)


def get_project_claims_payload(db: Session, project_id: str) -> list[dict[str, Any]]:
    claims = db.execute(select(Claim).where(Claim.project_id == project_id)).scalars().all()
    papers = {
        p.id: p
        for p in db.execute(select(Paper).where(Paper.project_id == project_id)).scalars().all()
    }
    out: list[dict[str, Any]] = []
    for claim in claims:
        links = db.execute(select(ClaimLink).where(ClaimLink.claim_id == claim.id)).scalars().all()
        out.append(
            {
                "id": claim.id,
                "projectId": claim.project_id,
                "statement": claim.statement,
                "consensusStatus": claim.consensus_status,
                "links": [
                    {
                        "id": lk.id,
                        "paperId": lk.paper_id,
                        "paperTitle": papers[lk.paper_id].title if lk.paper_id in papers else "",
                        "stance": lk.stance,
                        "passageIds": lk.passage_ids or [],
                        "note": lk.note,
                    }
                    for lk in links
                ],
            }
        )
    return out


def head_to_head_compare(db: Session, paper_a: Paper, paper_b: Paper) -> dict[str, Any]:
    fields = ("problem", "method", "dataset", "metrics", "results", "sample_size", "limitations")
    ext_a = {
        e.field: e
        for e in db.execute(select(Extraction).where(Extraction.paper_id == paper_a.id))
        .scalars()
        .all()
    }
    ext_b = {
        e.field: e
        for e in db.execute(select(Extraction).where(Extraction.paper_id == paper_b.id))
        .scalars()
        .all()
    }
    rows = []
    for f in fields:
        ea, eb = ext_a.get(f), ext_b.get(f)
        rows.append(
            {
                "field": f,
                "paperAValue": ea.value if ea else "Not extracted yet",
                "paperAPassageIds": ea.passage_ids if ea else [],
                "paperBValue": eb.value if eb else "Not extracted yet",
                "paperBPassageIds": eb.passage_ids if eb else [],
            }
        )
    return {
        "paperA": {
            "id": paper_a.id,
            "title": paper_a.title,
            "year": paper_a.year,
            "qualityScore": paper_a.quality_score,
            "reproducibility": paper_a.reproducibility or {},
        },
        "paperB": {
            "id": paper_b.id,
            "title": paper_b.title,
            "year": paper_b.year,
            "qualityScore": paper_b.quality_score,
            "reproducibility": paper_b.reproducibility or {},
        },
        "qualityDiff": paper_a.quality_score - paper_b.quality_score,
        "rows": rows,
    }


def compute_originality_check(db: Session, review: Review, ngram_n: int = 5) -> dict[str, Any]:
    """Detect verbatim copying (>25% 5-gram overlap) against cited source passages."""
    sections = (
        db.execute(select(ReviewSection).where(ReviewSection.review_id == review.id))
        .scalars()
        .all()
    )
    sec_ids = [s.id for s in sections]
    sentences = (
        db.execute(select(ReviewSentence).where(ReviewSentence.section_id.in_(sec_ids)))
        .scalars()
        .all()
        if sec_ids
        else []
    )
    all_pids = {pid for s in sentences for pid in (s.passage_ids or [])}
    passages = (
        {
            p.id: p
            for p in db.execute(select(Passage).where(Passage.id.in_(all_pids))).scalars().all()
        }
        if all_pids
        else {}
    )

    def ngrams(text: str) -> set[tuple[str, ...]]:
        tokens = re.findall(r"[a-z0-9]+", text.lower())
        if len(tokens) < ngram_n:
            return set()
        return {tuple(tokens[i : i + ngram_n]) for i in range(len(tokens) - ngram_n + 1)}

    results = []
    flagged = 0
    for s in sentences:
        sent_ng = ngrams(s.text)
        src_ng: set[tuple[str, ...]] = set()
        for pid in s.passage_ids or []:
            psg = passages.get(pid)
            if psg:
                src_ng.update(ngrams(psg.text))
        overlap = (len(sent_ng & src_ng) / len(sent_ng)) if sent_ng else 0.0
        pct = round(overlap * 100, 1)
        is_high = pct >= 25.0
        if is_high:
            flagged += 1
        results.append(
            {
                "sentenceId": s.id,
                "overlapPercent": pct,
                "flagged": is_high,
                "tip": (
                    "Consider paraphrasing in your own voice while keeping the source chip."
                    if is_high
                    else "Originality safe."
                ),
            }
        )

    return {
        "reviewId": review.id,
        "totalSentences": len(results),
        "flaggedCount": flagged,
        "results": results,
    }
