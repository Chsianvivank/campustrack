"""Database initialization and RNSIT Bengaluru campus seeding for CampusTrack."""

import math
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    AIMatchRecord,
    Badge,
    CampusBuilding,
    CampusLocation,
    FoundReport,
    ItemCategory,
    LostReport,
    Notification,
    PathwayEdge,
    PathwayNode,
    Role,
    User,
    UserBadge,
    UserContribution,
)
from app.security import hash_password

settings = get_settings()


def _dist(a: tuple[float, float, float], b: tuple[float, float, float]) -> float:
    # 1 scene unit = 5.0 meters on RNSIT Channasandra OpenStreetMap scale
    dx = a[0] - b[0]
    dz = a[2] - b[2]
    return round(math.hypot(dx, dz) * 5.0, 1)


def ensure_core_reference_data(db: Session) -> None:
    """Ensure roles, item categories, badges, RNSIT Bengaluru buildings, and pathway graph exist."""
    # 1. Roles
    for role_name, desc in [
        ("student", "Registered RNSIT student account"),
        ("admin", "CampusTrack administrator and RNSIT Lost & Found coordinator"),
        ("guest", "Visitor, parent, or delivery guest role"),
    ]:
        if not db.query(Role).filter(Role.name == role_name).first():
            db.add(Role(name=role_name, description=desc))
    db.flush()

    # 2. Item Categories
    categories = [
        ("electronics", "Electronics", "smartphone", "Phones, laptops, earbuds, chargers, calculators, USB drives"),
        ("wallets", "Wallets", "wallet", "Wallets, purses, cardholders, cash pouches"),
        ("id-cards", "ID Cards", "id-card", "RNSIT Student IDs, library cards, access badges, government IDs"),
        ("books", "Books", "book-open", "Textbooks, notebooks, lab records, folders"),
        ("stationery", "Stationery", "pen-tool", "Pens, pencil cases, geometry sets, markers"),
        ("clothing", "Clothing", "shirt", "Jackets, hoodies, caps, umbrellas, scarves"),
        ("accessories", "Accessories", "watch", "Water bottles, glasses, watches, backpacks, jewelry"),
        ("keys", "Keys", "key-round", "Hostel keys, bike keys, keychains, smart fobs"),
        ("other", "Other", "package", "Any other personal belongings"),
    ]
    for slug, name, icon, desc in categories:
        if not db.query(ItemCategory).filter(ItemCategory.slug == slug).first():
            db.add(ItemCategory(slug=slug, name=name, icon=icon, description=desc))
    db.flush()

    # 3. Badges
    badges = [
        ("community-contributor", "Community Contributor", "Earned 15+ Good Samaritan points by helping the RNSIT campus community.", 15, "sparkles"),
        ("helpful-finder", "Helpful Finder", "Earned 50+ Good Samaritan points through verified found reports and recoveries.", 50, "heart-handshake"),
        ("campus-hero", "Campus Hero", "Earned 120+ Good Samaritan points for outstanding campus integrity and item returns.", 120, "award"),
    ]
    for slug, name, desc, min_pts, icon in badges:
        if not db.query(Badge).filter(Badge.slug == slug).first():
            db.add(Badge(slug=slug, name=name, description=desc, min_points=min_pts, icon=icon))
    db.flush()

    # 4. RNS Institute of Technology (RNSIT), Channasandra, Bengaluru Campus Buildings
    # Coordinates derived from OpenStreetMap (way 1120154292, 1 unit = 5.0m, -z = North, +z = South)
    if db.query(CampusBuilding).count() == 0:
        building_defs = [
            {
                "code": "GATE",
                "name": "Main Entrance Gate (Dr. Vishnuvardhan Rd)",
                "building_type": "entrance",
                "description": "Primary RNSIT entry archway on Dr. Vishnuvardhan Road, security cabin, and two-wheeler parking zone.",
                "pos_x": 14.0, "pos_y": 0.0, "pos_z": 37.0,
                "width": 11.0, "depth": 4.0, "height": 5.2, "floors": 1, "accent_color": "#0F172A",
                "locations": [
                    ("Main Security Cabin", "Ground Level", 14.0, 0.8, 36.5),
                    ("Two-Wheeler & Visitor Parking", "Outdoor Zone", 7.1, 0.5, 34.1),
                ],
            },
            {
                "code": "TEMPLE",
                "name": "Shiva Temple & Entrance Plaza",
                "building_type": "temple",
                "description": "Campus Shiva Temple landmark situated near the front entrance plaza and green lawn.",
                "pos_x": 1.8, "pos_y": 0.0, "pos_z": 32.0,
                "width": 6.2, "depth": 4.6, "height": 6.5, "floors": 1, "accent_color": "#EA580C",
                "locations": [
                    ("Temple Steps & Footwear Stand", "Ground Level", 1.8, 0.6, 30.0),
                ],
            },
            {
                "code": "ADMIN",
                "name": "Administrative Block & Canara Bank",
                "building_type": "admin",
                "description": "Principal's Office, Admissions, Accounts, Central Lost & Found Desk, and Canara Bank Extension Counter.",
                "pos_x": 5.4, "pos_y": 0.0, "pos_z": -19.2,
                "width": 17.0, "depth": 5.8, "height": 11.5, "floors": 3, "accent_color": "#334155",
                "locations": [
                    ("Central Lost & Found / Reception", "Ground Floor", 5.4, 1.0, -17.5),
                    ("Admissions & Accounts Counter", "Ground Floor", 2.0, 1.0, -19.0),
                    ("Canara Bank Extension Counter", "East Wing", 14.5, 0.8, -16.5),
                ],
            },
            {
                "code": "NCSE",
                "name": "New CSE Block",
                "building_type": "academic",
                "description": "New Computer Science & Engineering block with smart classrooms, Skill Lab studios, and GPU computing labs.",
                "pos_x": -8.5, "pos_y": 0.0, "pos_z": -2.2,
                "width": 5.8, "depth": 13.2, "height": 12.5, "floors": 4, "accent_color": "#2563EB",
                "locations": [
                    ("CSE Skill Lab 302", "Floor 3", -8.5, 7.5, -2.2),
                    ("New CSE Ground Atrium", "Ground Floor", -6.5, 1.0, -2.2),
                ],
            },
            {
                "code": "CSE",
                "name": "CSE, ISE & CSDS Block",
                "building_type": "academic",
                "description": "Computer Science, Information Science & Data Science wings with high-performance labs and seminar halls.",
                "pos_x": -16.8, "pos_y": 0.0, "pos_z": -15.2,
                "width": 13.5, "depth": 6.2, "height": 12.0, "floors": 4, "accent_color": "#4F46E5",
                "locations": [
                    ("ISE Computing Lab", "Floor 2", -17.0, 5.0, -15.2),
                    ("CSDS Seminar Hall", "Floor 1", -14.0, 2.5, -15.2),
                ],
            },
            {
                "code": "ECE",
                "name": "ECE Department Block",
                "building_type": "academic",
                "description": "Electronics & Communication Engineering wing housing VLSI, Embedded Systems, IoT, and Analog labs.",
                "pos_x": -10.5, "pos_y": 0.0, "pos_z": -23.0,
                "width": 10.2, "depth": 4.4, "height": 10.5, "floors": 3, "accent_color": "#0284C7",
                "locations": [
                    ("VLSI & Embedded Systems Lab", "Floor 1", -10.5, 2.5, -23.0),
                    ("ECE Department Corridor", "Ground Floor", -10.5, 1.0, -21.2),
                ],
            },
            {
                "code": "AIML",
                "name": "Civil & AIML Block",
                "building_type": "academic",
                "description": "Artificial Intelligence & Machine Learning and Civil Engineering laboratories and classrooms.",
                "pos_x": -17.8, "pos_y": 0.0, "pos_z": -7.2,
                "width": 8.4, "depth": 6.0, "height": 10.5, "floors": 3, "accent_color": "#0EA5E9",
                "locations": [
                    ("AI & ML Research Lab", "Floor 2", -17.8, 5.0, -7.2),
                    ("Civil Material Testing Lab", "Ground Floor", -17.8, 1.0, -7.2),
                ],
            },
            {
                "code": "CYB",
                "name": "Cyber Block & Architecture Wing",
                "building_type": "academic",
                "description": "Cyber Security labs, design studios, and Architecture drafting halls.",
                "pos_x": -20.0, "pos_y": 0.0, "pos_z": 3.0,
                "width": 8.8, "depth": 10.5, "height": 10.0, "floors": 3, "accent_color": "#6366F1",
                "locations": [
                    ("Cyber Security Lab", "Floor 2", -20.0, 5.0, 1.0),
                    ("Architecture Design Studio", "Floor 1", -20.0, 2.5, 5.5),
                ],
            },
            {
                "code": "MECH",
                "name": "Mechanical & EEE Department Block",
                "building_type": "academic",
                "description": "Mechanical workshops, RNSIT-Toyota Center of Excellence, Additive Manufacturing Lab, and EEE labs beside the Basketball Court.",
                "pos_x": 19.7, "pos_y": 0.0, "pos_z": -5.5,
                "width": 10.2, "depth": 13.0, "height": 10.5, "floors": 3, "accent_color": "#0F766E",
                "locations": [
                    ("Toyota Center of Excellence", "Ground Floor", 19.7, 1.0, -4.0),
                    ("EEE Power Electronics Lab", "Floor 2", 19.7, 5.0, -7.0),
                    ("Outdoor Basketball Court", "Outdoor Zone", 22.0, 0.5, -14.5),
                ],
            },
            {
                "code": "MBA",
                "name": "RNSIT MBA & MCA Block",
                "building_type": "academic",
                "description": "Postgraduate management and computer applications block with presentation halls and placement cells.",
                "pos_x": 14.7, "pos_y": 0.0, "pos_z": 10.2,
                "width": 9.2, "depth": 13.5, "height": 11.0, "floors": 3, "accent_color": "#1D4ED8",
                "locations": [
                    ("MBA Seminar & Placement Hall", "Floor 1", 14.7, 2.5, 10.2),
                    ("MBA Front Steps", "Outdoor Entry", 10.0, 0.6, 10.2),
                ],
            },
            {
                "code": "LIB",
                "name": "RNSIT Central Library",
                "building_type": "library",
                "description": "Automated central library with 500+ seating capacity, reference halls, NPTEL/NDL digital terminals, and issue desk.",
                "pos_x": -14.5, "pos_y": 0.0, "pos_z": 17.0,
                "width": 6.2, "depth": 6.8, "height": 10.0, "floors": 3, "accent_color": "#4338CA",
                "locations": [
                    ("Library Issue & Return Counter", "Ground Floor", -14.5, 1.0, 18.5),
                    ("2nd Floor Quiet Reading Hall", "Floor 2", -14.5, 5.0, 17.0),
                ],
            },
            {
                "code": "CANT",
                "name": "Campus Canteen & Food Court",
                "building_type": "dining",
                "description": "Central RNSIT canteen and student food court serving South & North Indian meals, snacks, and coffee.",
                "pos_x": -7.2, "pos_y": 0.0, "pos_z": 18.5,
                "width": 6.2, "depth": 6.2, "height": 6.0, "floors": 1, "accent_color": "#D97706",
                "locations": [
                    ("Main Canteen Seating", "Ground Floor", -7.2, 1.0, 18.5),
                    ("Food Court Patio", "Outdoor Patio", -7.2, 0.6, 15.0),
                ],
            },
            {
                "code": "AUDI",
                "name": "RNSIT Main Auditorium",
                "building_type": "landmark",
                "description": "1,200-seat air-cooled central auditorium hosting fests, technical symposiums, placement talks, and cultural events.",
                "pos_x": 0.4, "pos_y": 0.0, "pos_z": 20.5,
                "width": 6.2, "depth": 8.5, "height": 9.5, "floors": 2, "accent_color": "#7C3AED",
                "locations": [
                    ("Auditorium Main Foyer", "Ground Floor", 0.4, 1.0, 17.0),
                    ("Auditorium Balcony Seating", "Upper Level", 0.4, 4.5, 20.5),
                ],
            },
            {
                "code": "BHOST",
                "name": "Boys Hostel Complex",
                "building_type": "hostel",
                "description": "On-campus RNSIT Boys Hostel residential blocks, dining mess, reading room, and indoor gym.",
                "pos_x": -29.5, "pos_y": 0.0, "pos_z": -4.5,
                "width": 8.0, "depth": 15.5, "height": 11.5, "floors": 4, "accent_color": "#059669",
                "locations": [
                    ("Boys Hostel Warden Office", "Ground Floor", -26.5, 1.0, -4.5),
                    ("Hostel Dining Mess", "Ground Floor", -29.5, 1.0, -9.0),
                ],
            },
            {
                "code": "GHOST",
                "name": "Girls Hostel Block",
                "building_type": "hostel",
                "description": "Secure on-campus RNSIT Girls Hostel residential building with study rooms and mess facility.",
                "pos_x": -22.5, "pos_y": 0.0, "pos_z": -23.5,
                "width": 8.0, "depth": 4.2, "height": 11.0, "floors": 3, "accent_color": "#DB2777",
                "locations": [
                    ("Girls Hostel Reception Desk", "Ground Floor", -22.5, 1.0, -21.8),
                ],
            },
        ]

        code_to_building = {}
        for bdef in building_defs:
            locs = bdef.pop("locations")
            b = CampusBuilding(**bdef, is_sample_model=False)
            db.add(b)
            db.flush()
            code_to_building[b.code] = b
            for lname, floor, lx, ly, lz in locs:
                db.add(CampusLocation(building_id=b.id, name=lname, floor_or_zone=floor, pos_x=lx, pos_y=ly, pos_z=lz))
        db.flush()

        # 5. RNSIT Campus Pathway Graph for Smart Route Finder
        node_defs = [
            ("N_GATE", "Main Entrance Gate", "GATE", 14.0, 0.3, 34.0),
            ("N_TEMPLE", "Shiva Temple Plaza", "TEMPLE", 6.0, 0.3, 30.0),
            ("N_STATUE", "Dr. R. N. Shetty Statue Circle", None, 4.0, 0.3, 12.0),
            ("N_AUDI", "Auditorium Foyer", "AUDI", 0.4, 0.3, 15.0),
            ("N_CANT", "Campus Canteen Walkway", "CANT", -7.2, 0.3, 14.2),
            ("N_LIB", "Central Library Entrance", "LIB", -14.5, 0.3, 12.8),
            ("N_MBA", "MBA Block Front Road", "MBA", 9.0, 0.3, 10.2),
            ("N_NCSE", "New CSE Block Plaza", "NCSE", -4.5, 0.3, -2.2),
            ("N_MECH", "Mech & EEE Block Walkway", "MECH", 13.5, 0.3, -5.5),
            ("N_FOUNTAIN", "Central Courtyard Fountain", None, -4.5, 0.3, -13.0),
            ("N_ADMIN", "Administrative Block & Canara Bank", "ADMIN", 5.4, 0.3, -15.5),
            ("N_CSE", "CSE / ISE / CSDS Walkway", "CSE", -13.5, 0.3, -11.5),
            ("N_ECE", "ECE Department Front", "ECE", -10.5, 0.3, -19.8),
            ("N_AIML", "Civil & AIML Walkway", "AIML", -12.8, 0.3, -7.2),
            ("N_CYB", "Cyber & Architecture Plaza", "CYB", -14.8, 0.3, 3.0),
            ("N_BHOST", "Boys Hostel Road", "BHOST", -25.0, 0.3, -4.5),
            ("N_GHOST", "Girls Hostel Gate", "GHOST", -21.0, 0.3, -20.5),
        ]

        code_to_node = {}
        node_coords = {}
        for ncode, label, bcode, nx, ny, nz in node_defs:
            bid = code_to_building[bcode].id if bcode else None
            node = PathwayNode(code=ncode, label=label, building_id=bid, pos_x=nx, pos_y=ny, pos_z=nz)
            db.add(node)
            db.flush()
            code_to_node[ncode] = node
            node_coords[ncode] = (nx, ny, nz)

        edge_pairs = [
            ("N_GATE", "N_TEMPLE"),
            ("N_GATE", "N_MBA"),
            ("N_TEMPLE", "N_STATUE"),
            ("N_TEMPLE", "N_AUDI"),
            ("N_STATUE", "N_AUDI"),
            ("N_STATUE", "N_MBA"),
            ("N_STATUE", "N_NCSE"),
            ("N_AUDI", "N_CANT"),
            ("N_CANT", "N_LIB"),
            ("N_CANT", "N_NCSE"),
            ("N_LIB", "N_CYB"),
            ("N_MBA", "N_MECH"),
            ("N_MECH", "N_ADMIN"),
            ("N_MECH", "N_NCSE"),
            ("N_NCSE", "N_FOUNTAIN"),
            ("N_NCSE", "N_AIML"),
            ("N_NCSE", "N_CYB"),
            ("N_FOUNTAIN", "N_ADMIN"),
            ("N_FOUNTAIN", "N_CSE"),
            ("N_FOUNTAIN", "N_ECE"),
            ("N_ADMIN", "N_ECE"),
            ("N_CSE", "N_AIML"),
            ("N_CSE", "N_ECE"),
            ("N_CSE", "N_GHOST"),
            ("N_AIML", "N_CYB"),
            ("N_AIML", "N_BHOST"),
            ("N_CYB", "N_BHOST"),
            ("N_BHOST", "N_GHOST"),
        ]
        for u, v in edge_pairs:
            db.add(
                PathwayEdge(
                    from_node_id=code_to_node[u].id,
                    to_node_id=code_to_node[v].id,
                    distance_meters=_dist(node_coords[u], node_coords[v]),
                    is_accessible=True,
                )
            )
    db.commit()


def seed_demo_data(db: Session) -> None:
    """Seed sample accounts and clearly marked demonstration lost/found reports on RNSIT campus."""
    ensure_core_reference_data(db)

    if not settings.SEED_DEMO_DATA:
        return

    if db.query(User).count() > 0:
        return

    student_role = db.query(Role).filter(Role.name == "student").first()
    admin_role = db.query(Role).filter(Role.name == "admin").first()

    admin_user = User(
        email="admin@campustrack.edu",
        full_name="Dr. Meera Rao (Coordinator)",
        student_id="RNSIT-STAFF-001",
        department="Student Affairs",
        phone_private="+91-90000-00001",
        password_hash=hash_password("AdminTrack@2026"),
        role_id=admin_role.id,
        good_samaritan_score=75,
    )
    student1 = User(
        email="aarav.sharma@campustrack.edu",
        full_name="Aarav Sharma",
        student_id="1RN24CS014",
        department="Computer Science",
        phone_private="+91-90000-00014",
        password_hash=hash_password("Student@2026"),
        role_id=student_role.id,
        good_samaritan_score=135,
    )
    student2 = User(
        email="ananya.nair@campustrack.edu",
        full_name="Ananya Nair",
        student_id="1RN24EC042",
        department="Electronics & Comm.",
        phone_private="+91-90000-00042",
        password_hash=hash_password("Student@2026"),
        role_id=student_role.id,
        good_samaritan_score=65,
    )
    student3 = User(
        email="rohan.patel@campustrack.edu",
        full_name="Rohan Patel",
        student_id="1RN24ME019",
        department="Mechanical Engg.",
        phone_private="+91-90000-00019",
        password_hash=hash_password("Student@2026"),
        role_id=student_role.id,
        good_samaritan_score=20,
    )
    db.add_all([admin_user, student1, student2, student3])
    db.flush()

    b_contrib = db.query(Badge).filter(Badge.slug == "community-contributor").first()
    b_helpful = db.query(Badge).filter(Badge.slug == "helpful-finder").first()
    b_hero = db.query(Badge).filter(Badge.slug == "campus-hero").first()

    for b in (b_contrib, b_helpful, b_hero):
        if b:
            db.add(UserBadge(user_id=student1.id, badge_id=b.id))
    for b in (b_contrib, b_helpful):
        if b:
            db.add(UserBadge(user_id=student2.id, badge_id=b.id))
            db.add(UserBadge(user_id=admin_user.id, badge_id=b.id))
    if b_contrib:
        db.add(UserBadge(user_id=student3.id, badge_id=b_contrib.id))

    db.add_all([
        UserContribution(user_id=student1.id, action_type="item_returned", points=50, reference_type="demo", note="Returned lost laptop charger at New CSE Block"),
        UserContribution(user_id=student1.id, action_type="found_reported", points=15, reference_type="demo", note="Reported found wallet near RNSIT Central Library"),
        UserContribution(user_id=student2.id, action_type="found_reported", points=15, reference_type="demo", note="Reported found insulated water bottle near Campus Canteen"),
    ])

    cats = {c.slug: c.id for c in db.query(ItemCategory).all()}
    bldgs = {b.code: b.id for b in db.query(CampusBuilding).all()}

    lost1 = LostReport(
        user_id=student3.id,
        reporter_name="Rohan Patel",
        reporter_contact_private="rohan.patel@campustrack.edu",
        item_name="Matte Black Leather Wallet",
        category_id=cats["wallets"],
        description="Slim black bi-fold leather wallet lost near the RNSIT Central Library reading tables.",
        identifying_marks="Contains a Namma Metro card and a small silver initial clasp inside",
        color="black",
        brand="Woodland",
        building_id=bldgs["LIB"],
        location_note="2nd Floor Quiet Reading Hall",
        incident_date="2026-12-06",
        incident_time="16:30",
        status="Potential Match",
        moderation_status="approved",
        is_demo=True,
    )
    lost2 = LostReport(
        user_id=student1.id,
        reporter_name="Aarav Sharma",
        reporter_contact_private="aarav.sharma@campustrack.edu",
        item_name="RNSIT Student ID Card with Blue Lanyard",
        category_id=cats["id-cards"],
        description="CSE 3rd semester RNSIT student ID card attached to a navy blue campus lanyard.",
        identifying_marks="USN 1RN24CS014, small sticker on back of card holder",
        color="blue",
        brand="RNSIT ID",
        building_id=bldgs["NCSE"],
        location_note="Outside CSE Skill Lab 302",
        incident_date="2026-12-06",
        incident_time="11:15",
        status="Lost",
        moderation_status="approved",
        is_demo=True,
    )
    lost3 = LostReport(
        user_id=student2.id,
        reporter_name="Ananya Nair",
        reporter_contact_private="ananya.nair@campustrack.edu",
        item_name="Silver Casio Scientific Calculator",
        category_id=cats["electronics"],
        description="Casio fx-991EX ClassWiz calculator left after VLSI lab viva session in ECE Block.",
        identifying_marks="Initials 'AN' written with silver marker on inside slide cover",
        color="silver",
        brand="Casio",
        building_id=bldgs["ECE"],
        location_note="VLSI & Embedded Systems Lab",
        incident_date="2026-12-05",
        incident_time="14:40",
        status="Lost",
        moderation_status="approved",
        is_demo=True,
    )
    lost4 = LostReport(
        user_id=None,
        reporter_name="Visitor Parent (Demo)",
        reporter_contact_private="visitor-demo@example.com",
        is_guest_report=True,
        item_name="Dark Tortoiseshell Reading Glasses",
        category_id=cats["accessories"],
        description="Reading glasses in a hard gray microfiber case misplaced near Administrative Block & Canara Bank.",
        identifying_marks="Prescription bifocal lens with slight scratch on left temple",
        color="brown",
        brand="Titan Eye+",
        building_id=bldgs["ADMIN"],
        location_note="Admissions Waiting Lounge",
        incident_date="2026-12-06",
        incident_time="10:20",
        status="Lost",
        moderation_status="approved",
        is_demo=True,
    )

    found1 = FoundReport(
        user_id=student1.id,
        finder_name="Aarav Sharma",
        finder_contact_private="aarav.sharma@campustrack.edu",
        item_name="Black Bi-Fold Leather Wallet",
        category_id=cats["wallets"],
        description="Found a slim black leather wallet near the RNSIT Central Library ground floor issue counter.",
        color="black",
        brand="Woodland",
        building_id=bldgs["LIB"],
        location_note="Library Issue & Return Counter",
        found_date="2026-12-06",
        found_time="17:10",
        status="Potential Match",
        moderation_status="approved",
        is_demo=True,
    )
    found2 = FoundReport(
        user_id=student2.id,
        finder_name="Ananya Nair",
        finder_contact_private="ananya.nair@campustrack.edu",
        item_name="Blue Insulated Steel Water Bottle",
        category_id=cats["accessories"],
        description="1-liter cobalt blue stainless steel insulated water bottle left at Campus Canteen food court.",
        color="blue",
        brand="Milton",
        building_id=bldgs["CANT"],
        location_note="Food Court Patio",
        found_date="2026-12-06",
        found_time="13:45",
        status="Found",
        moderation_status="approved",
        is_demo=True,
    )
    found3 = FoundReport(
        user_id=student1.id,
        finder_name="Aarav Sharma",
        finder_contact_private="aarav.sharma@campustrack.edu",
        item_name="White Wireless Earbuds Charging Case",
        category_id=cats["electronics"],
        description="Compact white wireless earbuds case found on bleachers beside RNSIT Basketball Court & Mech Block.",
        color="white",
        brand="OnePlus",
        building_id=bldgs["MECH"],
        location_note="Outdoor Basketball Court",
        found_date="2026-12-05",
        found_time="18:15",
        status="Found",
        moderation_status="approved",
        is_demo=True,
    )
    found4 = FoundReport(
        user_id=admin_user.id,
        finder_name="Security Cabin",
        finder_contact_private="admin@campustrack.edu",
        item_name="Honda Keychain with Two Brass Keys",
        category_id=cats["keys"],
        description="Two keys on a black silicone Honda key fob turned in at Main Entrance Gate two-wheeler parking.",
        color="black",
        brand="Honda",
        building_id=bldgs["GATE"],
        location_note="Two-Wheeler & Visitor Parking",
        found_date="2026-12-07",
        found_time="09:05",
        status="Found",
        moderation_status="approved",
        is_demo=True,
    )
    found5 = FoundReport(
        user_id=student2.id,
        finder_name="Ananya Nair",
        finder_contact_private="ananya.nair@campustrack.edu",
        item_name="Navy Zip Hoodie (Size M)",
        category_id=cats["clothing"],
        description="Clean navy cotton zip-up hoodie left in RNSIT Main Auditorium balcony row C after tech talk.",
        color="navy",
        brand="Decathlon",
        building_id=bldgs["AUDI"],
        location_note="Auditorium Balcony Seating",
        found_date="2026-12-04",
        found_time="17:50",
        status="Returned",
        moderation_status="approved",
        is_demo=True,
    )

    db.add_all([lost1, lost2, lost3, lost4, found1, found2, found3, found4, found5])
    db.flush()

    db.add(
        AIMatchRecord(
            lost_report_id=lost1.id,
            found_report_id=found1.id,
            confidence_score=0.91,
            match_type="hybrid",
            reasoning="Same item category (Wallets); Matching color (black); Reported in the same building (RNSIT Central Library)",
            matching_attributes_json='["Wallets", "black", "RNSIT Central Library", "Woodland"]',
            status="suggested",
        )
    )
    db.add(
        Notification(
            user_id=student3.id,
            title="Potential match for your Matte Black Leather Wallet",
            message="Found item 'Black Bi-Fold Leather Wallet' (91% match) was reported at RNSIT Central Library.",
            link_path=f"/reports/found/{found1.id}",
            related_lost_id=lost1.id,
            related_found_id=found1.id,
            email_sent=False,
        )
    )

    db.commit()
