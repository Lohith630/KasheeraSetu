import type {
  DatabaseState,
  DailyMilkRecord,
  Doctor,
  Farmer,
  MilkTaker,
  PricingRule,
  Recommendation,
} from './types.ts';

export interface KarnatakaDistrict {
  code: string;
  name_en: string;
  name_kn: string;
}

export const KARNATAKA_DISTRICTS: KarnatakaDistrict[] = [
  { code: '01', name_en: 'Bengaluru Urban', name_kn: 'ಬೆಂಗಳೂರು ನಗರ' },
  { code: '02', name_en: 'Bengaluru Rural', name_kn: 'ಬೆಂಗಳೂರು ಗ್ರಾಮಾಂತರ' },
  { code: '03', name_en: 'Ramanagara', name_kn: 'ರಾಮನಗರ' },
  { code: '04', name_en: 'Kolar', name_kn: 'ಕೋಲಾರ' },
  { code: '05', name_en: 'Chikkaballapur', name_kn: 'ಚಿಕ್ಕಬಳ್ಳಾಪುರ' },
  { code: '06', name_en: 'Mysuru', name_kn: 'ಮೈಸೂರು' },
  { code: '07', name_en: 'Chamarajanagar', name_kn: 'ಚಾಮರಾಜನಗರ' },
  { code: '08', name_en: 'Kodagu', name_kn: 'ಕೊಡಗು' },
  { code: '09', name_en: 'Dakshina Kannada', name_kn: 'ದಕ್ಷಿಣ ಕನ್ನಡ' },
  { code: '10', name_en: 'Udupi', name_kn: 'ಉಡುಪಿ' },
  { code: '11', name_en: 'Chikkamagaluru', name_kn: 'ಚಿಕ್ಕಮಗಳೂರು' },
  { code: '12', name_en: 'Shivamogga', name_kn: 'ಶಿವಮೊಗ್ಗ' },
  { code: '13', name_en: 'Davanagere', name_kn: 'ದಾವಣಗೆರೆ' },
  { code: '14', name_en: 'Ballari', name_kn: 'ಬಳ್ಳಾರಿ' },
  { code: '15', name_en: 'Vijayanagara', name_kn: 'ವಿಜಯನಗರ' },
  { code: '16', name_en: 'Chitradurga', name_kn: 'ಚಿತ್ರದುರ್ಗ' },
  { code: '17', name_en: 'Koppal', name_kn: 'ಕೊಪ್ಪಳ' },
  { code: '18', name_en: 'Hassan', name_kn: 'ಹಾಸನ' },
  { code: '19', name_en: 'Belagavi', name_kn: 'ಬೆಳಗಾವಿ' },
  { code: '20', name_en: 'Bagalkot', name_kn: 'ಬಾಗಲಕೋಟೆ' },
  { code: '21', name_en: 'Vijayapura', name_kn: 'ವಿಜಯಪುರ' },
  { code: '22', name_en: 'Mandya', name_kn: 'ಮಂಡ್ಯ' },
  { code: '23', name_en: 'Dharwad', name_kn: 'ಧಾರವಾಡ' },
  { code: '24', name_en: 'Gadag', name_kn: 'ಗದಗ' },
  { code: '25', name_en: 'Haveri', name_kn: 'ಹಾವೇರಿ' },
  { code: '26', name_en: 'Uttara Kannada', name_kn: 'ಉತ್ತರ ಕನ್ನಡ' },
  { code: '27', name_en: 'Kalaburagi', name_kn: 'ಕಲಬುರಗಿ' },
  { code: '28', name_en: 'Bidar', name_kn: 'ಬೀದರ್' },
  { code: '29', name_en: 'Tumakuru', name_kn: 'ತುಮಕೂರು' },
  { code: '30', name_en: 'Raichur', name_kn: 'ರಾಯಚೂರು' },
  { code: '31', name_en: 'Yadgir', name_kn: 'ಯಾದಗಿರಿ' },
];

export const DEFAULT_PRICING_RULE: PricingRule = {
  rule_id: 'RULE-2026-11',
  version: 1,
  base_rate: 42.0,
  fat_rate: 3.5,
  snf_rate: 2.5,
  incentive_amount: 5.0,
  min_fat: 3.5,
  min_snf: 8.5,
  min_fat_normal: 2.5,
  max_fat_normal: 9.5,
  min_snf_normal: 7.0,
  max_snf_normal: 10.5,
  effective_date: '2026-11-01',
  is_active: true,
  notes:
    'Karnataka KMF benchmark: ₹42/L base rate + ₹5/L State Milk Incentive = ₹47/L at 3.5% FAT & 8.5% SNF',
};

export function calculateMilkPricing(
  litres: number,
  fat: number,
  snf: number,
  rule: PricingRule
) {
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const fatDiff = fat - rule.min_fat;
  const snfDiff = snf - rule.min_snf;
  const fatBonusPerLitre = round2(fatDiff * rule.fat_rate);
  const snfBonusPerLitre = round2(snfDiff * rule.snf_rate);
  const pricePerLitre = Math.max(20, round2(rule.base_rate + fatBonusPerLitre + snfBonusPerLitre));
  const baseAmount = round2(litres * rule.base_rate);
  const fatBonus = round2(litres * fatBonusPerLitre);
  const snfBonus = round2(litres * snfBonusPerLitre);
  const totalPrice = round2(litres * pricePerLitre);
  const totalIncentive = round2(litres * rule.incentive_amount);
  const finalPayment = round2(totalPrice + totalIncentive);

  const reasons: string[] = [];
  if (fat < rule.min_fat_normal || fat > rule.max_fat_normal) {
    reasons.push(`FAT ${fat.toFixed(1)}% outside normal range (${rule.min_fat_normal}–${rule.max_fat_normal}%)`);
  }
  if (snf < rule.min_snf_normal || snf > rule.max_snf_normal) {
    reasons.push(`SNF ${snf.toFixed(1)}% outside normal range (${rule.min_snf_normal}–${rule.max_snf_normal}%)`);
  }

  return {
    price_per_litre: pricePerLitre,
    base_amount: baseAmount,
    fat_bonus: fatBonus,
    snf_bonus: snfBonus,
    incentive_per_litre: rule.incentive_amount,
    total_incentive: totalIncentive,
    total_price: totalPrice,
    final_payment: finalPayment,
    is_flagged: reasons.length > 0,
    flag_reason: reasons.join('; '),
  };
}

export function buildSeedDatabase(): DatabaseState {
  const farmers: Farmer[] = [
    {
      farmer_id: '16-577501-000123',
      full_name: 'Ramesh Gowda',
      phone_number: '9845012345',
      village: 'Holalkere Road',
      district: 'Chitradurga',
      district_code: '16',
      pin_code: '577501',
      serial_number: 123,
      cattle_count: 3,
      buffalo_count: 1,
      preferred_language: 'en',
      profile_photo: '',
      password_hash: '',
      registration_date: '2026-03-14T08:30:00.000Z',
      status: 'active',
    },
    {
      farmer_id: '22-571401-000042',
      full_name: 'Lakshmi Devi',
      phone_number: '9900112233',
      village: 'Shivapura',
      district: 'Mandya',
      district_code: '22',
      pin_code: '571401',
      serial_number: 42,
      cattle_count: 4,
      buffalo_count: 2,
      preferred_language: 'kn',
      profile_photo: '',
      password_hash: '',
      registration_date: '2026-04-02T07:15:00.000Z',
      status: 'active',
    },
    {
      farmer_id: '18-573201-000019',
      full_name: 'Basavarajappa K',
      phone_number: '9741098765',
      village: 'Shantigrama',
      district: 'Hassan',
      district_code: '18',
      pin_code: '573201',
      serial_number: 19,
      cattle_count: 2,
      buffalo_count: 2,
      preferred_language: 'en',
      profile_photo: '',
      password_hash: '',
      registration_date: '2026-05-11T09:00:00.000Z',
      status: 'active',
    },
    {
      farmer_id: '29-572101-000088',
      full_name: 'Shobha Rani M',
      phone_number: '9448076543',
      village: 'Kyathasandra',
      district: 'Tumakuru',
      district_code: '29',
      pin_code: '572101',
      serial_number: 88,
      cattle_count: 3,
      buffalo_count: 0,
      preferred_language: 'kn',
      profile_photo: '',
      password_hash: '',
      registration_date: '2026-06-19T10:00:00.000Z',
      status: 'active',
    },
  ];

  const milk_takers: MilkTaker[] = [
    {
      milk_taker_id: 'MT-CTA-01',
      linked_farmer_id: '16-577501-000123',
      name: 'Ramesh Gowda',
      village: 'Holalkere Road',
      phone_number: '9845012345',
      assigned_center: 'Chitradurga Dairy Cooperative MPCS #12',
      password_hash: '',
      active_session_count: 0,
      status: 'active',
      created_at: '2026-03-15T06:00:00.000Z',
    },
    {
      milk_taker_id: 'MT-MDY-01',
      linked_farmer_id: '22-571401-000042',
      name: 'Lakshmi Devi',
      village: 'Shivapura',
      phone_number: '9900112233',
      assigned_center: 'Mandya Shivapura MPCS #04',
      password_hash: '',
      active_session_count: 0,
      status: 'active',
      created_at: '2026-04-03T06:00:00.000Z',
    },
  ];

  const doctors: Doctor[] = [
    {
      doctor_id: 'DOC-CTA-01',
      name: 'Dr. Nagaraj Kulkarni, MVSc',
      specialization: 'Bovine Reproduction & Mastitis Care',
      clinic_area: 'Taluk Veterinary Hospital',
      village: 'Holalkere Road',
      district: 'Chitradurga',
      phone_number: '9448123401',
      availability_timing: '8:30 AM – 6:30 PM (Mon–Sat) · Emergency On-Call',
      services_offered: ['Artificial Insemination', 'Mastitis Treatment', 'FMD Vaccination', 'Calving Support'],
      is_active: true,
    },
    {
      doctor_id: 'DOC-CTA-02',
      name: 'Dr. Kavitha S, BVSc',
      specialization: 'Dairy Nutrition & Preventive Health',
      clinic_area: 'KMF Mobile Veterinary Unit',
      village: 'Turuvanur',
      district: 'Chitradurga',
      phone_number: '9845221109',
      availability_timing: '9:00 AM – 5:00 PM (Daily)',
      services_offered: ['Mineral Deficiency Check', 'Deworming', 'Tick & Fever Care'],
      is_active: true,
    },
    {
      doctor_id: 'DOC-MDY-01',
      name: 'Dr. Mahesh Gowda, MVSc',
      specialization: 'Dairy Herd Health & Surgery',
      clinic_area: 'Mandya Milk Union Vet Clinic',
      village: 'Shivapura',
      district: 'Mandya',
      phone_number: '9900445512',
      availability_timing: '7:30 AM – 7:00 PM (Daily)',
      services_offered: ['Milk Fever Emergency', 'Udder Health', 'AI & Pregnancy Diagnosis'],
      is_active: true,
    },
    {
      doctor_id: 'DOC-HSN-01',
      name: 'Dr. Pradeep Hegde, BVSc',
      specialization: 'Large Animal Medicine',
      clinic_area: 'Shantigrama Veterinary Dispensary',
      village: 'Shantigrama',
      district: 'Hassan',
      phone_number: '9740883321',
      availability_timing: '9:00 AM – 4:30 PM (Mon–Sat)',
      services_offered: ['Vaccination Camp', 'Ruminal Acidosis', 'Foot & Mouth Care'],
      is_active: true,
    },
    {
      doctor_id: 'DOC-TMK-01',
      name: 'Dr. Anitha Rao, MVSc',
      specialization: 'Buffalo & Crossbred Dairy Care',
      clinic_area: 'Tumakuru District Poly-Clinic',
      village: 'Kyathasandra',
      district: 'Tumakuru',
      phone_number: '9449772200',
      availability_timing: '8:00 AM – 6:00 PM (Mon–Sat)',
      services_offered: ['Lactation Optimization', 'Ketosis & Milk Fever', 'Brucellosis Screening'],
      is_active: true,
    },
  ];

  const recommendations: Recommendation[] = [
    {
      recommendation_id: 'REC-01',
      category: 'nutrition',
      title_en: 'Balanced Green Fodder & Mineral Mixture for Higher FAT & SNF',
      title_kn: 'ಹೆಚ್ಚು ಕೊಬ್ಬು (FAT) ಮತ್ತು SNF ಗಾಗಿ ಸಮತೋಲಿತ ಹಸಿರು ಮೇವು ಮತ್ತು ಖನಿಜ ಮಿಶ್ರಣ',
      description_en:
        'Provide 20–25 kg chopped green fodder (Napier/maize) paired with 4–5 kg dry straw, bypass-fat concentrate per litre yield, and 50g daily chelated mineral mixture with clean ad-libitum drinking water. Avoid sudden feed changes which drop SNF.',
      description_kn:
        'ಪ್ರತಿದಿನ 20–25 ಕೆಜಿ ಕತ್ತರಿಸಿದ ಹಸಿರು ಮೇವು (ನೇಪಿಯರ್/ಮೆಕ್ಕೆಜೋಳ), 4–5 ಕೆಜಿ ಒಣ ಹುಲ್ಲು, ಹಾಲಿನ ಇಳುವರಿಗೆ ಅನುಗುಣವಾಗಿ ಪಶು ಆಹಾರ ಮತ್ತು 50 ಗ್ರಾಂ ಖನಿಜ ಮಿಶ್ರಣದೊಂದಿಗೆ ಶುದ್ಧ ಕುಡಿಯುವ ನೀರು ನೀಡಿ. ಆಹಾರದಲ್ಲಿ ದಿಢೀರ್ ಬದಲಾವಣೆ SNF ಕಡಿಮೆ ಮಾಡುತ್ತದೆ.',
      image_key: 'nutrition',
      effective_date: '2026-11-01',
      is_active: true,
    },
    {
      recommendation_id: 'REC-02',
      category: 'health',
      title_en: 'Clean Milking Hygiene, Dry Bedding & Summer Heat-Stress Care',
      title_kn: 'ಶುದ್ಧ ಹಾಲು ಕರೆಯುವ ಕ್ರಮ, ಒಣ ಹಾಸಿಗೆ ಮತ್ತು ಬೇಸಿಗೆ ಶಾಖ ನಿಯಂತ್ರಣ',
      description_en:
        'Wash udder with clean lukewarm water and wipe dry before milking; maintain fixed 12-hour morning/evening intervals. Keep shed floor dry to prevent mastitis, provide shade and cool drinking water in summer. Consult a veterinarian immediately if milk becomes watery, clotted, or drops suddenly.',
      description_kn:
        'ಹಾಲು ಕರೆಯುವ ಮುನ್ನ ಕೆಚ್ಚಲನ್ನು ಶುದ್ಧ ಉಗುರುಬೆಚ್ಚಗಿನ ನೀರಿನಿಂದ ತೊಳೆದು ಒರೆಸಿ. ಬೆಳಿಗ್ಗೆ ಮತ್ತು ಸಂಜೆ ನಿಗದಿತ 12 ಗಂಟೆಗಳ ಅಂತರದಲ್ಲಿ ಕರೆಯಿರಿ. ಶೆಡ್ ನೆಲ ಒಣಗಿರಲಿ ಹಾಗೂ ಬೇಸಿಗೆಯಲ್ಲಿ ತಂಪು ನೀರು-ನೆರಳು ನೀಡಿ. ಹಾಲು ತೆಳುವಾದರೆ ಅಥವಾ ದಿಢೀರ್ ಇಳುವರಿ ಕುಸಿದರೆ ತಕ್ಷಣ ಪಶುವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ.',
      image_key: 'health',
      effective_date: '2026-11-01',
      is_active: true,
    },
    {
      recommendation_id: 'REC-03',
      category: 'vaccination',
      title_en: 'Free Government FMD, HS, BQ & Brucellosis Vaccination Drives',
      title_kn: 'ಉಚಿತ ಸರ್ಕಾರಿ ಕಾಲುಬಾಯಿ ಜ್ವರ (FMD), HS, BQ ಮತ್ತು ಬ್ರೂಸೆಲ್ಲೋಸಿಸ್ ಲಸಿಕೆ ಅಭಿಯಾನ',
      description_en:
        'Under Karnataka Dept. of Animal Husbandry & Veterinary Services and NADCP, bi-annual Foot-and-Mouth Disease (FMD) and female calf Brucellosis vaccinations are provided free at village camps. Keep ear-tag (Pashu Aadhaar) numbers updated.',
      description_kn:
        'ಕರ್ನಾಟಕ ಪಶುಪಾಲನಾ ಮತ್ತು ಪಶುವೈದ್ಯಕೀಯ ಸೇವಾ ಇಲಾಖೆ ಹಾಗೂ NADCP ಅಡಿಯಲ್ಲಿ ಪ್ರತಿ 6 ತಿಂಗಳಿಗೊಮ್ಮೆ ಕಾಲುಬಾಯಿ ಜ್ವರ (FMD) ಮತ್ತು ಕರುಗಳಿಗೆ ಬ್ರೂಸೆಲ್ಲೋಸಿಸ್ ಲಸಿಕೆಯನ್ನು ಗ್ರಾಮ ಶಿಬಿರಗಳಲ್ಲಿ ಉಚಿತವಾಗಿ ನೀಡಲಾಗುತ್ತದೆ.',
      image_key: 'vet',
      effective_date: '2026-11-01',
      is_active: true,
    },
    {
      recommendation_id: 'REC-04',
      category: 'scheme',
      title_en: 'Karnataka Pashu Bhagya, KMF ₹5/L Incentive & 1962 Mobile Vet Helpline',
      title_kn: 'ಕರ್ನಾಟಕ ಪಶು ಭಾಗ್ಯ ಯೋಜನೆ, ₹5/ಲೀ ಪ್ರೋತ್ಸಾಹಧನ ಮತ್ತು 1962 ಸಂಚಾರಿ ಪಶು ಚಿಕಿತ್ಸೆ',
      description_en:
        'Dial 1962 toll-free anytime for emergency Mobile Veterinary Units (MVU) at your doorstep. Eligible dairy farmers can apply for Pashu Bhagya livestock unit subsidies, cattle insurance coverage, and the ₹5/litre Karnataka State Milk Incentive credited to Aadhaar-linked bank accounts.',
      description_kn:
        'ತುರ್ತು ಪಶು ಚಿಕಿತ್ಸೆಗೆ ಯಾವುದೇ ಸಮಯದಲ್ಲಿ ಟೋಲ್-ಫ್ರೀ 1962 ಕ್ಕೆ ಕರೆ ಮಾಡಿ ಸಂಚಾರಿ ಪಶು ಚಿಕಿತ್ಸಾ ವಾಹನ ಪಡೆಯಿರಿ. ಪಶು ಭಾಗ್ಯ ಸಬ್ಸಿಡಿ, ಜಾನುವಾರು ವಿಮೆ ಮತ್ತು ಲೀಟರ್‌ಗೆ ₹5 ರಾಜ್ಯ ಪ್ರೋತ್ಸಾಹಧನದ ಪ್ರಯೋಜನ ಪಡೆಯಿರಿ.',
      image_key: 'scheme',
      effective_date: '2026-11-01',
      is_active: true,
    },
  ];

  // Generate 6 months of realistic daily milk records (July 2026 -> Dec 2026)
  // Current reference date: 2026-12-06
  const records: DailyMilkRecord[] = [];
  const months = [
    { year: 2026, month: 7, days: 22 },
    { year: 2026, month: 8, days: 24 },
    { year: 2026, month: 9, days: 25 },
    { year: 2026, month: 10, days: 26 },
    { year: 2026, month: 11, days: 27 },
    { year: 2026, month: 12, days: 6 },
  ];

  let recSeq = 1;
  for (const farmer of farmers) {
    const takerId = farmer.district_code === '22' ? 'MT-MDY-01' : 'MT-CTA-01';
    for (const m of months) {
      for (let d = 1; d <= m.days; d++) {
        const dayStr = `${m.year}-${String(m.month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const baseLitre = farmer.farmer_id === '16-577501-000123' ? 7.2 : 6.0;
        const shifts: Array<'morning' | 'evening'> = d % 3 === 0 ? ['morning'] : ['morning', 'evening'];
        for (const shift of shifts) {
          const wave = ((d * 7 + m.month * 3) % 11) - 5;
          const litres = Math.round((baseLitre + (shift === 'morning' ? 1.4 : -0.6) + wave * 0.18) * 10) / 10;
          const fat = Math.round((3.7 + (m.month - 7) * 0.06 + (shift === 'evening' ? 0.2 : 0) + (wave % 3) * 0.1) * 10) / 10;
          const snf = Math.round((8.5 + (m.month - 7) * 0.03 + (wave % 2) * 0.1) * 10) / 10;

          // Before Nov 2026, use pre-revision ₹35/L reference for authentic historical progression; from Nov 2026 use ₹42/L rule
          const historicalRule: PricingRule =
            m.month < 11
              ? { ...DEFAULT_PRICING_RULE, version: 0, base_rate: 35.0, rule_id: 'RULE-2026-01' }
              : DEFAULT_PRICING_RULE;

          const calc = calculateMilkPricing(litres, fat, snf, historicalRule);
          records.push({
            record_id: `REC-${String(recSeq++).padStart(5, '0')}`,
            farmer_id: farmer.farmer_id,
            milk_taker_id: takerId,
            date: dayStr,
            shift,
            litres,
            fat,
            snf,
            ...calc,
            pricing_rule_version: historicalRule.version,
            remarks: shift === 'morning' ? 'Clean morning delivery' : 'Evening collection',
            created_by: takerId,
            created_at: `${dayStr}T${shift === 'morning' ? '06:45:00' : '18:30:00'}.000Z`,
            updated_at: `${dayStr}T${shift === 'morning' ? '06:45:00' : '18:30:00'}.000Z`,
          });
        }
      }
    }
  }

  return {
    farmers,
    milk_takers,
    milk_sessions: [],
    pricing_rules: [DEFAULT_PRICING_RULE],
    daily_milk_records: records,
    monthly_milk_summaries: [],
    doctors,
    recommendations,
    audit_logs: [
      {
        log_id: 'AUD-0001',
        actor_id: 'system',
        actor_role: 'system',
        action: 'PRICING_RULE_INITIALIZED',
        entity_type: 'pricing_rule',
        entity_id: 'RULE-2026-11',
        details: 'Initialized Karnataka Nov 2026 KMF benchmark rate ₹42/L + ₹5/L incentive.',
        created_at: '2026-11-01T00:00:00.000Z',
      },
    ],
    app_settings: {
      max_milk_taker_sessions: 2,
      session_overflow_policy: 'logout_oldest',
      allow_duplicate_correction_with_permission: false,
      admin_password_hash: '',
    },
  };
}
