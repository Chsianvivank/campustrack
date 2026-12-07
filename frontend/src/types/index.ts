export type UserRole = 'student' | 'admin' | 'guest';

export interface UserProfile {
  id: number;
  full_name: string;
  email: string;
  student_id?: string | null;
  department?: string | null;
  phone_private?: string | null;
  role: UserRole;
  is_active: boolean;
  good_samaritan_score: number;
  badges: string[];
  created_at: string;
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  icon: string;
  description: string;
}

export interface CampusLocation {
  id: number;
  building_id: number;
  name: string;
  floor_or_zone: string;
  pos_x: number;
  pos_y: number;
  pos_z: number;
}

export interface CampusBuilding {
  id: number;
  code: string;
  name: string;
  building_type: string;
  description: string;
  pos_x: number;
  pos_y: number;
  pos_z: number;
  width: number;
  depth: number;
  height: number;
  floors: number;
  accent_color: string;
  is_sample_model: boolean;
  lost_count: number;
  found_count: number;
  match_count: number;
  locations: CampusLocation[];
}

export interface PathwayNode {
  id: number;
  code: string;
  label: string;
  building_id?: number | null;
  pos_x: number;
  pos_y: number;
  pos_z: number;
}

export interface PathwayEdge {
  id: number;
  from_node_id: number;
  to_node_id: number;
  distance_meters: number;
}

export interface RouteResponse {
  start_label: string;
  end_label: string;
  total_distance_meters: number;
  estimated_walk_minutes: number;
  is_approximate: boolean;
  disclaimer: string;
  path: {
    node_id: number;
    code: string;
    label: string;
    pos_x: number;
    pos_y: number;
    pos_z: number;
  }[];
}

export interface ReportItem {
  id: number;
  report_type: 'lost' | 'found';
  item_name: string;
  category_id: number;
  category_name: string;
  category_slug: string;
  description: string;
  identifying_marks_hint: string;
  color: string;
  brand: string;
  building_id: number;
  building_code: string;
  building_name: string;
  location_id?: number | null;
  location_name?: string | null;
  location_note: string;
  incident_date: string;
  incident_time: string;
  image_url?: string | null;
  status: 'Lost' | 'Found' | 'Potential Match' | 'Under Verification' | 'Returned' | 'Closed';
  moderation_status: 'approved' | 'pending' | 'rejected';
  reporter_display: string;
  is_guest_report: boolean;
  is_demo: boolean;
  is_flagged: boolean;
  can_manage: boolean;
  created_at: string;
}

export interface DuplicateCandidate {
  id: number;
  report_type: 'lost' | 'found';
  item_name: string;
  category_name: string;
  building_name: string;
  incident_date: string;
  similarity_score: number;
  reason: string;
  image_url?: string | null;
}

export interface SearchHit {
  report: ReportItem;
  relevance_score: number;
  match_reason: string;
}

export interface SmartSearchResponse {
  ai_mode: 'gemini' | 'rule_based_fallback';
  parsed_intent: Record<string, unknown>;
  summary: string;
  results: SearchHit[];
}

export interface VisualMatchResponse {
  ai_mode: 'gemini_vision' | 'metadata_fallback';
  disclaimer: string;
  extracted_attributes: Record<string, unknown>;
  matches: {
    report: ReportItem;
    confidence_score: number;
    match_reasons: string[];
  }[];
}

export interface AssistantResponse {
  detected_language: 'en' | 'hi' | 'kn';
  reply: string;
  suggested_action?: 'report_lost' | 'report_found' | 'explore_map' | 'search_results' | 'route' | null;
  matching_reports: SearchHit[];
  ai_mode: 'gemini' | 'rule_based_fallback';
}

export interface ClaimRecord {
  id: number;
  found_report_id: number;
  found_item_name: string;
  status: 'Claim submitted' | 'Under review' | 'Approved' | 'Rejected' | 'Returned';
  ai_similarity_hint: string;
  reviewer_notes: string;
  created_at: string;
  updated_at: string;
  claimant_name?: string;
  claimant_contact_private?: string;
  distinctive_marks?: string;
  hidden_details?: string;
  purchase_details?: string;
  evidence_note?: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  link_path: string;
  related_lost_id?: number | null;
  related_found_id?: number | null;
  is_read: boolean;
  email_sent: boolean;
  created_at: string;
}

export interface LeaderboardEntry {
  rank: number;
  display_name: string;
  department?: string | null;
  score: number;
  badges: string[];
}

export interface AnalyticsData {
  total_reports: number;
  lost_reports: number;
  found_reports: number;
  returned_items: number;
  potential_matches: number;
  confirmed_matches: number;
  pending_moderation: number;
  active_claims: number;
  by_building: { building_id: number; code: string; name: string; lost: number; found: number; total: number }[];
  by_category: { category_id: number; name: string; lost: number; found: number; total: number }[];
  demo_records_included: number;
}
