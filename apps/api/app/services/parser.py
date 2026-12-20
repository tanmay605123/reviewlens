"""Academic PDF parsing pipeline: optional GROBID -> PyMuPDF -> pdfplumber fallback -> OCR hook."""

from __future__ import annotations

import math
import re
import shutil
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path

import fitz  # PyMuPDF
import httpx
import pdfplumber

from app.config import get_settings

SECTION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("Abstract", re.compile(r"^\s*abstract\s*$", re.IGNORECASE)),
    ("Introduction", re.compile(r"^\s*(\d+\.?\s*)?introduction\s*$", re.IGNORECASE)),
    (
        "Related Work",
        re.compile(r"^\s*(\d+\.?\s*)?(related work|literature review|background)\s*$", re.I),
    ),
    (
        "Method",
        re.compile(
            r"^\s*(\d+\.?\s*)?(method|methods|methodology|proposed approach|architecture)\s*$", re.I
        ),
    ),
    (
        "Dataset",
        re.compile(
            r"^\s*(\d+\.?\s*)?(data|dataset|datasets|experimental setup|experiments)\s*$", re.I
        ),
    ),
    (
        "Results",
        re.compile(r"^\s*(\d+\.?\s*)?(results|evaluation|findings|performance)\s*$", re.I),
    ),
    ("Discussion", re.compile(r"^\s*(\d+\.?\s*)?discussion\s*$", re.IGNORECASE)),
    ("Limitations", re.compile(r"^\s*(\d+\.?\s*)?(limitations|threats to validity)\s*$", re.I)),
    (
        "Future Work",
        re.compile(r"^\s*(\d+\.?\s*)?(future work|open challenges)\s*$", re.IGNORECASE),
    ),
    ("Conclusion", re.compile(r"^\s*(\d+\.?\s*)?(conclusion|conclusions)\s*$", re.IGNORECASE)),
    ("References", re.compile(r"^\s*(references|bibliography)\s*$", re.IGNORECASE)),
]

DOI_RE = re.compile(r"\b(10\.\d{4,9}/[-._;()/:A-Za-z0-9]+)\b")
YEAR_RE = re.compile(r"\b(19[9]\d|20[0-2]\d)\b")
ARXIV_RE = re.compile(r"\barXiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?)\b", re.IGNORECASE)


@dataclass
class ParsedPassage:
    id: str
    section: str
    text: str
    page: int
    bbox: dict[str, float] | None
    token_count: int


@dataclass
class ParseResult:
    title: str
    authors: list[str]
    year: int | None
    doi: str | None
    arxiv_id: str | None
    page_count: int
    estimated_read_minutes: int
    parser_used: str
    sections_found: list[str] = field(default_factory=list)
    passages: list[ParsedPassage] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    reproducibility_hints: dict[str, bool] = field(default_factory=dict)


def _detect_section(text: str) -> str | None:
    stripped = text.strip()
    if len(stripped) > 64:
        return None
    for canonical, pattern in SECTION_PATTERNS:
        if pattern.match(stripped):
            return canonical
    return None


def _estimate_tokens(text: str) -> int:
    return max(1, len(text.split()))


def _detect_reproducibility(full_text: str) -> dict[str, bool]:
    lower = full_text.lower()
    return {
        "codeAvailable": bool(
            re.search(r"github\.com/|gitlab\.com/|code is available|open[- ]source", lower)
        ),
        "datasetAvailable": bool(
            re.search(r"zenodo|kaggle|huggingface|public dataset|dataset is available", lower)
        ),
        "sampleSizeReported": bool(
            re.search(r"\bn\s*=\s*\d+|sample size|participants|records", lower)
        ),
        "baselinesIncluded": bool(
            re.search(r"\bbaseline|\bcompared (with|to|against)|\boutperform", lower)
        ),
        "statisticalTestsReported": bool(
            re.search(
                r"p\s*[<≤]\s*0\.\d+|t-test|anova|wilcoxon|diebold[- ]mariano|confidence interval",
                lower,
            )
        ),
    }


def _compute_initial_quality(
    repro: dict[str, bool], warnings: list[str], passage_count: int
) -> int:
    score = 30
    score += 12 if repro.get("codeAvailable") else 0
    score += 12 if repro.get("datasetAvailable") else 0
    score += 12 if repro.get("sampleSizeReported") else 0
    score += 12 if repro.get("baselinesIncluded") else 0
    score += 12 if repro.get("statisticalTestsReported") else 0
    if passage_count >= 6:
        score += 10
    score -= min(20, 5 * len(warnings))
    return max(10, min(100, score))


def compute_quality_score(repro: dict[str, bool], warnings: list[str], passage_count: int) -> int:
    return _compute_initial_quality(repro, warnings, passage_count)


def _extract_authors_heuristic(first_page_lines: list[str], title: str) -> list[str]:
    authors: list[str] = []
    for line in first_page_lines[:10]:
        cleaned = line.strip()
        if not cleaned or cleaned == title or len(cleaned) > 120:
            continue
        if re.search(
            r"@|university|institute|department|abstract|doi|arxiv", cleaned, re.IGNORECASE
        ):
            continue
        if "," in cleaned or " and " in cleaned.lower():
            parts = re.split(r",|\band\b", cleaned)
            for part in parts:
                name = part.strip()
                if 3 <= len(name) <= 45 and re.match(r"^[A-Z][A-Za-z.\s-]+$", name):
                    authors.append(name)
            if authors:
                return authors[:8]
    return authors


def _try_grobid_metadata(pdf_path: Path) -> tuple[str | None, list[str], str | None]:
    grobid_url = get_settings().grobid_url.strip().rstrip("/")
    if not grobid_url:
        return None, [], None
    try:
        with pdf_path.open("rb") as fh:
            resp = httpx.post(
                f"{grobid_url}/api/processHeaderDocument",
                files={"input": (pdf_path.name, fh, "application/pdf")},
                timeout=8.0,
            )
        if resp.status_code != 200 or not resp.text:
            return None, [], None
        root = ET.fromstring(resp.text)
        ns = {"tei": "http://www.tei-c.org/ns/1.0"}
        title_el = root.find(".//tei:titleStmt/tei:title", ns)
        title = title_el.text.strip() if title_el is not None and title_el.text else None
        authors: list[str] = []
        for author in root.findall(".//tei:sourceDesc//tei:author/tei:persName", ns):
            fore = author.find("tei:forename", ns)
            sur = author.find("tei:surname", ns)
            parts = [el.text.strip() for el in (fore, sur) if el is not None and el.text]
            if parts:
                authors.append(" ".join(parts))
        doi_el = root.find(".//tei:idno[@type='DOI']", ns)
        doi = doi_el.text.strip() if doi_el is not None and doi_el.text else None
        return title, authors, doi
    except Exception:
        return None, [], None


def _parse_with_pymupdf(
    pdf_path: Path, short_id: str
) -> tuple[int, list[ParsedPassage], list[str], list[str], str, str | None]:
    doc = fitz.open(pdf_path)
    page_count = doc.page_count
    passages: list[ParsedPassage] = []
    sections_found: list[str] = []
    current_section = "Header"
    section_counter = 0
    full_text_parts: list[str] = []
    first_page_lines: list[str] = []
    meta_title = (doc.metadata or {}).get("title") or None

    for page_index in range(page_count):
        page = doc[page_index]
        blocks = page.get_text("blocks")
        blocks.sort(key=lambda b: (round(b[1], 1), round(b[0], 1)))

        for block in blocks:
            x0, y0, x1, y1, raw_text, *_ = block
            text = re.sub(r"\s+", " ", (raw_text or "")).strip()
            if not text:
                continue
            if page_index == 0:
                first_page_lines.append(text)
            full_text_parts.append(text)

            detected = _detect_section(text)
            if detected:
                current_section = detected
                if detected not in sections_found:
                    sections_found.append(detected)
                    section_counter += 1
                continue

            if len(text) < 25:
                continue

            sec_num = max(1, section_counter)
            p_id = f"P{short_id}-S{sec_num}-{len(passages) + 1:02d}"
            passages.append(
                ParsedPassage(
                    id=p_id,
                    section=current_section,
                    text=text,
                    page=page_index + 1,
                    bbox={
                        "x0": round(x0, 1),
                        "y0": round(y0, 1),
                        "x1": round(x1, 1),
                        "y1": round(y1, 1),
                    },
                    token_count=_estimate_tokens(text),
                )
            )

    doc.close()
    return (
        page_count,
        passages,
        sections_found,
        first_page_lines,
        "\n".join(full_text_parts),
        meta_title,
    )


def _parse_with_pdfplumber(
    pdf_path: Path, short_id: str
) -> tuple[int, list[ParsedPassage], list[str], list[str], str]:
    passages: list[ParsedPassage] = []
    sections_found: list[str] = []
    current_section = "Body"
    section_counter = 1
    first_page_lines: list[str] = []
    full_text_parts: list[str] = []

    with pdfplumber.open(pdf_path) as pdf:
        page_count = len(pdf.pages)
        for page_index, page in enumerate(pdf.pages):
            text = page.extract_text() or ""
            for raw_para in text.split("\n\n"):
                para = re.sub(r"\s+", " ", raw_para).strip()
                if not para:
                    continue
                if page_index == 0:
                    first_page_lines.append(para)
                full_text_parts.append(para)
                detected = _detect_section(para)
                if detected:
                    current_section = detected
                    if detected not in sections_found:
                        sections_found.append(detected)
                        section_counter += 1
                    continue
                if len(para) < 25:
                    continue
                passages.append(
                    ParsedPassage(
                        id=f"P{short_id}-S{section_counter}-{len(passages) + 1:02d}",
                        section=current_section,
                        text=para,
                        page=page_index + 1,
                        bbox=None,
                        token_count=_estimate_tokens(para),
                    )
                )
    return page_count, passages, sections_found, first_page_lines, "\n".join(full_text_parts)


def parse_pdf_document(
    pdf_path: Path, paper_id: str, fallback_filename: str = "paper.pdf"
) -> ParseResult:
    """Parse an uploaded academic PDF into structured metadata and passage IDs."""
    short_id = paper_id.replace("-", "")[:6].upper()
    warnings: list[str] = []
    parser_used = "pymupdf"

    grobid_title, grobid_authors, grobid_doi = _try_grobid_metadata(pdf_path)
    meta_title: str | None = None

    try:
        page_count, passages, sections_found, first_page_lines, full_text, meta_title = (
            _parse_with_pymupdf(pdf_path, short_id)
        )
    except Exception:
        parser_used = "pdfplumber"
        page_count, passages, sections_found, first_page_lines, full_text = _parse_with_pdfplumber(
            pdf_path, short_id
        )

    # Low text density check -> fallback to pdfplumber, then warn about scanned OCR
    if len(full_text.strip()) < 80 and parser_used != "pdfplumber":
        try:
            page_count, passages, sections_found, first_page_lines, full_text = (
                _parse_with_pdfplumber(pdf_path, short_id)
            )
            parser_used = "pdfplumber"
        except Exception:
            pass

    if len(full_text.strip()) < 80:
        if get_settings().enable_ocr and shutil.which("tesseract"):
            warnings.append("Low text density detected; OCR fallback is enabled.")
        else:
            warnings.append(
                "Very little selectable text found (may be a scanned PDF). "
                "Install Tesseract OCR or verify text manually."
            )

    if grobid_title:
        parser_used = f"grobid+{parser_used}"

    clean_fallback = Path(fallback_filename).stem.replace("_", " ").replace("-", " ").strip()
    title = (
        grobid_title
        or (meta_title.strip() if meta_title and len(meta_title.strip()) > 6 else None)
        or (first_page_lines[0][:240] if first_page_lines else clean_fallback or "Untitled Paper")
    )
    authors = grobid_authors or _extract_authors_heuristic(first_page_lines, title)

    doi_match = DOI_RE.search(full_text)
    doi = grobid_doi or (doi_match.group(1).rstrip(".,;)") if doi_match else None)
    arxiv_match = ARXIV_RE.search(full_text)
    arxiv_id = arxiv_match.group(1) if arxiv_match else None
    year_match = YEAR_RE.search(
        first_page_lines[0] + " " + " ".join(first_page_lines[:4]) if first_page_lines else ""
    )
    year = int(year_match.group(1)) if year_match else None

    if not authors:
        warnings.append("Authors could not be detected automatically — please review.")
    if not sections_found:
        warnings.append("Standard section headings (Abstract, Method, Results) were not detected.")
    if not doi:
        warnings.append("No DOI found in PDF text; add one to verify against Crossref/OpenAlex.")

    word_count = len(full_text.split())
    estimated_read_minutes = max(1, math.ceil(word_count / 200))
    repro = _detect_reproducibility(full_text)

    return ParseResult(
        title=title[:500],
        authors=authors,
        year=year,
        doi=doi,
        arxiv_id=arxiv_id,
        page_count=max(1, page_count),
        estimated_read_minutes=estimated_read_minutes,
        parser_used=parser_used,
        sections_found=sections_found,
        passages=passages,
        warnings=warnings,
        reproducibility_hints=repro,
    )
