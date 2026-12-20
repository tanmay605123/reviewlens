"""Learning tools: summaries, tutor quiz, flashcards, viva helper, and audio narration script."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Paper, Passage


def build_paper_learning_kit(db: Session, paper: Paper) -> dict[str, Any]:
    passages = (
        db.execute(select(Passage).where(Passage.paper_id == paper.id).order_by(Passage.page))
        .scalars()
        .all()
    )
    first_text = passages[0].text if passages else "No parsed passages available yet."
    result_psg = next(
        (p for p in passages if "result" in p.section.lower()), passages[-1] if passages else None
    )
    dataset_psg = next((p for p in passages if "data" in p.section.lower()), None)
    repro = paper.reproducibility or {}

    one_line = f"{paper.title} ({paper.year or 'n.d.'}): {first_text[:130].rstrip('.')}."
    one_min = " ".join(p.text for p in passages[:2]) or one_line
    five_min = "\n\n".join(f"[{p.section}, p.{p.page}] {p.text}" for p in passages[:6]) or one_min

    quiz = [
        {
            "id": f"q1-{paper.id[:6]}",
            "question": f"What is the primary methodology or focus described in '{paper.title}'?",
            "options": [
                first_text[:95] + ("…" if len(first_text) > 95 else ""),
                "Manual survey questionnaire without quantitative evaluation",
                "Unrelated historical literature review",
            ],
            "answerIndex": 0,
            "passageId": passages[0].id if passages else None,
            "explanation": "Grounded directly in the paper's earliest parsed section.",
        },
        {
            "id": f"q2-{paper.id[:6]}",
            "question": (
                "Does this paper report statistical significance tests in the extracted text?"
            ),
            "options": ["Yes", "No / not reported"],
            "answerIndex": 0 if repro.get("statisticalTestsReported") else 1,
            "passageId": result_psg.id if result_psg else None,
            "explanation": (
                "Significance testing was detected in the paper's evaluation."
                if repro.get("statisticalTestsReported")
                else "No standard significance test (e.g., t-test, Wilcoxon, DM) was detected."
            ),
        },
    ]

    flashcards = [
        {
            "front": f"Key Method — {paper.title.split(':')[0]}",
            "back": first_text,
            "passageId": passages[0].id if passages else None,
        },
        {
            "front": "Dataset & Setup",
            "back": dataset_psg.text
            if dataset_psg
            else "Dataset details not explicitly separated.",
            "passageId": dataset_psg.id if dataset_psg else None,
        },
        {
            "front": "Headline Result",
            "back": result_psg.text if result_psg else "Upload full PDF to extract results.",
            "passageId": result_psg.id if result_psg else None,
        },
    ]

    viva_questions = [
        f"Why did you include '{paper.title}' ({paper.year or 'n.d.'}) in your literature review?",
        "How comparable are the metrics and evaluation horizon across your other sources?",
        (
            "This paper lacks statistical significance tests — "
            "how would you defend its claims in your viva?"
            if not repro.get("statisticalTestsReported")
            else "Which statistical test validated this paper's improvement over its baseline?"
        ),
        (
            "Since the dataset is unavailable/private, what replication risk does that introduce?"
            if not repro.get("datasetAvailable")
            else "How can this paper's public dataset be reused or extended for Indian conditions?"
        ),
    ]

    audio_script = (
        f"Summary of {paper.title}, published in {paper.year or 'an unspecified year'}. "
        f"Quality score is {paper.quality_score} out of 100. "
        f"{one_min}"
    )

    return {
        "paperId": paper.id,
        "title": paper.title,
        "summaries": {"oneLine": one_line, "oneMinute": one_min, "fiveMinute": five_min},
        "quiz": quiz,
        "flashcards": flashcards,
        "vivaQuestions": viva_questions,
        "audioScript": audio_script,
    }
