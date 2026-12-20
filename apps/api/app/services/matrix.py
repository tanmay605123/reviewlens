"""Comparison matrix builder, fair-comparison checker, Ask-the-matrix, and CSV/Excel exports."""

from __future__ import annotations

import csv
import io
import re
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import MatrixCell, MatrixColumn, Paper, Passage
from app.services.embeddings import retrieve_top_passages
from app.services.extraction import NOT_REPORTED, _classify_tone, extract_paper_fields

DEFAULT_COLUMNS: list[dict[str, Any]] = [
    {
        "name": "Method",
        "key": "method",
        "definition": "Core model or methodology",
        "weight": 8.0,
        "order": 1,
    },
    {
        "name": "Dataset",
        "key": "dataset",
        "definition": "Dataset source and availability",
        "weight": 9.0,
        "order": 2,
    },
    {
        "name": "Metrics",
        "key": "metrics",
        "definition": "Evaluation metrics reported",
        "weight": 8.0,
        "order": 3,
    },
    {
        "name": "Key Results",
        "key": "results",
        "definition": "Headline quantitative findings",
        "weight": 10.0,
        "order": 4,
    },
    {
        "name": "Sample Size",
        "key": "sample_size",
        "definition": "Reported dataset/sample size",
        "weight": 6.0,
        "order": 5,
    },
    {
        "name": "Stat Tests",
        "key": "stat_tests",
        "definition": "Statistical significance testing",
        "weight": 6.0,
        "order": 6,
    },
    {
        "name": "Limitations",
        "key": "limitations",
        "definition": "Stated or detected limitations",
        "weight": 5.0,
        "order": 7,
    },
]


def ensure_default_columns(db: Session, project_id: str) -> list[MatrixColumn]:
    existing = (
        db.execute(
            select(MatrixColumn)
            .where(MatrixColumn.project_id == project_id)
            .order_by(MatrixColumn.order)
        )
        .scalars()
        .all()
    )
    if existing:
        return existing
    created: list[MatrixColumn] = []
    for spec in DEFAULT_COLUMNS:
        col = MatrixColumn(
            project_id=project_id,
            name=spec["name"],
            key=spec["key"],
            definition=spec["definition"],
            weight=spec["weight"],
            order=spec["order"],
            is_custom=False,
        )
        db.add(col)
        created.append(col)
    db.commit()
    for c in created:
        db.refresh(c)
    return created


def _stat_test_cell(passages: list[Passage]) -> tuple[str, str, str, list[str]]:
    regex = re.compile(
        r"(diebold[- ]mariano|wilcoxon|t-test|anova|confidence interval|p\s*[<≤]\s*0\.\d+)",
        re.IGNORECASE,
    )
    hits = [p for p in passages if regex.search(p.text)]
    if not hits:
        return "Not reported", "not_reported", "low", []
    match = regex.search(hits[0].text)
    label = match.group(1) if match else "Reported"
    p_val = re.search(r"p\s*[<≤]\s*0\.\d+", hits[0].text, re.IGNORECASE)
    value = (
        f"{label} ({p_val.group(0)})"
        if p_val and label.lower() != p_val.group(0).lower()
        else label
    )
    return value, "strong", "high", [hits[0].id]


def build_project_matrix(db: Session, project_id: str, force: bool = False) -> dict[str, Any]:
    """Ensure columns, run extractions & embeddings, populate matrix cells (preserve user edits)."""
    columns = ensure_default_columns(db, project_id)
    papers = (
        db.execute(select(Paper).where(Paper.project_id == project_id).order_by(Paper.created_at))
        .scalars()
        .all()
    )

    for paper in papers:
        if paper.parse_status != "ready":
            continue
        extractions = extract_paper_fields(db, paper, force=force)
        ext_map = {e.field: e for e in extractions}
        passages = db.execute(select(Passage).where(Passage.paper_id == paper.id)).scalars().all()

        existing_cells = (
            db.execute(select(MatrixCell).where(MatrixCell.paper_id == paper.id)).scalars().all()
        )
        cell_by_col = {c.column_id: c for c in existing_cells}

        for col in columns:
            current = cell_by_col.get(col.id)
            if current and current.user_edited:
                # Never overwrite user-edited cells
                continue

            if col.key == "stat_tests":
                val, tone, conf, pids = _stat_test_cell(passages)
            elif col.key in ext_map:
                ext = ext_map[col.key]
                val = ext.value
                conf = ext.confidence
                pids = list(ext.passage_ids or [])
                tone = _classify_tone(col.key, val, pids)
            elif col.is_custom:
                # Match custom column definition against paper passages
                hits = retrieve_top_passages(
                    f"{col.name} {col.definition}", passages, top_k=2, min_score=0.14
                )
                if hits:
                    top_p = hits[0][0]
                    val = str(getattr(top_p, "text", ""))[:180]
                    pids = [str(getattr(top_p, "id", ""))]
                    conf = "medium"
                    tone = "limited"
                else:
                    val, tone, conf, pids = NOT_REPORTED, "not_reported", "low", []
            else:
                val, tone, conf, pids = NOT_REPORTED, "not_reported", "low", []

            if current:
                current.value = val
                current.tone = tone
                current.confidence = conf
                current.passage_ids = pids
            else:
                db.add(
                    MatrixCell(
                        paper_id=paper.id,
                        column_id=col.id,
                        value=val,
                        tone=tone,
                        confidence=conf,
                        passage_ids=pids,
                        user_edited=False,
                    )
                )

    db.commit()
    return get_project_matrix_payload(db, project_id)


def compute_fair_comparison_warnings(
    papers: list[Paper],
    columns: list[MatrixColumn],
    cells: list[MatrixCell],
    passages_by_paper: dict[str, list[Passage]],
) -> list[dict[str, Any]]:
    """Detect non-comparable evaluation metrics, horizons, datasets, and missing stat tests."""
    warnings: list[dict[str, Any]] = []
    if len(papers) < 2:
        return warnings

    col_by_key = {c.key: c for c in columns}
    metrics_col = col_by_key.get("metrics")
    stat_col = col_by_key.get("stat_tests")
    dataset_col = col_by_key.get("dataset")

    # 1. Metric mismatch (e.g. RMSE vs MAE only)
    if metrics_col:
        metric_sets: dict[str, set[str]] = {}
        for p in papers:
            cell = next(
                (c for c in cells if c.paper_id == p.id and c.column_id == metrics_col.id), None
            )
            if not cell or not cell.passage_ids:
                continue
            found = {
                m.upper()
                for m in re.findall(r"\b(RMSE|MAE|MSE|MAPE|F1|AUC|ACCURACY)\b", cell.value, re.I)
            }
            if found:
                metric_sets[p.id] = found
        if len(metric_sets) >= 2:
            union_m = set().union(*metric_sets.values())
            inter_m = set.intersection(*metric_sets.values())
            if union_m and not inter_m:
                warnings.append(
                    {
                        "id": "warn-metric-mismatch",
                        "severity": "amber",
                        "category": "metric",
                        "title": "Metrics are not directly comparable",
                        "detail": (
                            f"Papers report non-overlapping metrics ({', '.join(sorted(union_m))})."
                            " Normalize or compare within matching metric groups."
                        ),
                        "affectedPaperIds": list(metric_sets.keys()),
                    }
                )

    # 2. Forecast horizon mismatch (e.g. 6h vs 24h)
    horizons: dict[str, set[str]] = {}
    for p in papers:
        text = " ".join(ps.text for ps in passages_by_paper.get(p.id, []))
        found = set(re.findall(r"\b(\d{1,2}[- ]?(?:hour|h))\b", text.lower()))
        normalized = {re.sub(r"[- ]?(?:hour|h)$", "h", h) for h in found}
        if normalized:
            horizons[p.id] = normalized
    all_horizons = set().union(*horizons.values()) if horizons else set()
    if len(all_horizons) >= 2:
        warnings.append(
            {
                "id": "warn-horizon-mismatch",
                "severity": "red",
                "category": "split",
                "title": f"Forecast horizon mismatch ({', '.join(sorted(all_horizons))})",
                "detail": (
                    "Papers evaluate different prediction horizons; "
                    "shorter horizons usually show lower error."
                ),
                "affectedPaperIds": list(horizons.keys()),
            }
        )

    # 3. Private / unavailable dataset warning
    if dataset_col:
        private_ids = [
            c.paper_id
            for c in cells
            if c.column_id == dataset_col.id
            and re.search(r"proprietary|private|nda|cannot be released", c.value, re.I)
        ]
        if private_ids:
            warnings.append(
                {
                    "id": "warn-private-dataset",
                    "severity": "amber",
                    "category": "dataset",
                    "title": "Unavailable / proprietary dataset detected",
                    "detail": (
                        "At least one paper evaluates on a private dataset "
                        "that cannot be independently replicated."
                    ),
                    "affectedPaperIds": private_ids,
                }
            )

    # 4. Missing statistical significance tests
    if stat_col:
        missing_stats = [
            c.paper_id for c in cells if c.column_id == stat_col.id and c.tone == "not_reported"
        ]
        if missing_stats and len(missing_stats) < len(papers):
            warnings.append(
                {
                    "id": "warn-missing-stats",
                    "severity": "amber",
                    "category": "baseline",
                    "title": "Statistical significance missing in some papers",
                    "detail": (
                        f"{len(missing_stats)} of {len(papers)} papers do not report "
                        "significance tests (e.g., t-test, Wilcoxon, DM)."
                    ),
                    "affectedPaperIds": missing_stats,
                }
            )

    return warnings


def _compute_weighted_score(columns: list[MatrixColumn], paper_cells: list[MatrixCell]) -> float:
    tone_scores = {"strong": 1.0, "limited": 0.6, "weak": 0.25, "not_reported": 0.0}
    total_w = sum(max(0.0, c.weight) for c in columns)
    if total_w == 0:
        return 0.0
    cell_map = {c.column_id: c for c in paper_cells}
    acc = 0.0
    for col in columns:
        cell = cell_map.get(col.id)
        if cell:
            acc += max(0.0, col.weight) * tone_scores.get(cell.tone, 0.0)
    return round((acc / total_w) * 100.0, 1)


def get_project_matrix_payload(db: Session, project_id: str) -> dict[str, Any]:
    columns = ensure_default_columns(db, project_id)
    papers = (
        db.execute(select(Paper).where(Paper.project_id == project_id).order_by(Paper.created_at))
        .scalars()
        .all()
    )
    paper_ids = [p.id for p in papers]
    cells = (
        db.execute(select(MatrixCell).where(MatrixCell.paper_id.in_(paper_ids))).scalars().all()
        if paper_ids
        else []
    )
    passages = (
        db.execute(select(Passage).where(Passage.paper_id.in_(paper_ids))).scalars().all()
        if paper_ids
        else []
    )
    passages_by_paper: dict[str, list[Passage]] = {}
    passages_map: dict[str, dict[str, Any]] = {}
    for p in passages:
        passages_by_paper.setdefault(p.paper_id, []).append(p)
        passages_map[p.id] = {
            "id": p.id,
            "paperId": p.paper_id,
            "section": p.section,
            "text": p.text,
            "page": p.page,
            "bbox": p.bbox,
            "tokenCount": p.token_count,
        }

    warnings = compute_fair_comparison_warnings(papers, columns, cells, passages_by_paper)

    return {
        "projectId": project_id,
        "papers": [
            {
                "id": p.id,
                "title": p.title,
                "authors": p.authors or [],
                "year": p.year,
                "venue": p.venue,
                "doi": p.doi,
                "qualityScore": p.quality_score,
                "weightedScore": _compute_weighted_score(
                    columns, [c for c in cells if c.paper_id == p.id]
                ),
                "reproducibility": p.reproducibility or {},
                "verifiedReference": p.verified_reference,
                "parseStatus": p.parse_status,
            }
            for p in papers
        ],
        "columns": [
            {
                "id": c.id,
                "projectId": c.project_id,
                "name": c.name,
                "key": c.key,
                "definition": c.definition,
                "weight": c.weight,
                "order": c.order,
                "isCustom": c.is_custom,
            }
            for c in columns
        ],
        "cells": [
            {
                "id": c.id,
                "paperId": c.paper_id,
                "columnId": c.column_id,
                "value": c.value,
                "tone": c.tone,
                "confidence": c.confidence,
                "passageIds": c.passage_ids or [],
                "warning": c.warning,
                "userEdited": c.user_edited,
            }
            for c in cells
        ],
        "passages": passages_map,
        "warnings": warnings,
    }


def ask_the_matrix(db: Session, project_id: str, query: str) -> dict[str, Any]:
    """Natural-language filtering across project passages and matrix cells (grounded)."""
    papers = db.execute(select(Paper).where(Paper.project_id == project_id)).scalars().all()
    paper_ids = [p.id for p in papers]
    if not paper_ids:
        return {"query": query, "matches": []}
    passages = db.execute(select(Passage).where(Passage.paper_id.in_(paper_ids))).scalars().all()
    ranked = retrieve_top_passages(query, passages, top_k=10, min_score=0.08)
    paper_map = {p.id: p for p in papers}

    matches: list[dict[str, Any]] = []
    for psg, score in ranked:
        paper = paper_map.get(psg.paper_id)
        if not paper:
            continue
        matches.append(
            {
                "paperId": paper.id,
                "paperTitle": paper.title,
                "passageId": psg.id,
                "section": psg.section,
                "page": psg.page,
                "excerpt": psg.text,
                "score": score,
            }
        )
    return {"query": query, "matches": matches}


def export_matrix_csv(payload: dict[str, Any]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    columns = payload["columns"]
    header = ["Paper", "Authors", "Year", "Quality Score", "Weighted Score"]
    for col in columns:
        header.append(f"{col['name']} (w{int(col['weight'])})")
        header.append(f"{col['name']} Source IDs")
    writer.writerow(header)

    cell_map = {(c["paperId"], c["columnId"]): c for c in payload["cells"]}
    for p in payload["papers"]:
        row = [
            p["title"],
            "; ".join(p["authors"]),
            p["year"] or "",
            p["qualityScore"],
            p["weightedScore"],
        ]
        for col in columns:
            cell = cell_map.get((p["id"], col["id"]))
            row.append(cell["value"] if cell else "Not reported")
            row.append(", ".join(cell["passageIds"]) if cell else "")
        writer.writerow(row)
    return buf.getvalue().encode("utf-8")


def export_matrix_xlsx(payload: dict[str, Any]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Comparison Matrix"

    columns = payload["columns"]
    header = ["Paper", "Authors", "Year", "Quality Score", "Weighted Score"] + [
        f"{col['name']} (w{int(col['weight'])})" for col in columns
    ]
    ws.append(header)

    header_fill = PatternFill(start_color="3730A3", end_color="3730A3", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)
    for cell in ws[1]:
        cell.fill = header_fill
        cell.font = header_font

    tone_fills = {
        "strong": PatternFill(start_color="D1FAE5", end_color="D1FAE5", fill_type="solid"),
        "limited": PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid"),
        "weak": PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid"),
        "not_reported": PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid"),
    }

    cell_map = {(c["paperId"], c["columnId"]): c for c in payload["cells"]}
    for r_idx, p in enumerate(payload["papers"], start=2):
        row_vals = [
            p["title"],
            "; ".join(p["authors"]),
            p["year"] or "",
            p["qualityScore"],
            p["weightedScore"],
        ]
        for col in columns:
            cell = cell_map.get((p["id"], col["id"]))
            if cell:
                src = f" [{', '.join(cell['passageIds'])}]" if cell["passageIds"] else ""
                row_vals.append(f"{cell['value']}{src}")
            else:
                row_vals.append("Not reported")
        ws.append(row_vals)
        for c_idx, col in enumerate(columns, start=6):
            cell_data = cell_map.get((p["id"], col["id"]))
            tone = cell_data["tone"] if cell_data else "not_reported"
            ws.cell(row=r_idx, column=c_idx).fill = tone_fills.get(tone, tone_fills["not_reported"])

    # Warnings sheet
    ws_warn = wb.create_sheet("Fairness Warnings")
    ws_warn.append(["Severity", "Category", "Title", "Detail"])
    for c in ws_warn[1]:
        c.fill = header_fill
        c.font = header_font
    for w in payload["warnings"]:
        ws_warn.append([w["severity"], w["category"], w["title"], w["detail"]])

    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
