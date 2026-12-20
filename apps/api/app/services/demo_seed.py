"""Seed the 5-paper starter demo project ('Try with 5 demo papers')."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Paper, Passage, Project

DEMO_PAPERS = [
    {
        "short": "DM1",
        "title": "SolarFormer: Multi-Horizon PV Forecasting with Patch Attention",
        "authors": ["A. Sharma", "R. Nair"],
        "year": 2024,
        "venue": "IEEE Transactions on Sustainable Energy",
        "doi": "10.1109/demo.2024.001",
        "tags": ["Transformer", "India"],
        "page_count": 14,
        "estimated_read_minutes": 22,
        "quality_score": 91,
        "reproducibility": {
            "codeAvailable": True,
            "datasetAvailable": True,
            "sampleSizeReported": True,
            "baselinesIncluded": True,
            "statisticalTestsReported": True,
        },
        "passages": [
            (
                "Method",
                4,
                "We divide 7-day irradiance series into 16-step non-overlapping patches and apply multi-head self-attention with exogenous cloud-cover tokens.",
            ),
            (
                "Dataset",
                6,
                "Experiments use 15-minute measurements from five NIWE solar monitoring stations across Rajasthan, Gujarat, and Tamil Nadu (2019-2023).",
            ),
            (
                "Results",
                9,
                "At the 24-hour horizon, SolarFormer achieves a normalized RMSE of 0.041, outperforming the Bi-LSTM baseline (0.056) across all five stations.",
            ),
            (
                "Results",
                10,
                "Diebold-Mariano tests confirm the error reduction is statistically significant at p < 0.01 for every site evaluated.",
            ),
        ],
    },
    {
        "short": "DM2",
        "title": "Bi-LSTM with Weather Fusion for Rooftop Solar Grids",
        "authors": ["M. Patel", "S. Kulkarni"],
        "year": 2023,
        "venue": "Applied Energy",
        "doi": "10.1016/demo.2023.002",
        "tags": ["LSTM", "Weather"],
        "page_count": 11,
        "estimated_read_minutes": 18,
        "quality_score": 76,
        "reproducibility": {
            "codeAvailable": False,
            "datasetAvailable": True,
            "sampleSizeReported": True,
            "baselinesIncluded": True,
            "statisticalTestsReported": False,
        },
        "passages": [
            (
                "Method",
                4,
                "A two-layer bidirectional LSTM processes lagged PV output while an additive attention layer weights temperature and humidity readings.",
            ),
            (
                "Dataset",
                5,
                "Data were collected hourly from a single 120 kW rooftop array in Pune over 18 months.",
            ),
            (
                "Results",
                8,
                "The weather-fused Bi-LSTM achieves a normalized MAE of 0.058 over 24-hour forecasts; RMSE values are not provided.",
            ),
        ],
    },
    {
        "short": "DM3",
        "title": "Lightweight Informer Variants for Edge Solar Inverters",
        "authors": ["K. Rao", "L. Chen"],
        "year": 2024,
        "venue": "Renewable Energy",
        "doi": "10.1016/demo.2024.003",
        "tags": ["Edge AI", "Transformer"],
        "page_count": 9,
        "estimated_read_minutes": 15,
        "quality_score": 68,
        "reproducibility": {
            "codeAvailable": True,
            "datasetAvailable": False,
            "sampleSizeReported": True,
            "baselinesIncluded": True,
            "statisticalTestsReported": False,
        },
        "passages": [
            (
                "Method",
                3,
                "Structured pruning removes 40% of ProbSparse attention heads to fit within a 4 MB microcontroller budget.",
            ),
            (
                "Dataset",
                5,
                "Evaluation is conducted on a proprietary utility log that cannot be released publicly due to NDA restrictions.",
            ),
            (
                "Results",
                7,
                "On 6-hour ahead forecasts, the pruned Informer records an RMSE of 0.064 with 11 ms inference latency.",
            ),
        ],
    },
    {
        "short": "DM4",
        "title": "Hybrid CNN-GRU Forecasting Under Indian Monsoon Cloud Transients",
        "authors": ["D. Verma", "P. Banerjee"],
        "year": 2022,
        "venue": "Energy Reports",
        "doi": "10.1016/demo.2022.004",
        "tags": ["CNN-GRU", "Monsoon"],
        "page_count": 12,
        "estimated_read_minutes": 19,
        "quality_score": 80,
        "reproducibility": {
            "codeAvailable": True,
            "datasetAvailable": True,
            "sampleSizeReported": True,
            "baselinesIncluded": True,
            "statisticalTestsReported": False,
        },
        "passages": [
            (
                "Method",
                4,
                "1D convolutions extract short-term cloud ramp features before a stacked GRU produces multi-step generation forecasts.",
            ),
            (
                "Dataset",
                5,
                "Training spans three monsoon seasons across two public solar sites in Maharashtra and Karnataka.",
            ),
            (
                "Results",
                9,
                "Hybrid CNN-GRU reaches RMSE 0.049 during clear-sky days and 0.072 during heavy monsoon cloud cover at 24-hour horizons.",
            ),
        ],
    },
    {
        "short": "DM5",
        "title": "Physics-Informed Solar Net for Low-Data Microgrids",
        "authors": ["N. Iyer", "T. Deshmukh"],
        "year": 2025,
        "venue": "Solar Energy",
        "doi": "10.1016/demo.2025.005",
        "tags": ["Physics-AI", "Microgrid"],
        "page_count": 13,
        "estimated_read_minutes": 21,
        "quality_score": 88,
        "reproducibility": {
            "codeAvailable": True,
            "datasetAvailable": True,
            "sampleSizeReported": True,
            "baselinesIncluded": True,
            "statisticalTestsReported": True,
        },
        "passages": [
            (
                "Method",
                4,
                "Clear-sky irradiance equations constrain the neural loss function to prevent physically impossible nighttime generation predictions.",
            ),
            (
                "Dataset",
                6,
                "Evaluated on four rural microgrid datasets in Odisha and Assam with fewer than 90 days of labeled readings each.",
            ),
            (
                "Results",
                10,
                "Adding physics constraints cuts 24-hour RMSE from 0.069 to 0.046 (Wilcoxon p < 0.05) under low-data regimes.",
            ),
        ],
    },
]


def seed_demo_project(db: Session, workspace_id: str) -> Project:
    """Create or return the workspace's 5-paper demo project."""
    existing = db.execute(
        select(Project).where(Project.workspace_id == workspace_id, Project.is_demo.is_(True))
    ).scalar_one_or_none()
    if existing:
        return existing

    project = Project(
        workspace_id=workspace_id,
        title="Demo: Transformer vs. LSTM for Solar Power Forecasting",
        description="Preloaded 5-paper starter project for exploring ReviewLens.",
        goal="thesis",
        citation_style="IEEE",
        explain_mode="standard",
        is_demo=True,
    )
    db.add(project)
    db.flush()

    for idx, spec in enumerate(DEMO_PAPERS, start=1):
        paper = Paper(
            project_id=project.id,
            title=spec["title"],
            authors=spec["authors"],
            year=spec["year"],
            venue=spec["venue"],
            doi=spec["doi"],
            source="demo",
            parse_status="ready",
            parse_progress=100,
            parser_used="demo_seed",
            sections_found=["Method", "Dataset", "Results"],
            health_warnings=[],
            status="included",
            tags=spec["tags"],
            page_count=spec["page_count"],
            estimated_read_minutes=spec["estimated_read_minutes"],
            quality_score=spec["quality_score"],
            reproducibility=spec["reproducibility"],
            verified_reference=True,
            retracted_alert=False,
        )
        db.add(paper)
        db.flush()

        for p_idx, (section, page, text) in enumerate(spec["passages"], start=1):
            db.add(
                Passage(
                    id=f"{paper.id[:8].upper()}-{spec['short']}-{idx}-{p_idx:02d}",
                    paper_id=paper.id,
                    section=section,
                    page=page,
                    text=text,
                    bbox={
                        "x0": 72.0,
                        "y0": 180.0 + p_idx * 40,
                        "x1": 520.0,
                        "y1": 215.0 + p_idx * 40,
                    },
                    token_count=len(text.split()),
                )
            )

    db.commit()
    db.refresh(project)
    return project
