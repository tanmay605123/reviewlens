"""Unit tests for the academic PDF parsing pipeline and BibTeX importer."""

from pathlib import Path

import fitz  # PyMuPDF

from app.services.bibtex import parse_bibtex
from app.services.parser import parse_pdf_document


def _make_sample_pdf(path: Path) -> None:
    doc = fitz.open()
    page1 = doc.new_page()
    page1.insert_text((72, 72), "Deep Solar Irradiance Forecasting in India", fontsize=16)
    page1.insert_text((72, 100), "Asha Sharma and Rohan Nair", fontsize=11)
    page1.insert_text((72, 125), "DOI: 10.1109/test.2024.12345  2024", fontsize=10)
    page1.insert_text((72, 160), "Abstract", fontsize=13)
    page1.insert_text(
        (72, 185),
        "This paper evaluates a patch-based transformer model on solar forecasting across five Indian sites.",
        fontsize=10,
    )
    page1.insert_text((72, 225), "Method", fontsize=13)
    page1.insert_text(
        (72, 250),
        "Our open-source code is available on github.com/example/solar and uses baseline Bi-LSTM comparisons.",
        fontsize=10,
    )

    page2 = doc.new_page()
    page2.insert_text((72, 72), "Dataset", fontsize=13)
    page2.insert_text(
        (72, 95),
        "We use a public dataset from Zenodo with n = 12000 hourly solar records across Rajasthan and Gujarat.",
        fontsize=10,
    )
    page2.insert_text((72, 135), "Results", fontsize=13)
    page2.insert_text(
        (72, 160),
        "The model achieves RMSE 0.041 outperforming the baseline significantly (Diebold-Mariano p < 0.01).",
        fontsize=10,
    )
    doc.save(path)
    doc.close()


def test_parse_pdf_extracts_sections_passages_and_doi(tmp_path: Path) -> None:
    pdf_path = tmp_path / "sample.pdf"
    _make_sample_pdf(pdf_path)

    result = parse_pdf_document(pdf_path, paper_id="abc12345-6789", fallback_filename="sample.pdf")

    assert "Deep Solar Irradiance" in result.title
    assert result.doi == "10.1109/test.2024.12345"
    assert result.year == 2024
    assert result.page_count == 2
    assert "Abstract" in result.sections_found
    assert "Method" in result.sections_found
    assert "Dataset" in result.sections_found
    assert "Results" in result.sections_found
    assert len(result.passages) >= 4
    assert all(p.bbox is not None for p in result.passages)
    assert result.reproducibility_hints["codeAvailable"] is True
    assert result.reproducibility_hints["datasetAvailable"] is True
    assert result.reproducibility_hints["sampleSizeReported"] is True
    assert result.reproducibility_hints["baselinesIncluded"] is True
    assert result.reproducibility_hints["statisticalTestsReported"] is True


def test_parse_bibtex_entries() -> None:
    bib = """
    @article{sharma2024solar,
      title = {SolarFormer: Patch Attention for PV Forecasting},
      author = {A. Sharma and R. Nair},
      journal = {IEEE Transactions on Sustainable Energy},
      year = {2024},
      doi = {10.1109/demo.2024.001}
    }
    @inproceedings{patel2023lstm,
      title = {Bi-LSTM Rooftop Solar Forecasting},
      author = {M. Patel and S. Kulkarni},
      booktitle = {Energy AI Conference},
      year = {2023}
    }
    """
    entries = parse_bibtex(bib)
    assert len(entries) == 2
    assert entries[0].doi == "10.1109/demo.2024.001"
    assert entries[0].authors == ["A. Sharma", "R. Nair"]
    assert entries[1].year == 2023
