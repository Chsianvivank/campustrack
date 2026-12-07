"""Campus 3D buildings, categories, locations, and Dijkstra route finder."""

from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    CampusBuilding,
    FoundReport,
    ItemCategory,
    LostReport,
    PathwayEdge,
    PathwayNode,
)
from app.schemas import CampusBuildingOut, CampusLocationOut, CategoryOut, RouteResponse
from app.services.routing import find_shortest_campus_route

router = APIRouter(prefix="/api/campus", tags=["Campus & 3D Map"])


@router.get("/categories", response_model=List[CategoryOut])
def list_categories(db: Session = Depends(get_db)):
    cats = db.query(ItemCategory).order_by(ItemCategory.id).all()
    return [
        CategoryOut(id=c.id, slug=c.slug, name=c.name, icon=c.icon, description=c.description)
        for c in cats
    ]


@router.get("/buildings", response_model=List[CampusBuildingOut])
def list_buildings(
    category_id: Optional[int] = Query(default=None),
    report_type: Optional[str] = Query(default="all"),
    db: Session = Depends(get_db),
):
    buildings = (
        db.query(CampusBuilding)
        .options(joinedload(CampusBuilding.locations))
        .order_by(CampusBuilding.id)
        .all()
    )

    lost_q = db.query(LostReport.building_id, func.count(LostReport.id)).filter(
        LostReport.moderation_status == "approved",
        LostReport.status.notin_(["Closed", "Returned"]),
    )
    found_q = db.query(FoundReport.building_id, func.count(FoundReport.id)).filter(
        FoundReport.moderation_status == "approved",
        FoundReport.status.notin_(["Closed", "Returned"]),
    )
    if category_id:
        lost_q = lost_q.filter(LostReport.category_id == category_id)
        found_q = found_q.filter(FoundReport.category_id == category_id)

    lost_counts = dict(lost_q.group_by(LostReport.building_id).all()) if report_type in ("all", "lost") else {}
    found_counts = dict(found_q.group_by(FoundReport.building_id).all()) if report_type in ("all", "found") else {}

    match_lost = dict(
        db.query(LostReport.building_id, func.count(LostReport.id))
        .filter(LostReport.moderation_status == "approved", LostReport.status == "Potential Match")
        .group_by(LostReport.building_id)
        .all()
    )

    out: List[CampusBuildingOut] = []
    for b in buildings:
        out.append(
            CampusBuildingOut(
                id=b.id,
                code=b.code,
                name=b.name,
                building_type=b.building_type,
                description=b.description,
                pos_x=b.pos_x,
                pos_y=b.pos_y,
                pos_z=b.pos_z,
                width=b.width,
                depth=b.depth,
                height=b.height,
                floors=b.floors,
                accent_color=b.accent_color,
                is_sample_model=b.is_sample_model,
                lost_count=lost_counts.get(b.id, 0),
                found_count=found_counts.get(b.id, 0),
                match_count=match_lost.get(b.id, 0),
                locations=[
                    CampusLocationOut(
                        id=loc.id,
                        building_id=loc.building_id,
                        name=loc.name,
                        floor_or_zone=loc.floor_or_zone,
                        pos_x=loc.pos_x,
                        pos_y=loc.pos_y,
                        pos_z=loc.pos_z,
                    )
                    for loc in b.locations
                ],
            )
        )
    return out


@router.get("/pathways")
def get_pathway_graph(db: Session = Depends(get_db)):
    nodes = db.query(PathwayNode).all()
    edges = db.query(PathwayEdge).all()
    return {
        "nodes": [
            {
                "id": n.id,
                "code": n.code,
                "label": n.label,
                "building_id": n.building_id,
                "pos_x": n.pos_x,
                "pos_y": n.pos_y,
                "pos_z": n.pos_z,
            }
            for n in nodes
        ],
        "edges": [
            {
                "id": e.id,
                "from_node_id": e.from_node_id,
                "to_node_id": e.to_node_id,
                "distance_meters": e.distance_meters,
            }
            for e in edges
        ],
    }


@router.get("/route", response_model=RouteResponse)
def get_route(
    from_building_id: int = Query(...),
    to_building_id: int = Query(...),
    db: Session = Depends(get_db),
):
    return find_shortest_campus_route(db, from_building_id, to_building_id)
