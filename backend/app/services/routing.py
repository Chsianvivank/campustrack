"""Campus pathway graph routing using Dijkstra's shortest path algorithm."""

import heapq
from typing import Dict, List, Tuple
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models import CampusBuilding, PathwayEdge, PathwayNode
from app.schemas import RouteResponse, RouteStep


def find_shortest_campus_route(
    db: Session,
    from_building_id: int,
    to_building_id: int,
) -> RouteResponse:
    start_node = (
        db.query(PathwayNode)
        .filter(PathwayNode.building_id == from_building_id)
        .first()
    )
    end_node = (
        db.query(PathwayNode)
        .filter(PathwayNode.building_id == to_building_id)
        .first()
    )

    if not start_node or not end_node:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or both selected buildings do not have a mapped pathway node yet.",
        )

    start_b = db.query(CampusBuilding).filter(CampusBuilding.id == from_building_id).first()
    end_b = db.query(CampusBuilding).filter(CampusBuilding.id == to_building_id).first()

    if start_node.id == end_node.id:
        step = RouteStep(
            node_id=start_node.id,
            code=start_node.code,
            label=start_node.label,
            pos_x=start_node.pos_x,
            pos_y=start_node.pos_y,
            pos_z=start_node.pos_z,
        )
        return RouteResponse(
            start_label=start_b.name if start_b else start_node.label,
            end_label=end_b.name if end_b else end_node.label,
            total_distance_meters=0.0,
            estimated_walk_minutes=0.0,
            is_approximate=True,
            path=[step],
        )

    nodes = {n.id: n for n in db.query(PathwayNode).all()}
    edges = db.query(PathwayEdge).all()

    adj: Dict[int, List[Tuple[int, float]]] = {nid: [] for nid in nodes}
    for e in edges:
        if e.from_node_id in adj and e.to_node_id in adj:
            adj[e.from_node_id].append((e.to_node_id, e.distance_meters))
            adj[e.to_node_id].append((e.from_node_id, e.distance_meters))

    # Dijkstra
    dist: Dict[int, float] = {start_node.id: 0.0}
    prev: Dict[int, int] = {}
    pq: List[Tuple[float, int]] = [(0.0, start_node.id)]

    while pq:
        d, u = heapq.heappop(pq)
        if d > dist.get(u, float("inf")):
            continue
        if u == end_node.id:
            break
        for v, w in adj.get(u, []):
            nd = d + w
            if nd < dist.get(v, float("inf")):
                dist[v] = nd
                prev[v] = u
                heapq.heappush(pq, (nd, v))

    if end_node.id not in dist:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No connected campus walkway route exists between these buildings.",
        )

    path_ids: List[int] = []
    curr: int | None = end_node.id
    while curr is not None:
        path_ids.append(curr)
        curr = prev.get(curr)
    path_ids.reverse()

    total_m = round(dist[end_node.id], 1)
    # Average comfortable campus walking speed ~75 meters/min
    walk_mins = round(max(0.5, total_m / 75.0), 1)

    steps = [
        RouteStep(
            node_id=nodes[nid].id,
            code=nodes[nid].code,
            label=nodes[nid].label,
            pos_x=nodes[nid].pos_x,
            pos_y=nodes[nid].pos_y,
            pos_z=nodes[nid].pos_z,
        )
        for nid in path_ids
    ]

    return RouteResponse(
        start_label=start_b.name if start_b else start_node.label,
        end_label=end_b.name if end_b else end_node.label,
        total_distance_meters=total_m,
        estimated_walk_minutes=walk_mins,
        is_approximate=True,
        path=steps,
    )
