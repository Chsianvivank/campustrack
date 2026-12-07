"""AI Engine: Gemini API integration with deterministic multilingual & visual fallbacks."""

import base64
import json
import re
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.models import CampusBuilding, FoundReport, ItemCategory, LostReport
from app.services.storage import extract_image_metadata, hamming_similarity

settings = get_settings()

# Multilingual keyword & synonym map (English, Hindi, Kannada)
CATEGORY_SYNONYMS: Dict[str, List[str]] = {
    "electronics": [
        "phone", "mobile", "iphone", "android", "laptop", "macbook", "charger", "earbuds",
        "airpods", "headphones", "powerbank", "power bank", "calculator", "smartwatch", "watch",
        "tablet", "ipad", "usb", "pendrive", "mouse", "मोबाइल", "फोन", "लैपटॉप", "चार्जर",
        "ಇಯರ್‌ಬಡ್ಸ್", "ಫೋನ್", "ಮೊಬೈಲ್", "ಲ್ಯಾಪ್‌ಟಾಪ್", "ಚಾರ್ಜರ್",
    ],
    "wallets": [
        "wallet", "purse", "cardholder", "pouch", "leather", "cash", "money",
        "वॉलेट", "बटुआ", "पर्स", "ವಾಲೆಟ್", "ಪರ್ಸ್",
    ],
    "id-cards": [
        "id", "id card", "identity", "student card", "library card", "badge", "lanyard",
        "smartcard", "aadhaar", "pan", "license", "आईडी", "कार्ड", "पहचान पत्र",
        "ಐಡಿ", "ಐಡಿ ಕಾರ್ಡ್", "ಗುರುತಿನ ಚೀಟಿ",
    ],
    "books": [
        "book", "notebook", "textbook", "journal", "diary", "notes", "folder", "file",
        "lab record", "किताब", "कॉपी", "नोटबुक", "ಪುಸ್ತಕ", "ನೋಟ್‌ಬುಕ್",
    ],
    "stationery": [
        "pen", "pencil", "pouch", "compass", "scale", "geometry", "highlighter", "marker",
        "पेन", "पेंसिल", "ಪೆನ್", "ಪೆನ್ಸಿಲ್",
    ],
    "clothing": [
        "jacket", "hoodie", "sweater", "blazer", "cap", "hat", "scarf", "umbrella", "raincoat",
        "जैकेट", "हुडी", "छाता", "टोपी", "ಜಾಕೆಟ್", "ಕೊಡೆ", "ಹೂಡಿ",
    ],
    "accessories": [
        "bottle", "water bottle", "flask", "thermos", "glasses", "spectacles", "sunglasses",
        "bag", "backpack", "spectacle", "ring", "bracelet", "watch", "बोतल", "चश्मा", "बैग",
        "ಬಾಟಲ್", "ನೀರಿನ ಬಾಟಲ್", "ಕನ್ನಡಕ", "ಬ್ಯಾಗ್", "ವಾಚ್",
    ],
    "keys": [
        "key", "keys", "keychain", "bike key", "hostel key", "room key", "fob",
        "चाबी", "चाभी", "ಕೀ", "ಕೀಲಿ",
    ],
}

COLOR_SYNONYMS: Dict[str, List[str]] = {
    "black": ["black", "dark", "काला", "काली", "काले", "ಕಪ್ಪು"],
    "blue": ["blue", "navy", "cobalt", "azure", "नीला", "नीली", "ನೀಲಿ"],
    "red": ["red", "maroon", "crimson", "लाल", "ಕೆಂಪು"],
    "white": ["white", "cream", "ivory", "सफेद", "ಬಿಳಿ"],
    "green": ["green", "olive", "mint", "हरा", "हरी", "ಹಸಿರು"],
    "yellow": ["yellow", "gold", "पीला", "पीली", "ಹಳದಿ"],
    "brown": ["brown", "tan", "khaki", "coffee", "भूरा", "कत्थई", "ಕಂದು"],
    "gray": ["gray", "grey", "charcoal", "स्लेटी", "ಬೂದು"],
    "silver": ["silver", "metallic", "steel", "चांदी", "ಬೆಳ್ಳಿ"],
    "pink": ["pink", "rose", "गुलाबी", "ಗುಲಾಬಿ"],
    "orange": ["orange", "संतरी", "नारंगी", "ಕಿತ್ತಳೆ"],
    "purple": ["purple", "violet", "बैंगनी", "ನೇರಳೆ"],
}

BUILDING_HINTS: Dict[str, List[str]] = {
    "GATE": ["gate", "entrance", "main gate", "security", "vishnuvardhan", "parking", "प्रवेश", "गेट", "ಮುಖ್ಯ ದ್ವಾರ", "ಗೇಟ್"],
    "TEMPLE": ["temple", "shiva", "plaza", "mandir", "मंदिर", "ದೇವಸ್ಥಾನ"],
    "ADMIN": ["admin", "administrative", "office", "registrar", "principal", "canara bank", "bank", "प्रशासन", "ಆಡಳಿತ"],
    "NCSE": ["new cse", "skill lab", "new block", "cse 302"],
    "CSE": ["cse", "ise", "csds", "computer science", "information science", "data science", "सीएसई", "ಸಿಎಸ್‌ಇ"],
    "ECE": ["ece", "electronics", "vlsi", "embedded", "iot"],
    "AIML": ["aiml", "ai & ml", "civil", "artificial intelligence", "machine learning"],
    "CYB": ["cyber", "cyber security", "architecture", "arch"],
    "MECH": ["mech", "mechanical", "eee", "toyota", "basketball", "court", "मैकेनिकल", "ಮೆಕ್ಯಾನಿಕಲ್"],
    "MBA": ["mba", "mca", "management", "placement"],
    "LIB": ["library", "reading room", "central library", "पुस्तकालय", "लाइब्रेरी", "ಗ್ರಂಥಾಲಯ", "ಲೈಬ್ರರಿ"],
    "CANT": ["canteen", "cafeteria", "food court", "mess", "tea", "कैंटीन", "ಕ್ಯಾಂಟೀನ್"],
    "AUDI": ["auditorium", "seminar", "hall", "ऑडिटोरियम", "ಸಭಾಂಗಣ"],
    "BHOST": ["boys hostel", "hostel", "mess", "हॉस्टल", "ಹಾಸ್ಟೆಲ್"],
    "GHOST": ["girls hostel", "ladies hostel"],
}

TRANSLATED_KEYWORDS: Dict[str, str] = {
    "वॉलेट": "wallet",
    "बटुआ": "wallet",
    "पर्स": "wallet",
    "ವಾಲೆಟ್": "wallet",
    "ಪರ್ಸ್": "wallet",
    "आईडी": "id card",
    "पहचान": "id card",
    "ಐಡಿ": "id card",
    "ಕಾರ್ಡ್": "card",
    "ಗುರುತಿನ": "id card",
    "बोतल": "bottle",
    "ಬಾಟಲ್": "bottle",
    "मोबाइल": "phone",
    "फोन": "phone",
    "ಫೋನ್": "phone",
    "ಮೊಬೈಲ್": "phone",
    "लैपटॉप": "laptop",
    "ಲ್ಯಾಪ್‌ಟಾಪ್": "laptop",
    "चार्जर": "charger",
    "ಚಾರ್ಜರ್": "charger",
    "चाबी": "keys",
    "चाभी": "keys",
    "ಕೀ": "keys",
    "ಕೀಲಿ": "keys",
    "चश्मा": "glasses",
    "ಕನ್ನಡಕ": "glasses",
    "बैग": "bag",
    "ಬ್ಯಾಗ್": "bag",
    "किताब": "book",
    "ಪುಸ್ತಕ": "book",
    "छाता": "umbrella",
    "ಕೊಡೆ": "umbrella",
    "खो": "lost",
    "गया": "lost",
    "कಳೆದುಹೋಗಿದೆ": "lost",
    "ಕಳೆದಿದೆ": "lost",
    "मिला": "found",
    "ಸಿಕ್ಕಿದೆ": "found",
}


def detect_language(text: str) -> str:
    if re.search(r"[\u0C80-\u0CFF]", text):
        return "kn"
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    lowered = text.lower()
    if any(w in lowered for w in ["mera ", "khoya", "kahan", "mila hai", "dhundo"]):
        return "hi"
    if any(w in lowered for w in ["nanna ", "kaledu", "ellide", "sikkide"]):
        return "kn"
    return "en"


def _get_genai_client():
    if not settings.has_gemini:
        return None
    try:
        from google import genai
        return genai.Client(api_key=settings.GEMINI_API_KEY)
    except Exception:
        return None


def _normalize_tokens(text: str) -> List[str]:
    expanded = text.lower()
    for src, tgt in TRANSLATED_KEYWORDS.items():
        if src in expanded:
            expanded += f" {tgt}"
    tokens = re.findall(r"[a-z0-9\u0900-\u097F\u0C80-\u0CFF]+", expanded)
    stop = {"i", "my", "a", "an", "the", "is", "was", "near", "at", "in", "on", "to", "have", "has", "anyone", "show", "me", "something", "lost", "found", "reported", "please", "can", "you"}
    return [t for t in tokens if len(t) > 1 and t not in stop]


def rule_based_parse_query(query: str, buildings: List[CampusBuilding]) -> Dict[str, Any]:
    lowered = query.lower()
    expanded = lowered
    for src, tgt in TRANSLATED_KEYWORDS.items():
        if src in expanded:
            expanded += f" {tgt}"

    report_type = "all"
    if any(k in expanded for k in ["found", "anyone found", "turned in", "picked up", "ಸಿಕ್ಕಿದೆ", "मिला"]):
        if "lost" not in expanded:
            report_type = "found"
    elif any(k in expanded for k in ["lost", "missing", "misplaced", "कಳೆದ", "खो"]):
        report_type = "lost"

    detected_category = None
    for slug, syns in CATEGORY_SYNONYMS.items():
        if any(s in expanded for s in syns):
            detected_category = slug
            break

    detected_color = None
    for cname, syns in COLOR_SYNONYMS.items():
        if any(s in expanded for s in syns):
            detected_color = cname
            break

    detected_building_code = None
    for b in buildings:
        if b.code.lower() in expanded or b.name.lower() in expanded:
            detected_building_code = b.code
            break
    if not detected_building_code:
        for bcode, hints in BUILDING_HINTS.items():
            if any(h in expanded for h in hints):
                detected_building_code = bcode
                break

    time_hint = None
    if "yesterday" in expanded or "कल" in expanded or "ನಿನ್ನೆ" in expanded:
        time_hint = "yesterday"
    elif "today" in expanded or "आज" in expanded or "ಇಂದು" in expanded:
        time_hint = "today"

    return {
        "report_type_filter": report_type,
        "category_slug": detected_category,
        "color": detected_color,
        "building_code": detected_building_code,
        "time_hint": time_hint,
        "keywords": _normalize_tokens(query),
    }


def gemini_parse_query(query: str, buildings: List[CampusBuilding], categories: List[ItemCategory]) -> Optional[Dict[str, Any]]:
    client = _get_genai_client()
    if not client:
        return None

    b_list = ", ".join(f"{b.code}: {b.name}" for b in buildings)
    c_list = ", ".join(c.slug for c in categories)
    schema = {
        "type": "object",
        "properties": {
            "report_type_filter": {"type": "string", "enum": ["all", "lost", "found"]},
            "category_slug": {"type": ["string", "null"]},
            "color": {"type": ["string", "null"]},
            "building_code": {"type": ["string", "null"]},
            "time_hint": {"type": ["string", "null"]},
            "keywords": {"type": "array", "items": {"type": "string"}},
            "summary": {"type": "string"},
        },
        "required": ["report_type_filter", "keywords", "summary"],
    }
    prompt = (
        f"You are CampusTrack's multilingual campus lost-and-found query parser (supports English, Hindi, Kannada).\n"
        f"Valid category slugs: [{c_list}].\n"
        f"Valid building codes: [{b_list}].\n"
        f"Parse this user query into search parameters without inventing any reports: {query!r}"
    )
    try:
        interaction = client.interactions.create(
            model=settings.GEMINI_MODEL,
            input=prompt,
            response_mime_type="application/json",
            response_format=schema,
            store=False,
        )
        if interaction.output_text:
            return json.loads(interaction.output_text)
    except Exception:
        return None
    return None


def score_report_against_intent(
    report: Any,
    report_type: str,
    intent: Dict[str, Any],
    raw_query: str,
) -> Tuple[float, str]:
    score = 0.0
    reasons: List[str] = []

    haystack = " ".join(
        [
            report.item_name or "",
            report.description or "",
            report.color or "",
            report.brand or "",
            report.location_note or "",
            report.category.name if report.category else "",
            report.building.name if report.building else "",
        ]
    ).lower()

    keywords = list(dict.fromkeys(k.lower() for k in intent.get("keywords", []) if k))
    matched_kw = [kw for kw in keywords if kw in haystack]
    if matched_kw:
        score += min(0.55, 0.22 * len(matched_kw))
        reasons.append(f"Matches keywords: {', '.join(matched_kw[:4])}")

    cat_slug = intent.get("category_slug")
    if cat_slug and report.category and report.category.slug == cat_slug:
        score += 0.22
        reasons.append(f"Category: {report.category.name}")

    color = (intent.get("color") or "").lower()
    if color and (color in (report.color or "").lower() or color in haystack):
        score += 0.16
        reasons.append(f"Color: {color}")

    bcode = intent.get("building_code")
    if bcode and report.building and report.building.code == bcode:
        score += 0.20
        reasons.append(f"Location: {report.building.name}")

    # Fuzzy similarity boost on item name
    seq = SequenceMatcher(None, raw_query.lower(), (report.item_name or "").lower()).ratio()
    if seq > 0.35:
        score += round(seq * 0.2, 2)

    # Opposite type slight boost if user said "I lost my X" -> they usually want to see Found X too
    if intent.get("report_type_filter") == "all":
        pass
    elif intent.get("report_type_filter") == report_type:
        score += 0.05

    return round(min(0.99, score), 2), "; ".join(reasons) if reasons else "Partial text match"


def smart_search_reports(
    db: Session,
    query: str,
    report_type_filter: str = "all",
    category_id: Optional[int] = None,
    building_id: Optional[int] = None,
    status_filter: Optional[str] = None,
    date_from: Optional[str] = None,
) -> Dict[str, Any]:
    buildings = db.query(CampusBuilding).all()
    categories = db.query(ItemCategory).all()

    parsed = gemini_parse_query(query, buildings, categories)
    ai_mode = "gemini"
    if not parsed:
        ai_mode = "rule_based_fallback"
        parsed = rule_based_parse_query(query, buildings)

    # Resolve category/building if explicit filter not passed
    effective_type = report_type_filter or "all"
    hits: List[Tuple[str, Any, float, str]] = []

    if effective_type in ("all", "lost"):
        q = db.query(LostReport).options(
            joinedload(LostReport.category),
            joinedload(LostReport.building),
            joinedload(LostReport.location),
        ).filter(LostReport.moderation_status == "approved")
        if category_id:
            q = q.filter(LostReport.category_id == category_id)
        if building_id:
            q = q.filter(LostReport.building_id == building_id)
        if status_filter:
            q = q.filter(LostReport.status == status_filter)
        if date_from:
            q = q.filter(LostReport.incident_date >= date_from)
        for item in q.all():
            sc, rsn = score_report_against_intent(item, "lost", parsed, query)
            if sc >= 0.15 or category_id or building_id or status_filter:
                hits.append(("lost", item, sc, rsn))

    if effective_type in ("all", "found"):
        q = db.query(FoundReport).options(
            joinedload(FoundReport.category),
            joinedload(FoundReport.building),
            joinedload(FoundReport.location),
        ).filter(FoundReport.moderation_status == "approved")
        if category_id:
            q = q.filter(FoundReport.category_id == category_id)
        if building_id:
            q = q.filter(FoundReport.building_id == building_id)
        if status_filter:
            q = q.filter(FoundReport.status == status_filter)
        if date_from:
            q = q.filter(FoundReport.found_date >= date_from)
        for item in q.all():
            sc, rsn = score_report_against_intent(item, "found", parsed, query)
            if sc >= 0.15 or category_id or building_id or status_filter:
                hits.append(("found", item, sc, rsn))

    hits.sort(key=lambda x: x[2], reverse=True)
    summary = parsed.get("summary") or (
        f"Searched database records for '{query}'. Found {len(hits)} relevant report(s)."
    )
    return {
        "ai_mode": ai_mode,
        "parsed_intent": parsed,
        "summary": summary,
        "hits": hits[:25],
    }


def analyze_image_for_matching(
    raw_bytes: bytes,
    mime_type: str,
    hint_text: str,
    categories: List[ItemCategory],
) -> Tuple[str, Dict[str, Any]]:
    """Analyze an uploaded item photo via Gemini Vision or Pillow metadata fallback."""
    meta = extract_image_metadata(raw_bytes, mime_type)
    client = _get_genai_client()
    if client:
        c_list = ", ".join(c.slug for c in categories)
        schema = {
            "type": "object",
            "properties": {
                "object_name": {"type": "string"},
                "category_slug": {"type": "string"},
                "primary_color": {"type": "string"},
                "secondary_color": {"type": ["string", "null"]},
                "shape_or_form": {"type": "string"},
                "brand_or_markings": {"type": ["string", "null"]},
                "keywords": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["object_name", "category_slug", "primary_color", "shape_or_form", "keywords"],
        }
        b64 = base64.b64encode(raw_bytes).decode("ascii")
        prompt = (
            f"Analyze this campus lost-and-found item image objectively. "
            f"Valid category slugs: [{c_list}]. "
            f"User hint (if any): {hint_text!r}. "
            f"Identify the main object, dominant color, shape, visible brand/text markings, and search keywords."
        )
        try:
            interaction = client.interactions.create(
                model=settings.GEMINI_MODEL,
                input=[
                    {"type": "text", "text": prompt},
                    {"type": "image", "data": b64, "mime_type": mime_type},
                ],
                response_mime_type="application/json",
                response_format=schema,
                store=False,
            )
            if interaction.output_text:
                extracted = json.loads(interaction.output_text)
                extracted["image_metadata"] = meta
                return "gemini_vision", extracted
        except Exception:
            pass

    # Deterministic fallback using Pillow color/hash + optional text hint
    hint_tokens = _normalize_tokens(hint_text)
    inferred_cat = "other"
    for slug, syns in CATEGORY_SYNONYMS.items():
        if any(s in hint_text.lower() for s in syns):
            inferred_cat = slug
            break

    return "metadata_fallback", {
        "object_name": hint_text.strip() or "Uploaded Item Photo",
        "category_slug": inferred_cat,
        "primary_color": meta.get("dominant_color", "neutral"),
        "secondary_color": meta.get("overall_color", "neutral"),
        "shape_or_form": f"aspect_ratio_{meta.get('aspect_ratio', 1.0)}",
        "brand_or_markings": None,
        "keywords": hint_tokens + [meta.get("dominant_color", "")],
        "image_metadata": meta,
        "fallback_note": "Gemini Vision API key is not configured; using Pillow dominant-color, perceptual hash, and description matching.",
    }


def visual_match_against_db(
    db: Session,
    extracted: Dict[str, Any],
    search_target: str = "all",  # all, lost, found
) -> List[Tuple[str, Any, float, List[str]]]:
    """Compare extracted visual attributes against existing database reports."""
    query_meta = extracted.get("image_metadata") or {}
    query_ahash = query_meta.get("ahash", "")
    primary_color = (extracted.get("primary_color") or "").lower()
    cat_slug = (extracted.get("category_slug") or "").lower()
    brand = (extracted.get("brand_or_markings") or "").lower()
    keywords = [k.lower() for k in extracted.get("keywords", []) if k]

    candidates: List[Tuple[str, Any, float, List[str]]] = []

    def _score_list(items: List[Any], rtype: str) -> None:
        for item in items:
            score = 0.0
            reasons: List[str] = []

            if item.category and item.category.slug == cat_slug:
                score += 0.25
                reasons.append(f"Same category ({item.category.name})")

            item_color = (item.color or "").lower()
            item_text = f"{item.item_name} {item.description} {item.brand} {item.color}".lower()

            if primary_color and (primary_color in item_color or primary_color in item_text):
                score += 0.24
                reasons.append(f"Matching color ({primary_color})")

            if brand and brand in item_text:
                score += 0.20
                reasons.append(f"Matching brand/marking ({brand})")

            kw_hits = [kw for kw in keywords if len(kw) > 2 and kw in item_text]
            if kw_hits:
                score += min(0.30, 0.12 * len(kw_hits))
                reasons.append(f"Visual/keyword overlap: {', '.join(kw_hits[:3])}")

            # Compare stored image perceptual hash if candidate also has an image
            try:
                cand_meta = json.loads(item.image_metadata_json or "{}")
            except Exception:
                cand_meta = {}
            if query_ahash and cand_meta.get("ahash"):
                h_sim = hamming_similarity(query_ahash, cand_meta["ahash"])
                if h_sim >= 0.72:
                    score += round((h_sim - 0.65) * 0.6, 2)
                    reasons.append(f"Image structure similarity ({int(h_sim * 100)}%)")

            if score >= 0.20:
                candidates.append((rtype, item, round(min(0.96, score), 2), reasons))

    if search_target in ("all", "found"):
        found_items = (
            db.query(FoundReport)
            .options(joinedload(FoundReport.category), joinedload(FoundReport.building), joinedload(FoundReport.location))
            .filter(FoundReport.moderation_status == "approved", FoundReport.status != "Closed")
            .all()
        )
        _score_list(found_items, "found")

    if search_target in ("all", "lost"):
        lost_items = (
            db.query(LostReport)
            .options(joinedload(LostReport.category), joinedload(LostReport.building), joinedload(LostReport.location))
            .filter(LostReport.moderation_status == "approved", LostReport.status != "Closed")
            .all()
        )
        _score_list(lost_items, "lost")

    candidates.sort(key=lambda x: x[2], reverse=True)
    return candidates[:12]


def find_duplicate_candidates(
    db: Session,
    report_type: str,
    item_name: str,
    category_id: int,
    description: str,
    color: str = "",
    building_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Detect potentially duplicate reports of the same report_type before submission."""
    model = LostReport if report_type == "lost" else FoundReport
    existing = (
        db.query(model)
        .options(joinedload(model.category), joinedload(model.building))
        .filter(model.moderation_status != "rejected", model.status != "Closed")
        .all()
    )

    new_tokens = set(_normalize_tokens(f"{item_name} {description} {color}"))
    candidates: List[Dict[str, Any]] = []

    for row in existing:
        score = 0.0
        reasons: List[str] = []

        name_sim = SequenceMatcher(None, item_name.lower(), (row.item_name or "").lower()).ratio()
        if name_sim >= 0.45:
            score += name_sim * 0.40
            reasons.append("Similar item name")

        if row.category_id == category_id:
            score += 0.20
            reasons.append("Same category")

        if building_id and row.building_id == building_id:
            score += 0.15
            reasons.append("Same campus building")

        if color and row.color and color.strip().lower() in row.color.lower():
            score += 0.10
            reasons.append("Matching color")

        row_tokens = set(_normalize_tokens(f"{row.item_name} {row.description} {row.color}"))
        if new_tokens and row_tokens:
            jaccard = len(new_tokens & row_tokens) / max(1, len(new_tokens | row_tokens))
            if jaccard > 0.18:
                score += min(0.25, jaccard * 0.45)
                reasons.append("Overlapping description details")

        if score >= 0.42:
            inc_date = row.incident_date if report_type == "lost" else row.found_date
            candidates.append(
                {
                    "id": row.id,
                    "report_type": report_type,
                    "item_name": row.item_name,
                    "category_name": row.category.name if row.category else "Other",
                    "building_name": row.building.name if row.building else "Campus",
                    "incident_date": inc_date,
                    "similarity_score": round(min(0.99, score), 2),
                    "reason": ", ".join(reasons) or "Similar item characteristics",
                    "image_url": row.image_path,
                }
            )

    candidates.sort(key=lambda c: c["similarity_score"], reverse=True)
    return candidates[:5]


def generate_claim_similarity_hint(found: FoundReport, distinctive_marks: str, hidden_details: str) -> str:
    """Assist human reviewers without ever auto-approving claims."""
    claim_tokens = set(_normalize_tokens(f"{distinctive_marks} {hidden_details}"))
    found_tokens = set(_normalize_tokens(f"{found.item_name} {found.description} {found.color} {found.brand}"))
    overlap = sorted(claim_tokens & found_tokens)
    if overlap:
        return (
            f"Reviewer hint (AI-assisted, non-binding): Claimant mentioned {len(overlap)} attribute(s) "
            f"consistent with the found record ({', '.join(overlap[:5])}). Human verification required."
        )
    return (
        "Reviewer hint: Claimant provided private ownership details not exposed publicly. "
        "Please verify physically or cross-check against the item before approving."
    )


def run_multilingual_assistant(db: Session, message: str, language: str = "auto") -> Dict[str, Any]:
    lang = detect_language(message) if language == "auto" else language
    search_out = smart_search_reports(db, message)
    hits = search_out["hits"][:4]
    parsed = search_out["parsed_intent"]

    expanded = message.lower()
    for src, tgt in TRANSLATED_KEYWORDS.items():
        if src in expanded:
            expanded += f" {tgt}"

    suggested_action = "search_results"
    if any(k in expanded for k in ["report lost", "i lost", "lost my", "lost something", "खो", "ಕಳೆದ"]):
        suggested_action = "report_lost"
    elif any(k in expanded for k in ["i found", "found a", "found something", "मिला", "ಸಿಕ್ಕಿದೆ"]):
        suggested_action = "report_found"
    elif any(k in expanded for k in ["route", "how to reach", "direction", "navigate", "map", "3d", "कहाँ", "ದಾರಿ", "ಎಲ್ಲಿದೆ"]):
        suggested_action = "explore_map"

    # Optional Gemini natural reply if API key is configured
    client = _get_genai_client()
    if client:
        hit_summary = "\n".join(
            f"- [{rtype.upper()}] {item.item_name} at {item.building.name} (Status: {item.status})"
            for rtype, item, _, _ in hits
        ) or "No matching reports found in the database."
        lang_name = {"en": "English", "hi": "Hindi", "kn": "Kannada"}[lang]
        prompt = (
            f"You are CampusTrack Assistant. Reply concisely in {lang_name}.\n"
            f"User said: {message!r}\n"
            f"Actual database matches:\n{hit_summary}\n"
            f"Guide the user accurately (never invent items; explain how to report, search, or check the 3D campus map)."
        )
        try:
            interaction = client.interactions.create(
                model=settings.GEMINI_MODEL,
                input=prompt,
                store=False,
            )
            if interaction.output_text:
                return {
                    "detected_language": lang,
                    "reply": interaction.output_text.strip(),
                    "suggested_action": suggested_action,
                    "hits": hits,
                    "ai_mode": "gemini",
                }
        except Exception:
            pass

    # Deterministic multilingual reply templates
    count = len(hits)
    bcode = parsed.get("building_code")
    btext = f" near {bcode}" if bcode else ""
    if lang == "hi":
        if count > 0:
            top = hits[0][1]
            reply = (
                f"मैंने CampusTrack डेटाबेस में {count} संभावित रिकॉर्ड खोजे हैं। "
                f"सबसे नज़दीकी रिपोर्ट: '{top.item_name}' ({top.building.name}, स्थिति: {top.status})। "
                "आप नीचे मिलान देख सकते हैं, या 'I Lost Something' से नई रिपोर्ट दर्ज कर सकते हैं।"
            )
        else:
            reply = (
                f"मुझे आपके विवरण{btext} से मेल खाता हुआ कोई रिकॉर्ड अभी नहीं मिला। "
                "कृपया 'I Lost Something' पर जाकर रिपोर्ट दर्ज करें ताकि कोई आइटम मिलने पर आपको तुरंत सूचना मिल सके।"
            )
    elif lang == "kn":
        if count > 0:
            top = hits[0][1]
            reply = (
                f"CampusTrack ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ {count} ಸಂಭಾವ್ಯ ವರದಿಗಳು ಕಂಡುಬಂದಿವೆ. "
                f"ಪ್ರಮುಖ ವರದಿ: '{top.item_name}' ({top.building.name}, ಸ್ಥಿತಿ: {top.status}). "
                "ಕೆಳಗಿನ ಫಲಿತಾಂಶಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಅಥವಾ 'I Lost Something' ಮೂಲಕ ಹೊಸ ವರದಿ ಸಲ್ಲಿಸಿ."
            )
        else:
            reply = (
                f"ನಿಮ್ಮ ವಿವರಗಳಿಗೆ ಹೊಂದಿಕೆಯಾಗುವ ಯಾವುದೇ ವರದಿ{btext} ಸದ್ಯಕ್ಕೆ ಕಂಡುಬಂದಿಲ್ಲ. "
                "ದಯವಿಟ್ಟು 'I Lost Something' ಬಳಸಿ ವರದಿ ಸಲ್ಲಿಸಿ — ಹೊಸ ವರದಿ ಬಂದಾಗ ನಿಮಗೆ ತಿಳಿಸಲಾಗುವುದು."
            )
    else:
        if count > 0:
            top = hits[0][1]
            reply = (
                f"I searched the live CampusTrack database and found {count} matching report(s). "
                f"Top match: '{top.item_name}' at {top.building.name} (Status: {top.status}). "
                "Review the cards below, inspect its building on the 3D Campus Map, or submit a new report if yours is not listed."
            )
        else:
            reply = (
                f"I searched the CampusTrack database and found no matching reports yet{btext}. "
                "You can submit a report using 'I Lost Something' or 'I Found Something', and CampusTrack will notify you if a potential match is registered."
            )

    return {
        "detected_language": lang,
        "reply": reply,
        "suggested_action": suggested_action,
        "hits": hits,
        "ai_mode": "rule_based_fallback",
    }
