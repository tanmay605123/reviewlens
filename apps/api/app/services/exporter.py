"""Export literature reviews to Word (.docx), PDF (.pdf), Markdown, LaTeX, and Slide Outline."""

from __future__ import annotations

import io
from typing import Any

import fitz  # PyMuPDF
from docx import Document
from docx.shared import Pt, RGBColor


def export_review_docx(payload: dict[str, Any]) -> bytes:
    doc = Document()
    title = doc.add_heading(payload["title"], level=0)
    for run in title.runs:
        run.font.color.rgb = RGBColor(0x37, 0x30, 0xA3)

    meta = doc.add_paragraph(
        f"Structure: {payload['structure'].upper()}  |  "
        f"Citation style: {payload['citationStyle']}  |  "
        f"Level: {payload['explainMode'].title()}  |  "
        "Verified by ReviewLens (no source, no sentence)"
    )
    for run in meta.runs:
        run.font.size = Pt(9.5)
        run.font.color.rgb = RGBColor(0x47, 0x55, 0x69)

    for section in payload["sections"]:
        doc.add_heading(section["heading"], level=1)
        if not section["sentences"]:
            p = doc.add_paragraph("No cited sentences generated for this section yet.")
            p.runs[0].italic = True
            continue
        for sent in section["sentences"]:
            p = doc.add_paragraph()
            body_run = p.add_run(sent["text"])
            body_run.font.name = "Georgia"
            body_run.font.size = Pt(11)
            src_ids = ", ".join(sent["passageIds"])
            if src_ids:
                tag = p.add_run(f"  [Source: {src_ids}]")
                tag.font.size = Pt(8.5)
                tag.font.color.rgb = RGBColor(0x0D, 0x94, 0x88)

    doc.add_heading("References", level=1)
    for ref in payload["references"]:
        p = doc.add_paragraph(ref["formatted"])
        for run in p.runs:
            run.font.size = Pt(10)

    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


def export_review_pdf(payload: dict[str, Any]) -> bytes:
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)  # A4
    margin_x = 54
    max_width = 595 - 2 * margin_x
    y = 56.0

    def ensure_space(needed: float) -> None:
        nonlocal page, y
        if y + needed > 790:
            page = doc.new_page(width=595, height=842)
            y = 56.0

    def draw_wrapped(
        text: str,
        fontsize: float,
        color: tuple[float, float, float],
        fontname: str = "tiro",
        gap: float = 8.0,
    ) -> None:
        nonlocal y
        approx_chars_per_line = max(30, int(max_width / (fontsize * 0.48)))
        lines = max(1, (len(text) // approx_chars_per_line) + 2)
        rect_h = lines * (fontsize * 1.45) + 8
        ensure_space(rect_h)
        rect = fitz.Rect(margin_x, y, margin_x + max_width, y + rect_h)
        page.insert_textbox(rect, text, fontsize=fontsize, fontname=fontname, color=color)
        y += rect_h + gap

    draw_wrapped(payload["title"], 18, (0.216, 0.188, 0.639), fontname="hebo", gap=6)
    draw_wrapped(
        f"Style: {payload['citationStyle']}  |  Structure: {payload['structure'].upper()}  |  "
        "Every sentence linked to a verified source passage.",
        9,
        (0.35, 0.40, 0.48),
        fontname="helv",
        gap=14,
    )

    for section in payload["sections"]:
        ensure_space(40)
        draw_wrapped(section["heading"], 13, (0.07, 0.09, 0.15), fontname="hebo", gap=4)
        for sent in section["sentences"]:
            src = ", ".join(sent["passageIds"])
            line = f"{sent['text']} [Source: {src}]" if src else sent["text"]
            draw_wrapped(line, 10.5, (0.12, 0.14, 0.18), fontname="tiro", gap=6)

    ensure_space(40)
    draw_wrapped("References", 13, (0.216, 0.188, 0.639), fontname="hebo", gap=4)
    for ref in payload["references"]:
        draw_wrapped(ref["formatted"], 9.5, (0.15, 0.18, 0.22), fontname="tiro", gap=4)

    # Add page numbers
    for idx, p in enumerate(doc, start=1):
        p.insert_text(
            (595 / 2 - 18, 822),
            f"Page {idx} / {len(doc)}",
            fontsize=8.5,
            fontname="helv",
            color=(0.45, 0.48, 0.55),
        )

    data = doc.tobytes()
    doc.close()
    return data


def export_review_markdown(payload: dict[str, Any]) -> bytes:
    lines: list[str] = [
        f"# {payload['title']}",
        "",
        (
            f"> Structure: **{payload['structure'].upper()}** · "
            f"Citation Style: **{payload['citationStyle']}** · Verified by ReviewLens"
        ),
        "",
    ]
    for section in payload["sections"]:
        lines.append(f"## {section['heading']}")
        lines.append("")
        for sent in section["sentences"]:
            src = ", ".join(f"`{pid}`" for pid in sent["passageIds"])
            lines.append(f"{sent['text']} ({src})")
        lines.append("")
    lines.append("## References")
    lines.append("")
    for ref in payload["references"]:
        lines.append(f"- {ref['formatted']}")
    return "\n".join(lines).encode("utf-8")


def export_review_latex(payload: dict[str, Any]) -> bytes:
    def esc(text: str) -> str:
        return (
            text.replace("\\", "\\textbackslash{}")
            .replace("&", "\\&")
            .replace("%", "\\%")
            .replace("_", "\\_")
            .replace("#", "\\#")
        )

    lines = [
        "\\documentclass[11pt]{article}",
        "\\usepackage[margin=1in]{geometry}",
        f"\\title{{{esc(payload['title'])}}}",
        "\\date{}",
        "\\begin{document}",
        "\\maketitle",
        "",
    ]
    for section in payload["sections"]:
        lines.append(f"\\section{{{esc(section['heading'])}}}")
        for sent in section["sentences"]:
            lines.append(esc(sent["text"]))
        lines.append("")
    lines.append("\\section*{References}")
    lines.append("\\begin{itemize}")
    for ref in payload["references"]:
        lines.append(f"  \\item {esc(ref['formatted'])}")
    lines.append("\\end{itemize}")
    lines.append("\\end{document}")
    return "\n".join(lines).encode("utf-8")


def export_review_slides(payload: dict[str, Any]) -> bytes:
    lines = [
        f"# Slide Outline: {payload['title']}",
        "",
        "## Slide 1 — Title & Scope",
        f"- Review structure: {payload['structure'].upper()}",
        f"- Citation style: {payload['citationStyle']}",
        f"- Total verified sentences: {sum(len(s['sentences']) for s in payload['sections'])}",
        "",
    ]
    for idx, section in enumerate(payload["sections"], start=2):
        lines.append(f"## Slide {idx} — {section['heading']}")
        for sent in section["sentences"][:3]:
            lines.append(f"- {sent['text']}")
        lines.append("")
    lines.append(f"## Slide {len(payload['sections']) + 2} — Key References")
    for ref in payload["references"][:6]:
        lines.append(f"- {ref['formatted']}")
    return "\n".join(lines).encode("utf-8")
