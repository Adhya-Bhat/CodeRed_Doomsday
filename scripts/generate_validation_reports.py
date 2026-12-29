"""Generate PDF validation reports and compact website export bundle for Indigenous SDA Dual AI.

Outputs:
  - reports/madleo_validation_report.pdf
  - reports/esa_validation_report.pdf
  - reports/dual_model_validation_report.pdf
  - CodeRed_Doomsday_WebExperience/public/data/ai_validation/summary.json
  - CodeRed_Doomsday_WebExperience/public/assets/ai_validation/*.png
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

REPO_ROOT = Path(__file__).resolve().parent.parent
WEB_ROOT = REPO_ROOT.parent / "CodeRed_Doomsday_WebExperience"
REPORTS_DIR = REPO_ROOT / "reports"
MAD_DIR = REPO_ROOT / "results" / "madleo_results"
ESA_DIR = REPO_ROOT / "results" / "esa_results"
INT_DIR = REPO_ROOT / "results" / "integrated_results"


def _styles():
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle("T", parent=base["Heading1"], fontSize=18, textColor=colors.HexColor("#0f172a"), spaceAfter=6),
        "h2": ParagraphStyle("H2", parent=base["Heading2"], fontSize=12.5, textColor=colors.HexColor("#0f766e"), spaceBefore=10, spaceAfter=4),
        "body": ParagraphStyle("B", parent=base["BodyText"], fontSize=9.2, leading=13, textColor=colors.HexColor("#1e293b"), spaceAfter=4),
        "small": ParagraphStyle("S", parent=base["BodyText"], fontSize=7.8, leading=10.5, textColor=colors.HexColor("#475569")),
    }


def _styled_table(rows, col_widths=None):
    base = getSampleStyleSheet()
    hs = ParagraphStyle("TH", parent=base["BodyText"], fontName="Helvetica-Bold", fontSize=7.8, leading=9.8, textColor=colors.white)
    cs = ParagraphStyle("TD", parent=base["BodyText"], fontSize=7.5, leading=9.6, textColor=colors.HexColor("#1e293b"), wordWrap="CJK")
    wrapped = []
    for ri, row in enumerate(rows):
        st = hs if ri == 0 else cs
        wrapped.append([Paragraph(str(cell).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"), st) for cell in row])
    t = Table(wrapped, colWidths=col_widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#f8fafc"), colors.white]),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def _img(path: Path, width_cm: float = 16.5):
    if not path.exists():
        return Spacer(1, 1)
    from PIL import Image as PILImage
    with PILImage.open(path) as im:
        ratio = im.height / im.width
    return Image(str(path), width=width_cm * cm, height=width_cm * ratio * cm)


def build_madleo_pdf(mad: dict, st: dict, out_path: Path):
    doc = SimpleDocTemplate(str(out_path), pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=1.6 * cm, bottomMargin=1.6 * cm)
    s = []
    s.append(Paragraph("Indigenous SDA — MAD-LEO Real-World Maneuver Detection Report", st["title"]))
    s.append(Paragraph("Dataset: MAD-LEO (doi:10.6084/m9.figshare.33446503.v1, CC BY 4.0) · 1,134 maneuvers + 1,139 stable controls · 11 satellites · 85,680 TLE rows.", st["small"]))
    s.append(Spacer(1, 10))
    pm = mad["primary_orbital_physics_only"]
    sp = mad["split"]
    s.append(Paragraph("1. Validation Protocol & Leakage Prevention", st["h2"]))
    s.append(Paragraph(
        f"Chronological 80/20 split with overlap-group purging: <b>{sp['train_n']}</b> training windows "
        f"({sp['train_pos']} maneuvers, ending {sp['train_end_max_utc'][:10]}) and <b>{sp['test_n']}</b> untouched test windows "
        f"({sp['test_pos']} maneuvers, starting {sp['test_start_min_utc'][:10]}). Straddling purged windows: <b>{sp['purged_straddling_windows']}</b>. "
        f"Overlap-group intersection: <b>{sp['overlap_groups_train_test_intersection']}</b>. All tier/coverage metadata excluded.",
        st["body"],
    ))
    s.append(Paragraph("2. Quantitative Results", st["h2"]))
    rows = [["Model", "Precision", "Recall", "F1", "ROC-AUC", "PR-AUC", "FPR"]]
    for lbl, m in [
        ("Physics ref (|Δa raw| > 20 m)", pm["physics_ref_20m_test"]),
        (f"Physics tuned (|Δa resid| ≥ {pm['physics_baseline_tuned_test']['raw_threshold_m']:.1f} m)", pm["physics_baseline_tuned_test"]),
        ("XGBoost (orbital physics, chron. test)", pm["xgb_test"]),
        ("XGBoost (LOSO, 11 unseen sats, 0.50)", mad["loso_11_satellites"]["pooled_xgb_thr_0p50"]),
        ("Ablation: strictly causal (<= t1)", mad["ablations"]["strictly_causal_le_t1_test"]),
        ("Ablation: orbital + cadence", mad["ablations"]["orbital_plus_cadence_test"]),
    ]:
        rows.append([lbl, f"{m['precision']:.3f}", f"{m['recall']:.3f}", f"{m['f1']:.3f}", f"{m['roc_auc']:.3f}", f"{m['pr_auc']:.3f}", f"{m['fpr']:.3f}"])
    s.append(_styled_table(rows, [6.8 * cm, 1.7 * cm, 1.6 * cm, 1.5 * cm, 1.8 * cm, 1.8 * cm, 1.5 * cm]))
    s.append(Spacer(1, 8))
    s.append(_img(MAD_DIR / "confusion_matrix.png", 16.5))
    s.append(Spacer(1, 6))
    s.append(_img(MAD_DIR / "roc_curve.png", 10.5))
    s.append(PageBreak())
    s.append(Paragraph("3. SHAP Explanations & Honest Limitations", st["h2"]))
    s.append(_img(MAD_DIR / "shap_summary.png", 16.5))
    s.append(Spacer(1, 6))
    s.append(_img(MAD_DIR / "shap_waterfall.png", 15.8))
    s.append(Spacer(1, 6))
    s.append(Paragraph(
        "<b>Key Limitations:</b> (1) Mission-reported TLE parquets do not contain <i>raan_rad</i>; RAAN was not fabricated (wrapped-angle helpers are unit-tested for external/Starlink TLEs). "
        "(2) Only 11 altimetry/Earth-observation satellites exist; transfer to telecom mega-constellations is unverified. "
        "(3) Event windows are 66.5% Tier A vs stable 74.8% Tier C; metadata columns were strictly excluded. "
        "(4) Synthetic 162-burn EKF/NIS results (125/162 caught, 1 false flag / 1,200 obj-days) remain strictly separate.",
        st["body"],
    ))
    doc.build(s)


def build_esa_pdf(esa: dict, st: dict, out_path: Path):
    doc = SimpleDocTemplate(str(out_path), pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=1.6 * cm, bottomMargin=1.6 * cm)
    d = esa["dataset"]
    s = []
    s.append(Paragraph("Indigenous SDA — ESA Real-World Conjunction Risk Report", st["title"]))
    s.append(Paragraph("Dataset: ESA Collision Avoidance Challenge (doi:10.5281/zenodo.4463683, CC BY 4.0) · Situation A: Person4_ESA preserved untouched.", st["small"]))
    s.append(Spacer(1, 10))
    s.append(Paragraph("1. Audit Summary & Target Semantics", st["h2"]))
    s.append(Paragraph(
        f"Train raw: <b>{d['train_raw_rows']:,}</b> CDMs ({d['train_eligible_events']:,} eligible &gt;=2d &amp; &lt;1d, {d['train_eligible_high_ge_m6']} high = {100*d['train_eligible_high_rate']:.2f}%). "
        f"Test: <b>{d['test_raw_rows']:,}</b> CDMs ({d['test_events']:,} events, {d['test_high_ge_m6']} high = {100*d['test_high_rate']:.2f}%). "
        f"Row fingerprint overlap: <b>{d['exact_row_fingerprint_overlap']}</b> (event_id re-indexed per split). "
        f"Prior shift: <b>{d['prior_shift_ratio_test_over_train']:.2f}×</b>. "
        "<b>Semantic rule:</b> final CDM log10(Pc) is NOT a confirmed physical collision.",
        st["body"],
    ))
    s.append(Paragraph("2. Binary High-Risk Classification (final log10(Pc) ≥ −6.0)", st["h2"]))
    rows = [["Model", "Alerts", "Precision", "Recall", "F2", "ROC-AUC", "PR-AUC", "Brier", "ECE"]]
    rl = esa["classification_high_ge_m6"]["rule_latest_risk_1e6"]
    rows.append(["Rule: Latest risk ≥ 1e-6", str(rl["alerts"]), f"{rl['precision']:.3f}", f"{rl['recall']:.3f}", f"{rl['f2']:.3f}", f"{rl['roc_auc']:.3f}", f"{rl['pr_auc']:.3f}", "—", "—"])
    for name, payload in esa["classification_high_ge_m6"]["models"].items():
        m = payload["test"]
        rows.append([name, str(m["alerts"]), f"{m['precision']:.3f}", f"{m['recall']:.3f}", f"{m['f2']:.3f}", f"{m['roc_auc']:.3f}", f"{m['pr_auc']:.3f}", f"{m['brier']:.4f}", f"{m['ece_10bin']:.4f}"])
    s.append(_styled_table(rows, [4.6 * cm, 1.4 * cm, 1.6 * cm, 1.5 * cm, 1.4 * cm, 1.7 * cm, 1.7 * cm, 1.6 * cm, 1.5 * cm]))
    s.append(Spacer(1, 8))
    s.append(Paragraph("3. Continuous Final log10(Pc) Regression (Official Kelvins Target)", st["h2"]))
    rrows = [["Model", "MAE (all)", "RMSE (all)", "R²", "Spearman", "MAE (>-30)", "MSE (≥-6)"]]
    for name, payload in esa["regression_final_log10_pc"].items():
        m = payload["test"]
        rrows.append([name, f"{m['mae_all']:.3f}", f"{m['rmse_all']:.3f}", f"{m['r2_all']:.3f}", f"{m['spearman']:.3f}", f"{m['mae_non_floor']:.3f}", f"{m['mse_high_risk_ge_m6']:.3f}"])
    s.append(_styled_table(rrows, [4.9 * cm, 1.9 * cm, 2.0 * cm, 1.7 * cm, 2.0 * cm, 2.1 * cm, 2.2 * cm]))
    s.append(Spacer(1, 8))
    s.append(_img(ESA_DIR / "calibration_curve.png", 10.2))
    s.append(PageBreak())
    s.append(Paragraph("4. Error Analysis & SHAP Feature Importance", st["h2"]))
    s.append(_img(ESA_DIR / "prediction_error.png", 16.6))
    s.append(Spacer(1, 6))
    s.append(_img(ESA_DIR / "shap_summary.png", 16.6))
    doc.build(s)


def build_dual_pdf(mad: dict, esa: dict, st: dict, out_path: Path):
    doc = SimpleDocTemplate(str(out_path), pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=1.6 * cm, bottomMargin=1.6 * cm)
    s = []
    s.append(Paragraph("Indigenous SDA — Dual Real-World AI Validation Summary", st["title"]))
    s.append(Paragraph("Strictly separate tasks · Independent datasets · Shared Orbital Intelligence coordination layer.", st["small"]))
    s.append(Spacer(1, 10))
    s.append(Paragraph("Three Separate Evidence Domains (Never Pooled)", st["h2"]))
    dom_rows = [
        ["Domain", "Source", "Task & Target", "Split / Size", "Headline Result"],
        ["Synthetic Sim", "CodeRed_Doomsday sda/", "EKF/NIS burns & miss < 200 m", "162 burns; 4 sim days", "125/162 burns; 2.0 FA/day"],
        ["Real MAD-LEO", "doi:10.6084/m9.figshare.33446503.v1", "Real maneuver (1/0)", f"n={mad['split']['test_n']} chron. test", f"F1 {mad['primary_orbital_physics_only']['xgb_test']['f1']:.3f} · AUC {mad['primary_orbital_physics_only']['xgb_test']['roc_auc']:.3f}"],
        ["Real ESA CDM", "doi:10.5281/zenodo.4463683", "Final log10(Pc) & >=-6", f"n={esa['dataset']['test_events']} test events", f"PR-AUC {esa['classification_high_ge_m6']['models']['XGBoost']['test']['pr_auc']:.3f} · R² {esa['regression_final_log10_pc']['XGBRegressor']['test']['r2_all']:.3f}"],
    ]
    s.append(_styled_table(dom_rows, [2.7 * cm, 4.4 * cm, 3.6 * cm, 3.0 * cm, 3.5 * cm]))
    s.append(Spacer(1, 10))
    s.append(Paragraph("Shared Orbital Intelligence Rules", st["h2"]))
    for bullet in [
        "1. MAD-LEO maneuver probability is NEVER fed into ESA CDM model features.",
        "2. Detecting a maneuver flags trajectory_reassessment.required = true and awaits fresh post-burn observations.",
        "3. Pre-maneuver CDMs are marked stale (AWAITING_UPDATED_STATE) instead of faking a new collision probability.",
        "4. Missing or broken model artifacts return MODEL_UNAVAILABLE with null probabilities.",
    ]:
        s.append(Paragraph(bullet, st["body"]))
    s.append(Spacer(1, 10))
    s.append(_img(MAD_DIR / "baseline_comparison.png", 16.0))
    s.append(Spacer(1, 6))
    s.append(_img(ESA_DIR / "precision_recall_curve.png", 10.6))
    doc.build(s)


def export_web_bundle(mad: dict, esa: dict, anomaly: dict | None):
    data_out = WEB_ROOT / "public" / "data" / "ai_validation"
    img_out = WEB_ROOT / "public" / "assets" / "ai_validation"
    data_out.mkdir(parents=True, exist_ok=True)
    img_out.mkdir(parents=True, exist_ok=True)

    # Copy real publication plots for direct inspection on the website AI section
    plot_map = {
        MAD_DIR / "confusion_matrix.png": "madleo_confusion_matrix.png",
        MAD_DIR / "roc_curve.png": "madleo_roc_curve.png",
        MAD_DIR / "precision_recall_curve.png": "madleo_pr_curve.png",
        MAD_DIR / "baseline_comparison.png": "madleo_baseline_comparison.png",
        MAD_DIR / "shap_summary.png": "madleo_shap_summary.png",
        MAD_DIR / "shap_bar.png": "madleo_shap_bar.png",
        MAD_DIR / "shap_waterfall.png": "madleo_shap_waterfall.png",
        ESA_DIR / "confusion_matrix.png": "esa_confusion_matrix.png",
        ESA_DIR / "roc_curve.png": "esa_roc_curve.png",
        ESA_DIR / "precision_recall_curve.png": "esa_pr_curve.png",
        ESA_DIR / "calibration_curve.png": "esa_calibration_curve.png",
        ESA_DIR / "prediction_error.png": "esa_prediction_error.png",
        ESA_DIR / "shap_summary.png": "esa_shap_summary.png",
    }
    copied = []
    for src, dst in plot_map.items():
        if src.exists():
            shutil.copy2(src, img_out / dst)
            copied.append(f"/assets/ai_validation/{dst}")

    summary = {
        "madleo": mad,
        "esa": esa,
        "synthetic_anomaly": anomaly,
        "assets": copied,
        "data_origin_note": "Offline historical real-world benchmarks + separate synthetic simulation benchmarks. Not live satellite telemetry.",
    }
    (data_out / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    INT_DIR.mkdir(parents=True, exist_ok=True)
    (INT_DIR / "dual_benchmark_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"EXPORTED WEB BUNDLE: {len(copied)} plots + summary.json -> {data_out}")


def main():
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    mad = json.loads((MAD_DIR / "metrics.json").read_text(encoding="utf-8"))
    esa = json.loads((ESA_DIR / "metrics.json").read_text(encoding="utf-8"))
    anom_p = REPO_ROOT / "outputs" / "report" / "anomaly.json"
    anomaly = json.loads(anom_p.read_text(encoding="utf-8")) if anom_p.exists() else None
    st = _styles()
    build_madleo_pdf(mad, st, REPORTS_DIR / "madleo_validation_report.pdf")
    build_esa_pdf(esa, st, REPORTS_DIR / "esa_validation_report.pdf")
    build_dual_pdf(mad, esa, st, REPORTS_DIR / "dual_model_validation_report.pdf")
    export_web_bundle(mad, esa, anomaly)
    print("GENERATED 3 PDFs IN", REPORTS_DIR)


if __name__ == "__main__":
    main()
