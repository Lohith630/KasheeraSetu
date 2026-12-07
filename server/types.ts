export type LanguageCode = 'en' | 'kn';
export type UserRole = 'farmer' | 'milk_taker' | 'admin';
export type ShiftType = 'morning' | 'evening';
export type AccountStatus = 'active' | 'inactive';
export type SessionOverflowPolicy = 'logout_oldest' | 'block_new';
export type RecommendationCategory = 'health' | 'nutrition' | 'vaccination' | 'scheme';

export interface Farmer {
  farmer_id: string;
  full_name: string;
  phone_number: string;
  village: string;
  district: string;
  district_code: string;
  pin_code: string;
  serial_number: number;
  cattle_count: number;
  buffalo_count: number;
  preferred_language: LanguageCode;
  profile_photo: string;
  password_hash: string;
  registration_date: string;
  status: AccountStatus;
}

export interface MilkTaker {
  milk_taker_id: string;
  linked_farmer_id: string;
  name: string;
  village: string;
  phone_number: string;
  assigned_center: string;
  password_hash: string;
  active_session_count: number;
  status: AccountStatus;
  created_at: string;
}

export interface ActiveSession {
  session_id: string;
  user_id: string;
  role: UserRole;
  device_info: string;
  created_at: string;
  last_active_at: string;
  revoked: boolean;
}

export interface PricingRule {
  rule_id: string;
  version: number;
  base_rate: number;
  fat_rate: number;
  snf_rate: number;
  incentive_amount: number;
  min_fat: number;
  min_snf: number;
  min_fat_normal: number;
  max_fat_normal: number;
  min_snf_normal: number;
  max_snf_normal: number;
  effective_date: string;
  is_active: boolean;
  notes: string;
}

export interface DailyMilkRecord {
  record_id: string;
  farmer_id: string;
  milk_taker_id: string;
  date: string;
  shift: ShiftType;
  litres: number;
  fat: number;
  snf: number;
  price_per_litre: number;
  base_amount: number;
  fat_bonus: number;
  snf_bonus: number;
  incentive_per_litre: number;
  total_incentive: number;
  total_price: number;
  final_payment: number;
  pricing_rule_version: number;
  is_flagged: boolean;
  flag_reason: string;
  remarks: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface MonthlyMilkSummary {
  summary_id: string;
  farmer_id: string;
  month_year: string;
  total_litres: number;
  avg_fat: number;
  avg_snf: number;
  total_payment: number;
  collection_days: number;
  best_day_date: string;
  best_day_litres: number;
  graph_data: {
    morning_litres: number;
    evening_litres: number;
    records_count: number;
  };
  refreshed_at: string;
}

export interface Doctor {
  doctor_id: string;
  name: string;
  specialization: string;
  clinic_area: string;
  village: string;
  district: string;
  phone_number: string;
  availability_timing: string;
  services_offered: string[];
  is_active: boolean;
}

export interface Recommendation {
  recommendation_id: string;
  category: RecommendationCategory;
  title_en: string;
  title_kn: string;
  description_en: string;
  description_kn: string;
  image_key: string;
  effective_date: string;
  is_active: boolean;
}

export interface AuditLog {
  log_id: string;
  actor_id: string;
  actor_role: UserRole | 'system';
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  created_at: string;
}

export interface AppSettings {
  max_milk_taker_sessions: number;
  session_overflow_policy: SessionOverflowPolicy;
  allow_duplicate_correction_with_permission: boolean;
  admin_password_hash: string;
}

export interface DatabaseState {
  farmers: Farmer[];
  milk_takers: MilkTaker[];
  milk_sessions: ActiveSession[];
  pricing_rules: PricingRule[];
  daily_milk_records: DailyMilkRecord[];
  monthly_milk_summaries: MonthlyMilkSummary[];
  doctors: Doctor[];
  recommendations: Recommendation[];
  audit_logs: AuditLog[];
  app_settings: AppSettings;
}
