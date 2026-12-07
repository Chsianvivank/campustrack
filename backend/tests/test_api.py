"""Comprehensive API tests for CampusTrack backend."""

import io
import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

# Use isolated temp SQLite database for tests
TEST_DB_DIR = tempfile.mkdtemp(prefix="campustrack_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(TEST_DB_DIR) / 'test.db'}"
os.environ["UPLOAD_DIR"] = str(Path(TEST_DB_DIR) / "uploads")
os.environ["GEMINI_API_KEY"] = ""  # Verify deterministic fallbacks work cleanly

from app.main import app  # noqa: E402
from app.database import Base, engine, SessionLocal  # noqa: E402
from app.seed import seed_demo_data  # noqa: E402


@pytest.fixture(scope="module")
def client():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_demo_data(db)
    finally:
        db.close()

    with TestClient(app) as c:
        yield c


def _make_png_bytes(color=(30, 80, 210)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (64, 64), color=color)
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_health_and_campus_map(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["app"] == "CampusTrack"

    b_res = client.get("/api/campus/buildings")
    assert b_res.status_code == 200
    buildings = b_res.json()
    assert len(buildings) >= 14
    assert any(b["code"] == "NCSE" for b in buildings)
    assert any(b["code"] == "ADMIN" for b in buildings)

    gate = next(b for b in buildings if b["code"] == "GATE")
    lib = next(b for b in buildings if b["code"] == "LIB")

    route_res = client.get(f"/api/campus/route?from_building_id={gate['id']}&to_building_id={lib['id']}")
    assert route_res.status_code == 200
    route = route_res.json()
    assert route["total_distance_meters"] > 0
    assert len(route["path"]) >= 2
    assert route["is_approximate"] is True


def test_auth_and_rbac_security(client: TestClient):
    # Unauthenticated admin request must fail
    assert client.get("/api/admin/reports").status_code == 401

    # Register student
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Kavya Menon",
            "email": "kavya.menon@campustrack.edu",
            "password": "StrongPassword!23",
            "student_id": "1CS24CS099",
            "department": "CSE",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    assert reg.json()["user"]["role"] == "student"

    # Student must be blocked from admin endpoints (backend RBAC check)
    assert (
        client.get("/api/admin/reports", headers={"Authorization": f"Bearer {token}"}).status_code
        == 403
    )

    # Admin login succeeds
    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin@campustrack.edu", "password": "AdminTrack@2026"},
    )
    assert admin_login.status_code == 200
    admin_token = admin_login.json()["access_token"]
    assert (
        client.get("/api/admin/reports", headers={"Authorization": f"Bearer {admin_token}"}).status_code
        == 200
    )


def test_guest_report_antispam_and_privacy(client: TestClient):
    cats = client.get("/api/campus/categories").json()
    bldgs = client.get("/api/campus/buildings").json()

    # Failing human challenge blocks guest submission
    bad = client.post(
        "/api/reports/lost",
        data={
            "item_name": "Red Umbrella",
            "category_id": cats[5]["id"],
            "description": "Red folding umbrella left near security gate.",
            "building_id": bldgs[0]["id"],
            "incident_date": "2026-12-07",
            "reporter_name": "Visitor One",
            "reporter_contact_private": "visitor@example.com",
            "human_check_answer": 99,
            "human_check_expected": 7,
        },
    )
    assert bad.status_code == 400

    # Valid guest challenge succeeds & enters pending moderation
    ok = client.post(
        "/api/reports/lost",
        data={
            "item_name": "Red Compact Umbrella",
            "category_id": cats[5]["id"],
            "description": "Red folding umbrella left near security gate reception desk.",
            "color": "red",
            "building_id": bldgs[0]["id"],
            "incident_date": "2026-12-07",
            "reporter_name": "Visitor One",
            "reporter_contact_private": "secret-phone-9876543210",
            "human_check_answer": 7,
            "human_check_expected": 7,
        },
    )
    assert ok.status_code == 201
    body = ok.json()
    assert body["is_guest_report"] is True
    assert "secret-phone-9876543210" not in str(body)


def test_lost_found_predictive_match_duplicate_and_claim_flow(client: TestClient):
    cats = client.get("/api/campus/categories").json()
    bldgs = client.get("/api/campus/buildings").json()
    elec_cat = next(c for c in cats if c["slug"] == "electronics")
    lib_bldg = next(b for b in bldgs if b["code"] == "LIB")

    # Login student 1 and student 2
    s1 = client.post("/api/auth/login", json={"email": "kavya.menon@campustrack.edu", "password": "StrongPassword!23"}).json()["access_token"]
    s2 = client.post("/api/auth/login", json={"email": "aarav.sharma@campustrack.edu", "password": "Student@2026"}).json()["access_token"]

    # Student 1 reports lost blue JBL earbuds
    lost_res = client.post(
        "/api/reports/lost",
        headers={"Authorization": f"Bearer {s1}"},
        data={
            "item_name": "Blue JBL Wireless Earbuds",
            "category_id": elec_cat["id"],
            "description": "Navy blue JBL Tune earbuds in charging case lost on library 2nd floor.",
            "color": "blue",
            "brand": "JBL",
            "building_id": lib_bldg["id"],
            "incident_date": "2026-12-07",
        },
    )
    assert lost_res.status_code == 201

    # Duplicate check detects the similar lost report
    dup_res = client.post(
        "/api/reports/check-duplicates",
        json={
            "report_type": "lost",
            "item_name": "Blue JBL Wireless Earbuds",
            "category_id": elec_cat["id"],
            "description": "Lost my blue JBL earbuds near library",
            "color": "blue",
            "building_id": lib_bldg["id"],
        },
    )
    assert dup_res.status_code == 200
    assert dup_res.json()["has_potential_duplicate"] is True

    # Student 2 uploads a photo of a Found blue JBL earbuds case
    found_res = client.post(
        "/api/reports/found",
        headers={"Authorization": f"Bearer {s2}"},
        data={
            "item_name": "Blue JBL Earbuds Case",
            "category_id": elec_cat["id"],
            "description": "Found blue JBL wireless earbuds charging case on library reading desk.",
            "color": "blue",
            "brand": "JBL",
            "building_id": lib_bldg["id"],
            "incident_date": "2026-12-07",
        },
        files={"image": ("earbuds.png", _make_png_bytes((35, 90, 215)), "image/png")},
    )
    assert found_res.status_code == 201
    found_id = found_res.json()["id"]
    assert found_res.json()["image_url"].startswith("/uploads/")

    # Student 1 should receive an in-app predictive match notification
    notifs = client.get("/api/community/notifications", headers={"Authorization": f"Bearer {s1}"}).json()
    assert any(n["related_found_id"] == found_id for n in notifs)

    # Student 1 submits private claim verification
    claim_res = client.post(
        "/api/claims",
        headers={"Authorization": f"Bearer {s1}"},
        json={
            "found_report_id": found_id,
            "claimant_contact_private": "kavya.menon@campustrack.edu",
            "distinctive_marks": "Small scratch near USB-C port and JBL logo faded",
            "hidden_details": "Bluetooth device name is Kavya-JBL",
            "purchase_details": "Bought in October 2025",
        },
    )
    assert claim_res.status_code == 201
    claim_id = claim_res.json()["id"]

    # Student 2 (original finder) reviews and marks claim Returned
    review_res = client.patch(
        f"/api/claims/{claim_id}/review",
        headers={"Authorization": f"Bearer {s2}"},
        json={"status": "Returned", "reviewer_notes": "Verified Bluetooth pairing on phone."},
    )
    assert review_res.status_code == 200
    assert review_res.json()["status"] == "Returned"


def test_ai_search_visual_match_and_multilingual_assistant(client: TestClient):
    # Smart search in English
    s1 = client.post("/api/ai/smart-search", json={"query": "black wallet near library"})
    assert s1.status_code == 200
    assert s1.json()["ai_mode"] == "rule_based_fallback"
    assert len(s1.json()["results"]) >= 1

    # Multilingual Assistant in Kannada & Hindi
    kn = client.post("/api/ai/assistant", json={"message": "ನನ್ನ ಐಡಿ ಕಾರ್ಡ್ ಕಳೆದುಹೋಗಿದೆ.", "language": "auto"})
    assert kn.status_code == 200
    assert kn.json()["detected_language"] == "kn"

    hi = client.post("/api/ai/assistant", json={"message": "मेरा वॉलेट खो गया है।", "language": "auto"})
    assert hi.status_code == 200
    assert hi.json()["detected_language"] == "hi"

    # Visual match fallback
    vm = client.post(
        "/api/ai/visual-match",
        data={"hint_text": "blue water bottle", "target_type": "found"},
        files={"image": ("bottle.png", _make_png_bytes((40, 95, 220)), "image/png")},
    )
    assert vm.status_code == 200
    assert vm.json()["ai_mode"] == "metadata_fallback"
    assert len(vm.json()["matches"]) >= 1

    # Live analytics
    analytics = client.get("/api/community/analytics")
    assert analytics.status_code == 200
    assert analytics.json()["total_reports"] >= 9
