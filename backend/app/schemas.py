"""Pydantic request and response schemas for CampusTrack API."""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator


# --- Auth & Users ---

class UserRegister(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    student_id: Optional[str] = Field(default=None, max_length=50)
    department: Optional[str] = Field(default=None, max_length=80)
    phone_private: Optional[str] = Field(default=None, max_length=32)


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class UserPublic(BaseModel):
    id: int
    full_name: str
    role: str
    department: Optional[str] = None
    good_samaritan_score: int = 0
    badges: List[str] = []


class UserProfile(UserPublic):
    email: str
    student_id: Optional[str] = None
    phone_private: Optional[str] = None
    is_active: bool
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfile


# --- Campus & 3D Map ---

class CampusLocationOut(BaseModel):
    id: int
    building_id: int
    name: str
    floor_or_zone: str
    pos_x: float
    pos_y: float
    pos_z: float


class CampusBuildingOut(BaseModel):
    id: int
    code: str
    name: str
    building_type: str
    description: str
    pos_x: float
    pos_y: float
    pos_z: float
    width: float
    depth: float
    height: float
    floors: int
    accent_color: str
    is_sample_model: bool
    lost_count: int = 0
    found_count: int = 0
    match_count: int = 0
    locations: List[CampusLocationOut] = []


class CampusBuildingCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=24)
    name: str = Field(..., min_length=2, max_length=140)
    building_type: str = Field(default="academic", max_length=60)
    description: str = Field(default="", max_length=1000)
    pos_x: float = 0.0
    pos_y: float = 0.0
    pos_z: float = 0.0
    width: float = 12.0
    depth: float = 10.0
    height: float = 8.0
    floors: int = 2
    accent_color: str = "#4F46E5"


class RouteStep(BaseModel):
    node_id: int
    code: str
    label: str
    pos_x: float
    pos_y: float
    pos_z: float


class RouteResponse(BaseModel):
    start_label: str
    end_label: str
    total_distance_meters: float
    estimated_walk_minutes: float
    is_approximate: bool = True
    disclaimer: str = "Approximate walking distance based on the RNSIT Channasandra (OSM-referenced) campus scale."
    path: List[RouteStep]


# --- Categories ---

class CategoryOut(BaseModel):
    id: int
    slug: str
    name: str
    icon: str
    description: str


# --- Reports ---

VALID_STATUSES = ("Lost", "Found", "Potential Match", "Under Verification", "Returned", "Closed")


class ReportCreate(BaseModel):
    item_name: str = Field(..., min_length=2, max_length=140)
    category_id: int
    description: str = Field(..., min_length=8, max_length=2000)
    identifying_marks: str = Field(default="", max_length=500)
    color: str = Field(default="", max_length=60)
    brand: str = Field(default="", max_length=80)
    building_id: int
    location_id: Optional[int] = None
    location_note: str = Field(default="", max_length=200)
    incident_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    incident_time: str = Field(default="", max_length=20)
    # Guest anti-spam & private contact fields
    reporter_name: Optional[str] = Field(default=None, max_length=120)
    reporter_contact_private: Optional[str] = Field(default=None, max_length=200)
    human_check_answer: Optional[int] = None
    human_check_expected: Optional[int] = None
    honeypot: Optional[str] = ""
    force_submit: bool = False


class ReportPublicOut(BaseModel):
    id: int
    report_type: Literal["lost", "found"]
    item_name: str
    category_id: int
    category_name: str
    category_slug: str
    description: str
    identifying_marks_hint: str = ""  # Masked for found items to protect claim verification
    color: str
    brand: str
    building_id: int
    building_code: str
    building_name: str
    location_id: Optional[int] = None
    location_name: Optional[str] = None
    location_note: str
    incident_date: str
    incident_time: str
    image_url: Optional[str] = None
    status: str
    moderation_status: str
    reporter_display: str
    is_guest_report: bool
    is_demo: bool
    is_flagged: bool
    can_manage: bool = False
    created_at: datetime


class ReportStatusUpdate(BaseModel):
    status: Literal["Lost", "Found", "Potential Match", "Under Verification", "Returned", "Closed"]
    moderation_status: Optional[Literal["approved", "pending", "rejected"]] = None
    is_flagged: Optional[bool] = None


# --- Claims ---

class ClaimCreate(BaseModel):
    found_report_id: int
    claimant_name: Optional[str] = Field(default=None, max_length=120)
    claimant_contact_private: str = Field(..., min_length=4, max_length=200)
    distinctive_marks: str = Field(..., min_length=5, max_length=1000)
    hidden_details: str = Field(..., min_length=5, max_length=1000)
    purchase_details: str = Field(default="", max_length=500)
    evidence_note: str = Field(default="", max_length=500)
    human_check_answer: Optional[int] = None
    human_check_expected: Optional[int] = None
    honeypot: Optional[str] = ""


class ClaimPublicOut(BaseModel):
    id: int
    found_report_id: int
    found_item_name: str
    status: str
    ai_similarity_hint: str
    reviewer_notes: str
    created_at: datetime
    updated_at: datetime


class ClaimReviewerOut(ClaimPublicOut):
    claimant_name: str
    claimant_contact_private: str
    distinctive_marks: str
    hidden_details: str
    purchase_details: str
    evidence_note: str


class ClaimReviewUpdate(BaseModel):
    status: Literal["Claim submitted", "Under review", "Approved", "Rejected", "Returned"]
    reviewer_notes: str = Field(default="", max_length=1000)


# --- AI & Search ---

class DuplicateCandidate(BaseModel):
    id: int
    report_type: Literal["lost", "found"]
    item_name: str
    category_name: str
    building_name: str
    incident_date: str
    similarity_score: float
    reason: str
    image_url: Optional[str] = None


class DuplicateCheckRequest(BaseModel):
    report_type: Literal["lost", "found"]
    item_name: str = Field(..., min_length=2, max_length=140)
    category_id: int
    description: str = Field(..., min_length=3, max_length=2000)
    color: str = ""
    building_id: Optional[int] = None
    incident_date: str = ""


class DuplicateCheckResponse(BaseModel):
    has_potential_duplicate: bool
    message: str
    candidates: List[DuplicateCandidate]


class SmartSearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=500)
    report_type: Optional[Literal["all", "lost", "found"]] = "all"
    category_id: Optional[int] = None
    building_id: Optional[int] = None
    status: Optional[str] = None
    date_from: Optional[str] = None


class SearchHit(BaseModel):
    report: ReportPublicOut
    relevance_score: float
    match_reason: str


class SmartSearchResponse(BaseModel):
    ai_mode: Literal["gemini", "rule_based_fallback"]
    parsed_intent: Dict[str, Any]
    summary: str
    results: List[SearchHit]


class VisualMatchCandidate(BaseModel):
    report: ReportPublicOut
    confidence_score: float
    match_reasons: List[str]


class VisualMatchResponse(BaseModel):
    ai_mode: Literal["gemini_vision", "metadata_fallback"]
    disclaimer: str
    extracted_attributes: Dict[str, Any]
    matches: List[VisualMatchCandidate]


class AssistantRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=800)
    language: Literal["auto", "en", "hi", "kn"] = "auto"


class AssistantResponse(BaseModel):
    detected_language: Literal["en", "hi", "kn"]
    reply: str
    suggested_action: Optional[Literal["report_lost", "report_found", "explore_map", "search_results", "route"]] = None
    route_suggestion: Optional[Dict[str, Any]] = None
    matching_reports: List[SearchHit] = []
    ai_mode: Literal["gemini", "rule_based_fallback"]


# --- Notifications, Contributions, Analytics ---

class NotificationOut(BaseModel):
    id: int
    title: str
    message: str
    link_path: str
    related_lost_id: Optional[int] = None
    related_found_id: Optional[int] = None
    is_read: bool
    email_sent: bool
    created_at: datetime


class LeaderboardEntry(BaseModel):
    rank: int
    display_name: str
    department: Optional[str] = None
    score: int
    badges: List[str]


class AnalyticsOut(BaseModel):
    total_reports: int
    lost_reports: int
    found_reports: int
    returned_items: int
    potential_matches: int
    confirmed_matches: int
    pending_moderation: int
    active_claims: int
    by_building: List[Dict[str, Any]]
    by_category: List[Dict[str, Any]]
    demo_records_included: int
