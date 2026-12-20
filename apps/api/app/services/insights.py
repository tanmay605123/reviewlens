"""Insights engine: trends, topic graph, research gap finder, crowdedness, reading priority."""

from __future__ import annotations

from collections import Counter, defaultdict
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import MatrixCell, MatrixColumn, Paper, Passage


def compute_project_insights(db: Session, project_id: str) -> dict[str, Any]:
    papers = (
        db.execute(select(Paper).where(Paper.project_id == project_id).order_by(Paper.year.desc()))
        .scalars()
        .all()
    )
    if not papers:
        return {
            "projectId": project_id,
            "paperCount": 0,
            "crowdednessScore": 0,
            "crowdednessLabel": "No papers yet",
            "trendsByYear": [],
            "gaps": [],
            "graph": {"nodes": [], "edges": []},
            "readingPriority": [],
            "totalReadMinutes": 0,
        }

    paper_ids = [p.id for p in papers]
    columns = (
        db.execute(select(MatrixColumn).where(MatrixColumn.project_id == project_id))
        .scalars()
        .all()
    )
    cells = db.execute(select(MatrixCell).where(MatrixCell.paper_id.in_(paper_ids))).scalars().all()
    passages = db.execute(select(Passage).where(Passage.paper_id.in_(paper_ids))).scalars().all()

    # 1. Trends by year
    by_year: dict[int, int] = Counter()
    tag_counter: Counter[str] = Counter()
    for p in papers:
        if p.year:
            by_year[p.year] += 1
        for tag in p.tags or []:
            tag_counter[tag] += 1
    trends_by_year = [{"year": y, "count": by_year[y]} for y in sorted(by_year.keys())]

    # 2. Research gap finder built from matrix cells & reproducibility
    gaps: list[dict[str, str]] = []
    no_stats = [p for p in papers if not (p.reproducibility or {}).get("statisticalTestsReported")]
    if no_stats:
        gaps.append(
            {
                "id": "gap-stats",
                "severity": "high",
                "title": "Missing statistical significance validation",
                "detail": (
                    f"{len(no_stats)} of {len(papers)} papers lack significance tests "
                    "(e.g., t-test, Wilcoxon, Diebold-Mariano)."
                ),
            }
        )
    no_code = [p for p in papers if not (p.reproducibility or {}).get("codeAvailable")]
    if no_code:
        gaps.append(
            {
                "id": "gap-code",
                "severity": "medium",
                "title": "Limited open-code reproducibility",
                "detail": f"{len(no_code)} paper(s) do not provide public code repositories.",
            }
        )
    no_data = [p for p in papers if not (p.reproducibility or {}).get("datasetAvailable")]
    if no_data:
        gaps.append(
            {
                "id": "gap-data",
                "severity": "high",
                "title": "Closed or unavailable evaluation datasets",
                "detail": (
                    f"{len(no_data)} paper(s) rely on private/unavailable data — "
                    "an open standardized benchmark is an opportunity."
                ),
            }
        )
    col_map = {c.id: c for c in columns}
    not_reported_counts: Counter[str] = Counter()
    for cell in cells:
        if cell.tone == "not_reported" and cell.column_id in col_map:
            not_reported_counts[col_map[cell.column_id].name] += 1
    for col_name, cnt in not_reported_counts.most_common(2):
        gaps.append(
            {
                "id": f"gap-col-{col_name.lower().replace(' ', '-')}",
                "severity": "medium",
                "title": f"Sparse reporting in '{col_name}'",
                "detail": f"{cnt} paper(s) omit '{col_name}', leaving an open comparison gap.",
            }
        )
    full_text = " ".join(psg.text.lower() for psg in passages)
    if "monsoon" in full_text or "india" in full_text:
        gaps.append(
            {
                "id": "gap-regional",
                "severity": "medium",
                "title": "Regional & seasonal generalization gap",
                "detail": (
                    "Papers test limited sites/climates; cross-region Indian seasonal benchmarks "
                    "(monsoon vs clear-sky) remain under-explored."
                ),
            }
        )

    # 3. Topic & shared-concept graph
    nodes: list[dict[str, Any]] = []
    edges: list[dict[str, str]] = []
    topic_to_papers: dict[str, list[str]] = defaultdict(list)

    for p in papers:
        nodes.append(
            {
                "id": f"paper:{p.id}",
                "label": p.title.split(":")[0][:32],
                "type": "paper",
                "score": p.quality_score,
            }
        )
        for tag in p.tags or []:
            topic_to_papers[tag].append(p.id)

    for tag, pids in topic_to_papers.items():
        if not pids:
            continue
        nodes.append({"id": f"topic:{tag}", "label": tag, "type": "topic", "score": len(pids)})
        for pid in pids:
            edges.append({"source": f"paper:{pid}", "target": f"topic:{tag}", "label": "tagged"})

    # 4. Crowdedness score (0-100)
    recent_count = sum(1 for p in papers if p.year and p.year >= 2023)
    recency_ratio = recent_count / len(papers)
    diversity = min(1.0, len(tag_counter) / 6.0)
    crowded = min(
        100, int(round(30 * min(1.0, len(papers) / 10.0) + 45 * recency_ratio + 25 * diversity))
    )
    label = (
        "Crowded — differentiate with novel benchmark/region"
        if crowded >= 70
        else "Active — strong opportunity for focused synthesis"
        if crowded >= 40
        else "Emerging — low saturation"
    )

    # 5. Reading priority list (quality + recency weighted)
    ranked = sorted(
        papers,
        key=lambda p: p.quality_score * 0.7 + ((p.year or 2020) - 2018) * 4,
        reverse=True,
    )
    reading_priority = [
        {
            "paperId": p.id,
            "title": p.title,
            "year": p.year,
            "qualityScore": p.quality_score,
            "estimatedReadMinutes": p.estimated_read_minutes or 15,
            "reason": (
                "High quality & reproducible"
                if p.quality_score >= 85
                else "Core comparative method"
                if p.quality_score >= 75
                else "Key limitation/baseline context"
            ),
        }
        for p in ranked
    ]
    total_minutes = sum(item["estimatedReadMinutes"] for item in reading_priority)

    return {
        "projectId": project_id,
        "paperCount": len(papers),
        "crowdednessScore": crowded,
        "crowdednessLabel": label,
        "trendsByYear": trends_by_year,
        "topTags": [{"tag": k, "count": v} for k, v in tag_counter.most_common(6)],
        "gaps": gaps,
        "graph": {"nodes": nodes, "edges": edges},
        "readingPriority": reading_priority,
        "totalReadMinutes": total_minutes,
    }
