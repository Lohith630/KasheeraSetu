import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  buildSeedDatabase,
  calculateMilkPricing,
  DEFAULT_PRICING_RULE,
  KARNATAKA_DISTRICTS,
} from './seedData.ts';
import type {
  ActiveSession,
  AuditLog,
  DailyMilkRecord,
  DatabaseState,
  Doctor,
  Farmer,
  MilkTaker,
  MonthlyMilkSummary,
  PricingRule,
  Recommendation,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'ksheerasetu-db.json');

let state: DatabaseState = buildSeedDatabase();
let supabaseClient: SupabaseClient | null = null;
let supabaseReady = false;
let supabaseStatusMessage = 'Using server-side persistent storage (configure SUPABASE_URL & SUPABASE_SECRET_KEY in Secrets to connect Supabase).';
let supabaseKeyKind: 'none' | 'secret' | 'publishable' | 'service_role_jwt' | 'anon_jwt' | 'unknown' = 'none';
let supabaseLastErrorCode = '';

function cleanEnvValue(value?: string): string {
  const trimmed = (value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function detectSupabaseKeyKind(
  key: string
): 'none' | 'secret' | 'publishable' | 'service_role_jwt' | 'anon_jwt' | 'unknown' {
  if (!key) return 'none';
  if (key.startsWith('sb_secret_')) return 'secret';
  if (key.startsWith('sb_publishable_')) return 'publishable';
  if (key.startsWith('eyJ')) {
    try {
      const parts = key.split('.');
      if (parts.length === 3) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
          role?: string;
        };
        if (payload.role === 'service_role') return 'service_role_jwt';
        if (payload.role === 'anon') return 'anon_jwt';
      }
    } catch {
      return 'unknown';
    }
  }
  return 'unknown';
}

export function getStorageInfo() {
  const url = cleanEnvValue(process.env.SUPABASE_URL);
  const key = cleanEnvValue(process.env.SUPABASE_SECRET_KEY);
  const keyKind = detectSupabaseKeyKind(key);
  return {
    storageMode: supabaseReady ? 'supabase' : 'server-persistent',
    supabaseConfigured: Boolean(url && key),
    supabaseReady,
    supabaseKeyKind: keyKind,
    supabaseErrorCode: supabaseLastErrorCode || undefined,
    message: supabaseStatusMessage,
  };
}

export function recomputeAllMonthlySummaries(targetFarmerId?: string) {
  const farmerIds = targetFarmerId
    ? [targetFarmerId]
    : Array.from(new Set(state.daily_milk_records.map((r) => r.farmer_id)));

  const otherSummaries = targetFarmerId
    ? state.monthly_milk_summaries.filter((s) => s.farmer_id !== targetFarmerId)
    : [];

  const computed: MonthlyMilkSummary[] = [];

  for (const farmerId of farmerIds) {
    const records = state.daily_milk_records.filter((r) => r.farmer_id === farmerId);
    const byMonth = new Map<string, DailyMilkRecord[]>();
    for (const r of records) {
      const ym = r.date.slice(0, 7);
      const list = byMonth.get(ym) || [];
      list.push(r);
      byMonth.set(ym, list);
    }

    for (const [monthYear, monthRecords] of byMonth.entries()) {
      let totalLitres = 0;
      let weightedFat = 0;
      let weightedSnf = 0;
      let totalPayment = 0;
      let morningLitres = 0;
      let eveningLitres = 0;
      const dayTotals = new Map<string, number>();

      for (const r of monthRecords) {
        totalLitres += r.litres;
        weightedFat += r.fat * r.litres;
        weightedSnf += r.snf * r.litres;
        totalPayment += r.final_payment;
        if (r.shift === 'morning') morningLitres += r.litres;
        else eveningLitres += r.litres;
        dayTotals.set(r.date, (dayTotals.get(r.date) || 0) + r.litres);
      }

      let bestDayDate = '';
      let bestDayLitres = 0;
      for (const [d, qty] of dayTotals.entries()) {
        if (qty > bestDayLitres) {
          bestDayLitres = Math.round(qty * 100) / 100;
          bestDayDate = d;
        }
      }

      const round2 = (n: number) => Math.round(n * 100) / 100;
      computed.push({
        summary_id: `SUM-${farmerId}-${monthYear}`,
        farmer_id: farmerId,
        month_year: monthYear,
        total_litres: round2(totalLitres),
        avg_fat: totalLitres > 0 ? round2(weightedFat / totalLitres) : 0,
        avg_snf: totalLitres > 0 ? round2(weightedSnf / totalLitres) : 0,
        total_payment: round2(totalPayment),
        collection_days: dayTotals.size,
        best_day_date: bestDayDate,
        best_day_litres: bestDayLitres,
        graph_data: {
          morning_litres: round2(morningLitres),
          evening_litres: round2(eveningLitres),
          records_count: monthRecords.length,
        },
        refreshed_at: new Date().toISOString(),
      });
    }
  }

  state.monthly_milk_summaries = [...otherSummaries, ...computed].sort((a, b) =>
    b.month_year.localeCompare(a.month_year)
  );
}

function saveLocalDisk() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.error('Failed to persist local database:', err);
  }
}

export async function initDatabase(): Promise<void> {
  // 1. Load local persistent file if present
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      if (parsed && Array.isArray(parsed.farmers) && parsed.farmers.length > 0) {
        state = {
          ...buildSeedDatabase(),
          ...parsed,
          app_settings: {
            ...buildSeedDatabase().app_settings,
            ...(parsed.app_settings || {}),
          },
        };
      }
    } catch {
      state = buildSeedDatabase();
    }
  }
  recomputeAllMonthlySummaries();
  saveLocalDisk();

  // 2. Check Supabase if credentials exist in process.env
  const supabaseUrl = cleanEnvValue(process.env.SUPABASE_URL);
  const supabaseKey = cleanEnvValue(process.env.SUPABASE_SECRET_KEY);
  supabaseKeyKind = detectSupabaseKeyKind(supabaseKey);

  if (supabaseUrl && supabaseKey) {
    if (supabaseKeyKind === 'publishable' || supabaseKeyKind === 'anon_jwt') {
      supabaseReady = false;
      supabaseLastErrorCode = 'WRONG_KEY_TYPE';
      supabaseStatusMessage =
        'SUPABASE_SECRET_KEY is set to a Publishable/Anon key. Replace it in Secrets with your Supabase Secret key (sb_secret_... or service_role) to allow backend database writes.';
      return;
    }

    try {
      supabaseClient = createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false },
      });
      const FARMER_COLUMNS =
        'farmer_id,full_name,phone_number,village,district,district_code,pin_code,serial_number,cattle_count,buffalo_count,preferred_language,profile_photo,password_hash,registration_date,status';
      const { data: existingFarmers, error } = await supabaseClient
        .from('farmers')
        .select(FARMER_COLUMNS)
        .limit(500);

      if (error) {
        supabaseReady = false;
        supabaseLastErrorCode = error.code || '';
        const msgLower = error.message.toLowerCase();
        const isPermDenied = error.code === '42501' || msgLower.includes('permission denied');
        const isSchemaMismatch =
          error.code === 'PGRST204' ||
          error.code === '42703' ||
          msgLower.includes('schema cache') ||
          msgLower.includes('column');
        if (isPermDenied) {
          supabaseStatusMessage = `Supabase permission denied (${error.message}). Ensure SUPABASE_SECRET_KEY uses your sb_secret_... key and run GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role; in Supabase SQL Editor.`;
        } else if (isSchemaMismatch) {
          supabaseStatusMessage = `Supabase schema mismatch (${error.message}). Run the updated docs/supabase_schema.sql in Supabase SQL Editor to add missing columns and reload schema.`;
        } else {
          supabaseStatusMessage = `Supabase connected, awaiting schema setup (${error.message}). Run docs/supabase_schema.sql in Supabase SQL Editor.`;
        }
        return;
      }

      supabaseReady = true;
      supabaseLastErrorCode = '';
      supabaseStatusMessage = 'Connected to Supabase PostgreSQL backend.';

      if (existingFarmers && existingFarmers.length > 0) {
        const localFarmers = [...state.farmers];
        const localTakers = [...state.milk_takers];
        const localRecords = [...state.daily_milk_records];

        // Hydrate from Supabase tables
        const [takersRes, rulesRes, recordsRes, summariesRes, doctorsRes, recsRes, logsRes, sessionsRes, settingsRes] =
          await Promise.all([
            supabaseClient.from('milk_takers').select('*'),
            supabaseClient.from('pricing_rules').select('*'),
            supabaseClient.from('daily_milk_records').select('*').order('date', { ascending: false }),
            supabaseClient.from('monthly_milk_summaries').select('*'),
            supabaseClient.from('doctors').select('*'),
            supabaseClient.from('recommendations').select('*'),
            supabaseClient.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
            supabaseClient.from('milk_sessions').select('*'),
            supabaseClient.from('app_settings').select('*'),
          ]);

        if (takersRes.error) {
          console.error('Supabase milk_takers load error:', takersRes.error.message);
          supabaseStatusMessage = `Connected, but milk_takers table check returned: ${takersRes.error.message}`;
        }
        state.farmers = existingFarmers as Farmer[];
        if (!takersRes.error && takersRes.data) {
          state.milk_takers = (takersRes.data as Partial<MilkTaker>[]).map((mt) => ({
            active_session_count: 0,
            created_at: new Date().toISOString(),
            ...mt,
            password_hash: '',
          })) as MilkTaker[];
        }
        if (rulesRes.data && rulesRes.data.length > 0) state.pricing_rules = rulesRes.data as PricingRule[];
        if (recordsRes.data) state.daily_milk_records = recordsRes.data as DailyMilkRecord[];
        if (summariesRes.data) state.monthly_milk_summaries = summariesRes.data as MonthlyMilkSummary[];
        if (doctorsRes.data) state.doctors = doctorsRes.data as Doctor[];
        if (recsRes.data) state.recommendations = recsRes.data as Recommendation[];
        if (logsRes.data) state.audit_logs = logsRes.data as AuditLog[];
        if (sessionsRes.data) state.milk_sessions = sessionsRes.data as ActiveSession[];
        if (settingsRes.data) {
          const cfgRow = settingsRes.data.find((r: { setting_key: string }) => r.setting_key === 'core');
          if (cfgRow && cfgRow.setting_value) {
            state.app_settings = { ...state.app_settings, ...cfgRow.setting_value };
          }
        }

        // Push any locally registered farmers/takers/records created while Supabase was disconnected
        const remoteFarmerIds = new Set(state.farmers.map((f) => f.farmer_id));
        const unsyncedFarmers = localFarmers.filter((f) => !remoteFarmerIds.has(f.farmer_id));
        let farmersMergeOk = true;
        if (unsyncedFarmers.length > 0) {
          state.farmers.push(...unsyncedFarmers);
          farmersMergeOk = await checkSupabaseResult(
            'merge local farmers upsert',
            supabaseClient.from('farmers').upsert(unsyncedFarmers, { onConflict: 'farmer_id' })
          );
        }

        if (farmersMergeOk) {
          const remoteTakerIds = new Set(state.milk_takers.map((mt) => mt.milk_taker_id));
          const unsyncedTakers = localTakers.filter((mt) => !remoteTakerIds.has(mt.milk_taker_id));
          let takersMergeOk = true;
          if (unsyncedTakers.length > 0) {
            state.milk_takers.push(...unsyncedTakers);
            const takerErr = await upsertMilkTakersSafe(unsyncedTakers);
            takersMergeOk = takerErr === null;
          }

          const remoteRecordIds = new Set(state.daily_milk_records.map((r) => r.record_id));
          const unsyncedRecords = localRecords.filter((r) => !remoteRecordIds.has(r.record_id));
          if (takersMergeOk && unsyncedRecords.length > 0) {
            state.daily_milk_records.unshift(...unsyncedRecords);
            await checkSupabaseResult(
              'merge local records upsert',
              supabaseClient.from('daily_milk_records').upsert(unsyncedRecords, { onConflict: 'record_id' })
            );
          }
        }

        recomputeAllMonthlySummaries();
        saveLocalDisk();
      } else {
        // Seed Supabase tables on first connection
        await syncAllToSupabase();
      }
    } catch (err) {
      supabaseReady = false;
      supabaseStatusMessage = `Supabase initialization skipped: ${err instanceof Error ? err.message : 'Unknown error'}`;
    }
  }
}

export async function refreshFromSupabase(): Promise<void> {
  const supabaseUrl = cleanEnvValue(process.env.SUPABASE_URL);
  const supabaseKey = cleanEnvValue(process.env.SUPABASE_SECRET_KEY);
  if (!supabaseUrl || !supabaseKey) return;

  if (!supabaseReady) {
    await initDatabase();
    return;
  }
  if (!supabaseClient) return;

  try {
    const [farmersRes, takersRes] = await Promise.all([
      supabaseClient.from('farmers').select('*').limit(1000),
      supabaseClient.from('milk_takers').select('*').limit(500),
    ]);

    if (!farmersRes.error && Array.isArray(farmersRes.data)) {
      if (farmersRes.data.length > 0) {
        const remoteMap = new Map((farmersRes.data as Farmer[]).map((f) => [f.farmer_id, f]));
        const unsyncedLocal = state.farmers.filter((f) => !remoteMap.has(f.farmer_id));
        if (unsyncedLocal.length > 0) {
          await supabaseClient.from('farmers').upsert(unsyncedLocal, { onConflict: 'farmer_id' });
          state.farmers = [...(farmersRes.data as Farmer[]), ...unsyncedLocal];
        } else {
          state.farmers = farmersRes.data as Farmer[];
        }
      } else if (state.farmers.length > 0) {
        await supabaseClient.from('farmers').upsert(state.farmers, { onConflict: 'farmer_id' });
      }
    }

    if (!takersRes.error && Array.isArray(takersRes.data)) {
      if (takersRes.data.length > 0) {
        const normalizedRemote = (takersRes.data as Partial<MilkTaker>[]).map((mt) => ({
          active_session_count: 0,
          created_at: new Date().toISOString(),
          ...mt,
          password_hash: '',
        })) as MilkTaker[];
        const remoteMap = new Map(normalizedRemote.map((mt) => [mt.milk_taker_id, mt]));
        const unsyncedTakers = state.milk_takers.filter((mt) => !remoteMap.has(mt.milk_taker_id));
        if (unsyncedTakers.length > 0) {
          await upsertMilkTakersSafe(unsyncedTakers);
          state.milk_takers = [...normalizedRemote, ...unsyncedTakers];
        } else {
          state.milk_takers = normalizedRemote;
        }
      } else if (state.milk_takers.length > 0) {
        await upsertMilkTakersSafe(state.milk_takers);
      }
    } else if (takersRes.error) {
      console.error('Supabase milk_takers refresh error:', takersRes.error.message);
    }

    saveLocalDisk();
  } catch (err) {
    console.error('Supabase refresh warning:', err);
  }
}

async function checkSupabaseResult(
  opName: string,
  resPromise: PromiseLike<{ error: { message: string; code?: string } | null }>
): Promise<boolean> {
  const err = await runSupabaseCheck(opName, resPromise);
  return err === null;
}

async function runSupabaseCheck(
  opName: string,
  resPromise: PromiseLike<{ error: { message: string; code?: string } | null }>
): Promise<string | null> {
  const { error } = await resPromise;
  if (error) {
    console.error(`Supabase ${opName} error:`, error.message);
    supabaseLastErrorCode = error.code || '';
    const msgLower = error.message.toLowerCase();
    if (error.code === 'PGRST204' || error.code === '42703' || msgLower.includes('schema cache')) {
      supabaseReady = false;
      supabaseStatusMessage = `Supabase schema mismatch (${error.message}). Run docs/supabase_schema.sql in Supabase SQL Editor to add missing columns and reload schema.`;
    }
    return error.message;
  }
  return null;
}

async function upsertMilkTakersSafe(takers: MilkTaker[]): Promise<string | null> {
  if (!supabaseClient || takers.length === 0) return null;
  const omittedCols = new Set<string>(['password_hash']);

  for (let attempt = 0; attempt < 8; attempt++) {
    const payload = takers.map((mt) => {
      const copy: Record<string, unknown> = { ...mt };
      for (const col of omittedCols) {
        delete copy[col];
      }
      return copy;
    });
    const { error } = await supabaseClient
      .from('milk_takers')
      .upsert(payload, { onConflict: 'milk_taker_id' });
    if (!error) return null;

    const match =
      error.message.match(/Could not find the '([^']+)' column/i) ||
      error.message.match(/column (?:milk_takers\.)?([a-z0-9_]+) does not exist/i);
    const missingCol = match?.[1];
    if (
      missingCol &&
      ['password_hash', 'active_session_count', 'created_at', 'phone_number', 'village'].includes(missingCol) &&
      !omittedCols.has(missingCol)
    ) {
      omittedCols.add(missingCol);
      continue;
    }
    console.error('Supabase milk_takers upsert error:', error.message);
    return error.message;
  }
  return 'milk_takers upsert failed';
}

async function syncAllToSupabase(): Promise<void> {
  if (!supabaseClient || !supabaseReady) return;
  try {
    const farmersOk = await checkSupabaseResult(
      'farmers upsert',
      supabaseClient.from('farmers').upsert(state.farmers, { onConflict: 'farmer_id' })
    );
    const pricingOk = await checkSupabaseResult(
      'pricing_rules upsert',
      supabaseClient.from('pricing_rules').upsert(state.pricing_rules, { onConflict: 'rule_id' })
    );
    await checkSupabaseResult(
      'doctors upsert',
      supabaseClient.from('doctors').upsert(state.doctors, { onConflict: 'doctor_id' })
    );
    await checkSupabaseResult(
      'recommendations upsert',
      supabaseClient.from('recommendations').upsert(state.recommendations, { onConflict: 'recommendation_id' })
    );
    await checkSupabaseResult(
      'app_settings upsert',
      supabaseClient.from('app_settings').upsert(
        { setting_key: 'core', setting_value: state.app_settings },
        { onConflict: 'setting_key' }
      )
    );

    if (!farmersOk) {
      return;
    }

    const takerErr = await upsertMilkTakersSafe(state.milk_takers);
    const takersOk = takerErr === null;

    if (takersOk && pricingOk && state.daily_milk_records.length > 0) {
      await checkSupabaseResult(
        'daily_milk_records upsert',
        supabaseClient.from('daily_milk_records').upsert(state.daily_milk_records, { onConflict: 'record_id' })
      );
    }
    if (state.monthly_milk_summaries.length > 0) {
      await checkSupabaseResult(
        'monthly_milk_summaries upsert',
        supabaseClient.from('monthly_milk_summaries').upsert(state.monthly_milk_summaries, { onConflict: 'summary_id' })
      );
    }
  } catch (err) {
    console.error('Supabase initial sync warning:', err);
  }
}

export async function persistChanges(
  affected?: {
    farmer?: Farmer;
    milkTaker?: MilkTaker;
    record?: DailyMilkRecord;
    summariesForFarmer?: string;
    doctor?: Doctor;
    deletedDoctorId?: string;
    recommendation?: Recommendation;
    deletedRecommendationId?: string;
    pricingRules?: PricingRule[];
    session?: ActiveSession;
    auditLog?: AuditLog;
    settings?: boolean;
  }
): Promise<{ ok: boolean; error?: string }> {
  saveLocalDisk();
  if (!supabaseClient || !supabaseReady || !affected) return { ok: true };

  const errors: string[] = [];
  const track = async (
    opName: string,
    promise: PromiseLike<{ error: { message: string; code?: string } | null }>
  ) => {
    const err = await runSupabaseCheck(opName, promise);
    if (err) errors.push(`${opName}: ${err}`);
  };

  try {
    if (affected.farmer) {
      await track('farmer upsert', supabaseClient.from('farmers').upsert(affected.farmer, { onConflict: 'farmer_id' }));
    }
    if (affected.milkTaker) {
      const err = await upsertMilkTakersSafe([affected.milkTaker]);
      if (err) errors.push(`milk_taker upsert: ${err}`);
    }
    if (affected.record) {
      await track('record upsert', supabaseClient.from('daily_milk_records').upsert(affected.record, { onConflict: 'record_id' }));
    }
    if (affected.summariesForFarmer) {
      const sums = state.monthly_milk_summaries.filter((s) => s.farmer_id === affected.summariesForFarmer);
      if (sums.length > 0) {
        await track('summaries upsert', supabaseClient.from('monthly_milk_summaries').upsert(sums, { onConflict: 'summary_id' }));
      }
    }
    if (affected.doctor) {
      await track('doctor upsert', supabaseClient.from('doctors').upsert(affected.doctor, { onConflict: 'doctor_id' }));
    }
    if (affected.deletedDoctorId) {
      await track('doctor delete', supabaseClient.from('doctors').delete().eq('doctor_id', affected.deletedDoctorId));
    }
    if (affected.recommendation) {
      await track(
        'recommendation upsert',
        supabaseClient.from('recommendations').upsert(affected.recommendation, { onConflict: 'recommendation_id' })
      );
    }
    if (affected.deletedRecommendationId) {
      await track(
        'recommendation delete',
        supabaseClient.from('recommendations').delete().eq('recommendation_id', affected.deletedRecommendationId)
      );
    }
    if (affected.pricingRules) {
      await track('pricing_rules upsert', supabaseClient.from('pricing_rules').upsert(affected.pricingRules, { onConflict: 'rule_id' }));
    }
    if (affected.session) {
      await runSupabaseCheck('session upsert', supabaseClient.from('milk_sessions').upsert(affected.session, { onConflict: 'session_id' }));
    }
    if (affected.auditLog) {
      await runSupabaseCheck('audit_log upsert', supabaseClient.from('audit_logs').upsert(affected.auditLog, { onConflict: 'log_id' }));
    }
    if (affected.settings) {
      await track(
        'settings upsert',
        supabaseClient.from('app_settings').upsert(
          { setting_key: 'core', setting_value: state.app_settings },
          { onConflict: 'setting_key' }
        )
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Supabase write sync warning';
    console.error('Supabase write sync warning:', msg);
    errors.push(msg);
  }

  return errors.length > 0 ? { ok: false, error: errors.join('; ') } : { ok: true };
}

export function getDb(): DatabaseState {
  return state;
}

export function getActivePricingRule(): PricingRule {
  return (
    state.pricing_rules.find((r) => r.is_active) ||
    state.pricing_rules[state.pricing_rules.length - 1] ||
    DEFAULT_PRICING_RULE
  );
}

export function generateNextFarmerId(districtNameOrCode: string, pinCode: string): {
  farmerId: string;
  districtCode: string;
  districtName: string;
  serialNumber: number;
} {
  const found = KARNATAKA_DISTRICTS.find(
    (d) =>
      d.code === districtNameOrCode ||
      d.name_en.toLowerCase() === districtNameOrCode.trim().toLowerCase()
  );
  const districtCode = found ? found.code : '16';
  const districtName = found ? found.name_en : districtNameOrCode.trim();

  const maxSerial = state.farmers.reduce((max, f) => Math.max(max, f.serial_number || 0), 123);
  const nextSerial = maxSerial + 1;
  const serialPadded = String(nextSerial).padStart(6, '0');
  const farmerId = `${districtCode}-${pinCode.trim()}-${serialPadded}`;
  return { farmerId, districtCode, districtName, serialNumber: nextSerial };
}

export function addAuditLog(
  actorId: string,
  actorRole: AuditLog['actor_role'],
  action: string,
  entityType: string,
  entityId: string,
  details: string
): AuditLog {
  const log: AuditLog = {
    log_id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    actor_id: actorId,
    actor_role: actorRole,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
    created_at: new Date().toISOString(),
  };
  state.audit_logs.unshift(log);
  if (state.audit_logs.length > 500) {
    state.audit_logs = state.audit_logs.slice(0, 500);
  }
  return log;
}

export { calculateMilkPricing };
