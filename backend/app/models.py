"""Relational database models for CampusTrack."""

from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(32), unique=True, nullable=False, index=True)  # student, admin, guest
    description = Column(String(200), nullable=False, default="")

    users = relationship("User", back_populates="role")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    full_name = Column(String(120), nullable=False)
    student_id = Column(String(50), nullable=True, index=True)
    department = Column(String(80), nullable=True)
    phone_private = Column(String(32), nullable=True)
    password_hash = Column(String(255), nullable=False)
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    good_samaritan_score = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    role = relationship("Role", back_populates="users")
    lost_reports = relationship("LostReport", back_populates="user", foreign_keys="LostReport.user_id")
    found_reports = relationship("FoundReport", back_populates="user", foreign_keys="FoundReport.user_id")
    claims = relationship("Claim", back_populates="claimant", foreign_keys="Claim.claimant_user_id")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")
    contributions = relationship("UserContribution", back_populates="user", cascade="all, delete-orphan")
    user_badges = relationship("UserBadge", back_populates="user", cascade="all, delete-orphan")


class ItemCategory(Base):
    __tablename__ = "item_categories"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(50), unique=True, nullable=False, index=True)
    name = Column(String(80), unique=True, nullable=False)
    icon = Column(String(50), nullable=False, default="package")
    description = Column(String(255), nullable=False, default="")


class CampusBuilding(Base):
    __tablename__ = "campus_buildings"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(24), unique=True, nullable=False, index=True)
    name = Column(String(140), nullable=False)
    building_type = Column(String(60), nullable=False)  # academic, library, dining, admin, landmark, sports, entrance
    description = Column(Text, nullable=False, default="")
    pos_x = Column(Float, nullable=False, default=0.0)
    pos_y = Column(Float, nullable=False, default=0.0)
    pos_z = Column(Float, nullable=False, default=0.0)
    width = Column(Float, nullable=False, default=12.0)
    depth = Column(Float, nullable=False, default=10.0)
    height = Column(Float, nullable=False, default=8.0)
    floors = Column(Integer, nullable=False, default=2)
    accent_color = Column(String(24), nullable=False, default="#4F46E5")
    is_sample_model = Column(Boolean, default=True, nullable=False)

    locations = relationship("CampusLocation", back_populates="building", cascade="all, delete-orphan")


class CampusLocation(Base):
    __tablename__ = "campus_locations"

    id = Column(Integer, primary_key=True, index=True)
    building_id = Column(Integer, ForeignKey("campus_buildings.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    floor_or_zone = Column(String(80), nullable=False, default="Ground Floor")
    pos_x = Column(Float, nullable=False, default=0.0)
    pos_y = Column(Float, nullable=False, default=0.5)
    pos_z = Column(Float, nullable=False, default=0.0)

    building = relationship("CampusBuilding", back_populates="locations")


class PathwayNode(Base):
    __tablename__ = "pathway_nodes"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(40), unique=True, nullable=False, index=True)
    label = Column(String(140), nullable=False)
    building_id = Column(Integer, ForeignKey("campus_buildings.id", ondelete="SET NULL"), nullable=True)
    pos_x = Column(Float, nullable=False)
    pos_y = Column(Float, nullable=False, default=0.25)
    pos_z = Column(Float, nullable=False)


class PathwayEdge(Base):
    __tablename__ = "pathway_edges"

    id = Column(Integer, primary_key=True, index=True)
    from_node_id = Column(Integer, ForeignKey("pathway_nodes.id", ondelete="CASCADE"), nullable=False, index=True)
    to_node_id = Column(Integer, ForeignKey("pathway_nodes.id", ondelete="CASCADE"), nullable=False, index=True)
    distance_meters = Column(Float, nullable=False)
    is_accessible = Column(Boolean, default=True, nullable=False)


class LostReport(Base):
    __tablename__ = "lost_reports"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    reporter_name = Column(String(120), nullable=False)
    reporter_contact_private = Column(String(200), nullable=False, default="")
    is_guest_report = Column(Boolean, default=False, nullable=False)

    item_name = Column(String(140), nullable=False, index=True)
    category_id = Column(Integer, ForeignKey("item_categories.id"), nullable=False, index=True)
    description = Column(Text, nullable=False)
    identifying_marks = Column(Text, nullable=False, default="")
    color = Column(String(60), nullable=False, default="")
    brand = Column(String(80), nullable=False, default="")

    building_id = Column(Integer, ForeignKey("campus_buildings.id"), nullable=False, index=True)
    location_id = Column(Integer, ForeignKey("campus_locations.id", ondelete="SET NULL"), nullable=True)
    location_note = Column(String(200), nullable=False, default="")

    incident_date = Column(String(20), nullable=False)  # YYYY-MM-DD
    incident_time = Column(String(20), nullable=False, default="")
    image_path = Column(String(300), nullable=True)
    image_metadata_json = Column(Text, nullable=False, default="{}")

    status = Column(String(40), nullable=False, default="Lost", index=True)
    moderation_status = Column(String(24), nullable=False, default="approved", index=True)  # approved, pending, rejected
    is_flagged = Column(Boolean, default=False, nullable=False)
    is_demo = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="lost_reports", foreign_keys=[user_id])
    category = relationship("ItemCategory")
    building = relationship("CampusBuilding")
    location = relationship("CampusLocation")


class FoundReport(Base):
    __tablename__ = "found_reports"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    finder_name = Column(String(120), nullable=False)
    finder_contact_private = Column(String(200), nullable=False, default="")
    is_guest_report = Column(Boolean, default=False, nullable=False)

    item_name = Column(String(140), nullable=False, index=True)
    category_id = Column(Integer, ForeignKey("item_categories.id"), nullable=False, index=True)
    description = Column(Text, nullable=False)
    color = Column(String(60), nullable=False, default="")
    brand = Column(String(80), nullable=False, default="")

    building_id = Column(Integer, ForeignKey("campus_buildings.id"), nullable=False, index=True)
    location_id = Column(Integer, ForeignKey("campus_locations.id", ondelete="SET NULL"), nullable=True)
    location_note = Column(String(200), nullable=False, default="")

    found_date = Column(String(20), nullable=False)  # YYYY-MM-DD
    found_time = Column(String(20), nullable=False, default="")
    image_path = Column(String(300), nullable=True)
    image_metadata_json = Column(Text, nullable=False, default="{}")

    status = Column(String(40), nullable=False, default="Found", index=True)
    moderation_status = Column(String(24), nullable=False, default="approved", index=True)
    is_flagged = Column(Boolean, default=False, nullable=False)
    is_demo = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="found_reports", foreign_keys=[user_id])
    category = relationship("ItemCategory")
    building = relationship("CampusBuilding")
    location = relationship("CampusLocation")
    claims = relationship("Claim", back_populates="found_report", cascade="all, delete-orphan")


class AIMatchRecord(Base):
    __tablename__ = "ai_match_records"

    id = Column(Integer, primary_key=True, index=True)
    lost_report_id = Column(Integer, ForeignKey("lost_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    found_report_id = Column(Integer, ForeignKey("found_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    confidence_score = Column(Float, nullable=False)  # 0.0 to 1.0
    match_type = Column(String(24), nullable=False, default="hybrid")  # text, visual, hybrid
    reasoning = Column(Text, nullable=False, default="")
    matching_attributes_json = Column(Text, nullable=False, default="[]")
    status = Column(String(24), nullable=False, default="suggested")  # suggested, dismissed, confirmed
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    lost_report = relationship("LostReport")
    found_report = relationship("FoundReport")


class Claim(Base):
    __tablename__ = "claims"

    id = Column(Integer, primary_key=True, index=True)
    found_report_id = Column(Integer, ForeignKey("found_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    claimant_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    claimant_name = Column(String(120), nullable=False)
    claimant_contact_private = Column(String(200), nullable=False)

    distinctive_marks = Column(Text, nullable=False)
    hidden_details = Column(Text, nullable=False)
    purchase_details = Column(Text, nullable=False, default="")
    evidence_note = Column(Text, nullable=False, default="")
    ai_similarity_hint = Column(Text, nullable=False, default="")

    # Status: Claim submitted, Under review, Approved, Rejected, Returned
    status = Column(String(32), nullable=False, default="Claim submitted", index=True)
    reviewer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewer_notes = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    found_report = relationship("FoundReport", back_populates="claims")
    claimant = relationship("User", back_populates="claims", foreign_keys=[claimant_user_id])


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    link_path = Column(String(255), nullable=False, default="/command-centre")
    related_lost_id = Column(Integer, nullable=True)
    related_found_id = Column(Integer, nullable=True)
    is_read = Column(Boolean, default=False, nullable=False)
    email_sent = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="notifications")


class Badge(Base):
    __tablename__ = "badges"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(50), unique=True, nullable=False)
    name = Column(String(80), nullable=False)
    description = Column(String(255), nullable=False)
    min_points = Column(Integer, nullable=False, default=0)
    icon = Column(String(40), nullable=False, default="award")


class UserBadge(Base):
    __tablename__ = "user_badges"
    __table_args__ = (UniqueConstraint("user_id", "badge_id", name="uq_user_badge"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    badge_id = Column(Integer, ForeignKey("badges.id", ondelete="CASCADE"), nullable=False)
    awarded_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="user_badges")
    badge = relationship("Badge")


class UserContribution(Base):
    __tablename__ = "user_contributions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    action_type = Column(String(60), nullable=False)
    points = Column(Integer, nullable=False)
    reference_type = Column(String(40), nullable=False, default="")
    reference_id = Column(Integer, nullable=True)
    note = Column(String(255), nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="contributions")
