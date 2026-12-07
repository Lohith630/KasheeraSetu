import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  addAuditLog,
  calculateMilkPricing,
  generateNextFarmerId,
  getActivePricingRule,
  getDb,
  getStorageInfo,
  initDatabase,
  persistChanges,
  recomputeAllMonthlySummaries,
  refreshFromSupabase,
} from './server/db.ts';
import { KARNATAKA_DISTRICTS } from './server/seedData.ts';
import {
  hashPassword,
  isValidFarmerId,
  isValidIndianPhone,
  isValidIsoDate,
  isValidPinCode,
  normalizePhone,
  sanitizeCsvCell,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  verifyTimingSafeString,
  type TokenPayload,
} from './server/security.ts';
import type {
  ActiveSession,
  DailyMilkRecord,
  Doctor,
  Farmer,
  MilkTaker,
  PricingRule,
  Recommendation,
  ShiftType,
  UserRole,
} from './server/types.ts';

interface AuthenticatedRequest extends Request {
  auth?: TokenPayload;
}

const pendingOtps = new Map<
  string,
  { code: string; expiresAt: number; farmerId: string }
>();

function sanitizeFarmer(f: Farmer) {
  const { password_hash: _removed, ...rest } = f;
  return rest;
}

function sanitizeMilkTaker(mt: MilkTaker) {
  const { password_hash: _removed, ...rest } = mt;
  return rest;
}

function requireAuth(allowedRoles?: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Authentication required. Please sign in again.' });
      return;
    }

    const db = getDb();
    const session = db.milk_sessions.find((s) => s.session_id === payload.sessionId);
    if (!session || session.revoked) {
      res.status(401).json({ error: 'Session expired or revoked by admin/policy.' });
      return;
    }

    if (allowedRoles && !allowedRoles.includes(payload.role)) {
      res.status(403).json({ error: 'Access denied for your account role.' });
      return;
    }

    session.last_active_at = new Date().toISOString();
    req.auth = payload;
    next();
  };
}

async function createSessionForUser(
  userId: string,
  role: UserRole,
  deviceInfo: string
): Promise<{ token: string; session: ActiveSession }> {
  const db = getDb();
  const session: ActiveSession = {
    session_id: `SES-${crypto.randomUUID()}`,
    user_id: userId,
    role,
    device_info: deviceInfo.slice(0, 120) || 'Web Browser',
    created_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
    revoked: false,
  };
  db.milk_sessions.push(session);
  const token = signSessionToken({
    sessionId: session.session_id,
    userId,
    role,
  });
  await persistChanges({ session });
  return { token, session };
}

function syncMilkTakerSessionCounts() {
  const db = getDb();
  for (const mt of db.milk_takers) {
    mt.active_session_count = db.milk_sessions.filter(
      (s) => s.role === 'milk_taker' && s.user_id === mt.milk_taker_id && !s.revoked
    ).length;
  }
}

async function startServer() {
  await initDatabase();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health & Public Config
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      ...getStorageInfo(),
    });
  });

  app.get('/api/public/config', (_req, res) => {
    const db = getDb();
    const activeRule = getActivePricingRule();
    res.json({
      districts: KARNATAKA_DISTRICTS,
      activePricingRule: activeRule,
      recommendations: db.recommendations.filter((r) => r.is_active),
      doctorsCount: db.doctors.filter((d) => d.is_active).length,
      helpline: '1962',
      storage: getStorageInfo(),
    });
  });

  // --- Admin Auth (First-Run Claim or Env Passcode) ---
  app.get('/api/auth/admin/status', (_req, res) => {
    const db = getDb();
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length >= 4);
    const hasClaimedHash = Boolean(db.app_settings.admin_password_hash);
    res.json({
      configured: hasEnvPasscode || hasClaimedHash,
      mode: hasEnvPasscode ? 'env' : hasClaimedHash ? 'claimed' : 'unclaimed',
    });
  });

  app.post('/api/auth/admin/claim', async (req, res) => {
    const db = getDb();
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length >= 4);
    if (hasEnvPasscode || db.app_settings.admin_password_hash) {
      res.status(409).json({ error: 'Admin password is already configured.' });
      return;
    }

    const password = String(req.body?.password || '');
    if (password.length < 6) {
      res.status(400).json({ error: 'Admin password must be at least 6 characters.' });
      return;
    }

    db.app_settings.admin_password_hash = hashPassword(password);
    const log = addAuditLog('admin', 'admin', 'ADMIN_CLAIMED', 'app_settings', 'core', 'Initial admin passcode claimed');
    await persistChanges({ settings: true, auditLog: log });

    const { token } = await createSessionForUser('ADMIN', 'admin', String(req.headers['user-agent'] || 'Admin Web'));
    res.json({ token, role: 'admin', name: 'Dairy Union Administrator' });
  });

  app.post('/api/auth/admin/login', async (req, res) => {
    const db = getDb();
    const password = String(req.body?.password || '');
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();

    let verified = false;
    if (envPasscode && envPasscode.length >= 4) {
      verified = verifyTimingSafeString(password, envPasscode);
    } else if (db.app_settings.admin_password_hash) {
      verified = verifyPassword(password, db.app_settings.admin_password_hash);
    } else {
      res.status(400).json({ error: 'Admin password not yet set up. Please complete first-run setup.' });
      return;
    }

    if (!verified) {
      res.status(401).json({ error: 'Invalid admin password.' });
      return;
    }

    const { token } = await createSessionForUser('ADMIN', 'admin', String(req.headers['user-agent'] || 'Admin Web'));
    res.json({ token, role: 'admin', name: 'Dairy Union Administrator' });
  });

  // --- Farmer Registration & Login ---
  app.post('/api/auth/farmer/register', async (req, res) => {
    await refreshFromSupabase();
    const db = getDb();
    const fullName = String(req.body?.full_name || '').trim();
    const rawPhone = String(req.body?.phone_number || '').trim();
    const village = String(req.body?.village || '').trim();
    const districtInput = String(req.body?.district || '').trim();
    const pinCode = String(req.body?.pin_code || '').trim();
    const cattleCount = Math.max(0, Math.min(500, Number(req.body?.cattle_count ?? 2)));
    const buffaloCount = Math.max(0, Math.min(500, Number(req.body?.buffalo_count ?? 0)));
    const preferredLanguage = req.body?.preferred_language === 'kn' ? 'kn' : 'en';
    const profilePhoto = String(req.body?.profile_photo || '').slice(0, 300000);
    const password = String(req.body?.password || '');

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Please enter the farmer full name.' });
      return;
    }
    if (!isValidIndianPhone(rawPhone)) {
      res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
      return;
    }
    if (village.length < 2) {
      res.status(400).json({ error: 'Please enter the village name.' });
      return;
    }
    if (!isValidPinCode(pinCode)) {
      res.status(400).json({ error: 'Please enter a valid 6-digit Karnataka PIN code (starting with 5).' });
      return;
    }
    if (password.length < 4) {
      res.status(400).json({ error: 'Please set a 4+ character password/PIN for secure login.' });
      return;
    }

    const phone = normalizePhone(rawPhone);
    const existing = db.farmers.find(
      (f) => f.phone_number === phone && f.full_name.toLowerCase() === fullName.toLowerCase()
    );
    if (existing) {
      res.status(409).json({
        error: `A farmer with this name and phone already exists (${existing.farmer_id}). Please log in instead.`,
      });
      return;
    }

    const { farmerId, districtCode, districtName, serialNumber } = generateNextFarmerId(
      districtInput,
      pinCode
    );

    const newFarmer: Farmer = {
      farmer_id: farmerId,
      full_name: fullName,
      phone_number: phone,
      village,
      district: districtName,
      district_code: districtCode,
      pin_code: pinCode,
      serial_number: serialNumber,
      cattle_count: cattleCount,
      buffalo_count: buffaloCount,
      preferred_language: preferredLanguage,
      profile_photo: profilePhoto,
      password_hash: hashPassword(password),
      registration_date: new Date().toISOString(),
      status: 'active',
    };

    db.farmers.push(newFarmer);
    const log = addAuditLog(
      farmerId,
      'farmer',
      'FARMER_REGISTERED',
      'farmer',
      farmerId,
      `Registered ${fullName} from ${village}, ${districtName}`
    );
    await persistChanges({ farmer: newFarmer, auditLog: log });

    const { token } = await createSessionForUser(
      farmerId,
      'farmer',
      String(req.headers['user-agent'] || 'Farmer Mobile')
    );

    res.status(201).json({
      token,
      role: 'farmer',
      farmer: sanitizeFarmer(newFarmer),
    });
  });

  app.post('/api/auth/farmer/otp', async (req, res) => {
    await refreshFromSupabase();
    const db = getDb();
    const farmerId = String(req.body?.farmer_id || '').trim();
    const fullName = String(req.body?.full_name || '').trim();
    const phone = normalizePhone(String(req.body?.phone_number || ''));

    if (!isValidFarmerId(farmerId)) {
      res.status(400).json({ error: 'Invalid Farmer ID format (expected XX-XXXXXX-XXXXXX).' });
      return;
    }

    const farmer = db.farmers.find(
      (f) =>
        f.farmer_id === farmerId &&
        f.phone_number === phone &&
        f.full_name.toLowerCase() === fullName.toLowerCase()
    );
    if (!farmer) {
      res.status(404).json({ error: 'No farmer matched that Name, Phone Number, and Farmer ID.' });
      return;
    }
    if (farmer.status !== 'active') {
      res.status(403).json({ error: 'This farmer account is currently inactive. Contact admin.' });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    pendingOtps.set(farmerId, {
      code,
      expiresAt: Date.now() + 5 * 60 * 1000,
      farmerId,
    });

    const smsConfigured = Boolean(process.env.SMS_API_KEY);
    res.json({
      sent: true,
      smsGatewayConfigured: smsConfigured,
      previewOtp: smsConfigured ? undefined : code,
      needsPasswordSetup: !farmer.password_hash,
      message: smsConfigured
        ? 'OTP sent to your registered mobile number.'
        : 'SMS gateway not configured — use the preview verification code shown below.',
    });
  });

  app.post('/api/auth/farmer/login', async (req, res) => {
    await refreshFromSupabase();
    const db = getDb();
    const farmerId = String(req.body?.farmer_id || '').trim();
    const fullName = String(req.body?.full_name || '').trim();
    const phone = normalizePhone(String(req.body?.phone_number || ''));
    const password = String(req.body?.password || '');
    const otp = String(req.body?.otp || '').trim();
    const newPassword = String(req.body?.new_password || '');

    if (!isValidFarmerId(farmerId)) {
      res.status(400).json({ error: 'Invalid Farmer ID format (example: 16-577501-000123).' });
      return;
    }

    const farmer = db.farmers.find(
      (f) =>
        f.farmer_id === farmerId &&
        f.phone_number === phone &&
        f.full_name.toLowerCase() === fullName.toLowerCase()
    );

    if (!farmer) {
      res.status(401).json({ error: 'Farmer details do not match our records.' });
      return;
    }
    if (farmer.status !== 'active') {
      res.status(403).json({ error: 'Farmer account is inactive. Please contact your cooperative admin.' });
      return;
    }

    let authenticated = false;

    if (otp) {
      const entry = pendingOtps.get(farmerId);
      if (entry && entry.expiresAt >= Date.now() && verifyTimingSafeString(otp, entry.code)) {
        pendingOtps.delete(farmerId);
        authenticated = true;
        if (!farmer.password_hash && newPassword.length >= 4) {
          farmer.password_hash = hashPassword(newPassword);
          await persistChanges({ farmer });
        }
      } else {
        res.status(401).json({ error: 'Invalid or expired OTP verification code.' });
        return;
      }
    } else if (farmer.password_hash) {
      authenticated = verifyPassword(password, farmer.password_hash);
      if (!authenticated) {
        res.status(401).json({ error: 'Incorrect password. Try again or verify with OTP.' });
        return;
      }
    } else {
      res.status(400).json({
        error: 'First-time login requires OTP verification to set your password.',
        requiresOtpSetup: true,
      });
      return;
    }

    const { token } = await createSessionForUser(
      farmer.farmer_id,
      'farmer',
      String(req.headers['user-agent'] || 'Farmer Mobile')
    );

    res.json({
      token,
      role: 'farmer',
      farmer: sanitizeFarmer(farmer),
    });
  });

  // --- Milk Taker Login (Strict Backend Assignment + 2-Session Concurrency) ---
  app.post('/api/auth/milk-taker/login', async (req, res) => {
    await refreshFromSupabase();
    const db = getDb();
    const name = String(req.body?.name || '').trim();
    const village = String(req.body?.village || '').trim();
    const idInput = String(req.body?.farmer_id || '').trim();
    const isMilkTakerCode = /^MT-[A-Z0-9]+-\d+$/i.test(idInput);

    if (!name || !village || (!isValidFarmerId(idInput) && !isMilkTakerCode)) {
      res.status(400).json({ error: 'Enter Name, Village Name, and valid Farmer ID.' });
      return;
    }

    // Look up matching Milk Taker strictly from backend-assigned milk_takers table
    const matchedTakerById = db.milk_takers.find(
      (mt) =>
        mt.linked_farmer_id.toLowerCase() === idInput.toLowerCase() ||
        mt.milk_taker_id.toLowerCase() === idInput.toLowerCase()
    );

    if (!matchedTakerById || matchedTakerById.status !== 'active') {
      // Distinguish unregistered farmer vs unassigned farmer cleanly while keeping strict access control
      const registeredFarmer = db.farmers.find(
        (f) =>
          f.farmer_id === idInput &&
          f.full_name.trim().toLowerCase() === name.toLowerCase() &&
          f.village.trim().toLowerCase() === village.toLowerCase()
      );
      if (registeredFarmer) {
        res.status(403).json({
          error: 'Access denied: Only farmers assigned as an active Milk Taker in the backend can log in here.',
        });
        return;
      }
      res.status(403).json({
        error: 'Access denied: No active assigned Milk Taker matched that Name, Village, and ID.',
      });
      return;
    }

    const linkedFarmer = db.farmers.find((f) => f.farmer_id === matchedTakerById.linked_farmer_id);
    if (linkedFarmer && linkedFarmer.status !== 'active') {
      res.status(403).json({ error: 'This Milk Taker account is currently inactive.' });
      return;
    }

    const nameMatches =
      matchedTakerById.name.trim().toLowerCase() === name.toLowerCase() ||
      (linkedFarmer ? linkedFarmer.full_name.trim().toLowerCase() === name.toLowerCase() : false);
    const villageMatches =
      matchedTakerById.village.trim().toLowerCase() === village.toLowerCase() ||
      (linkedFarmer ? linkedFarmer.village.trim().toLowerCase() === village.toLowerCase() : false);

    if (!nameMatches || !villageMatches) {
      res.status(401).json({
        error: 'Name, Village, and ID do not match the assigned Milk Taker record.',
      });
      return;
    }

    const milkTaker = matchedTakerById;

    const activeSessions = db.milk_sessions
      .filter((s) => s.role === 'milk_taker' && s.user_id === milkTaker.milk_taker_id && !s.revoked)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    const maxAllowed = db.app_settings.max_milk_taker_sessions || 2;
    let evictedOldest = false;

    if (activeSessions.length >= maxAllowed) {
      if (db.app_settings.session_overflow_policy === 'block_new') {
        res.status(409).json({
          error: `Maximum ${maxAllowed} simultaneous logins reached for this Milk Taker account. Ask Admin to clear an active session.`,
        });
        return;
      }
      // Log out oldest session(s) to make room
      const toRevoke = activeSessions.slice(0, activeSessions.length - maxAllowed + 1);
      for (const old of toRevoke) {
        old.revoked = true;
        await persistChanges({ session: old });
      }
      evictedOldest = true;
    }

    const { token } = await createSessionForUser(
      milkTaker.milk_taker_id,
      'milk_taker',
      String(req.headers['user-agent'] || 'Milk Taker Device')
    );

    syncMilkTakerSessionCounts();
    const log = addAuditLog(
      milkTaker.milk_taker_id,
      'milk_taker',
      evictedOldest ? 'MILK_TAKER_LOGIN_EVICTED_OLDEST' : 'MILK_TAKER_LOGIN',
      'milk_taker',
      milkTaker.milk_taker_id,
      `Logged in from ${village} (active sessions: ${milkTaker.active_session_count}/${maxAllowed})`
    );
    await persistChanges({ milkTaker, auditLog: log });

    res.json({
      token,
      role: 'milk_taker',
      milkTaker: sanitizeMilkTaker(milkTaker),
      evictedOldest,
      maxSessions: maxAllowed,
    });
  });

  app.post('/api/auth/logout', requireAuth(), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const session = db.milk_sessions.find((s) => s.session_id === req.auth?.sessionId);
    if (session) {
      session.revoked = true;
      syncMilkTakerSessionCounts();
      await persistChanges({ session });
    }
    res.json({ ok: true });
  });

  // --- Farmer Dashboard & Profile ---
  app.get('/api/farmer/dashboard', requireAuth(['farmer']), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const farmer = db.farmers.find((f) => f.farmer_id === req.auth?.userId);
    if (!farmer) {
      res.status(404).json({ error: 'Farmer profile not found.' });
      return;
    }

    const records = db.daily_milk_records
      .filter((r) => r.farmer_id === farmer.farmer_id)
      .sort((a, b) => {
        if (b.date !== a.date) return b.date.localeCompare(a.date);
        return a.shift === 'evening' ? -1 : 1;
      });

    const summaries = db.monthly_milk_summaries
      .filter((s) => s.farmer_id === farmer.farmer_id)
      .sort((a, b) => a.month_year.localeCompare(b.month_year));

    // Nearby Doctors: prioritize exact village match, then same district, then nearest available
    const activeDoctors = db.doctors.filter((d) => d.is_active);
    const villageMatches = activeDoctors.filter(
      (d) => d.village.toLowerCase() === farmer.village.toLowerCase()
    );
    const districtMatches = activeDoctors.filter(
      (d) =>
        d.district.toLowerCase() === farmer.district.toLowerCase() &&
        d.village.toLowerCase() !== farmer.village.toLowerCase()
    );
    const otherMatches = activeDoctors.filter(
      (d) => d.district.toLowerCase() !== farmer.district.toLowerCase()
    );

    res.json({
      farmer: sanitizeFarmer(farmer),
      activePricingRule: getActivePricingRule(),
      records,
      summaries,
      doctors: {
        matchScope:
          villageMatches.length > 0
            ? 'village'
            : districtMatches.length > 0
              ? 'district'
              : 'nearest',
        villageDoctors: villageMatches,
        districtDoctors: districtMatches,
        otherDoctors: otherMatches,
      },
      recommendations: db.recommendations.filter((r) => r.is_active),
    });
  });

  app.put('/api/farmer/profile', requireAuth(['farmer']), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const farmer = db.farmers.find((f) => f.farmer_id === req.auth?.userId);
    if (!farmer) {
      res.status(404).json({ error: 'Farmer not found.' });
      return;
    }

    // Farmer ID, registration date, serial number are immutable!
    if (req.body?.preferred_language === 'kn' || req.body?.preferred_language === 'en') {
      farmer.preferred_language = req.body.preferred_language;
    }
    if (req.body?.cattle_count !== undefined) {
      farmer.cattle_count = Math.max(0, Math.min(500, Number(req.body.cattle_count) || 0));
    }
    if (req.body?.buffalo_count !== undefined) {
      farmer.buffalo_count = Math.max(0, Math.min(500, Number(req.body.buffalo_count) || 0));
    }
    if (typeof req.body?.profile_photo === 'string') {
      farmer.profile_photo = req.body.profile_photo.slice(0, 300000);
    }
    if (typeof req.body?.village === 'string' && req.body.village.trim().length >= 2) {
      farmer.village = req.body.village.trim();
    }

    await persistChanges({ farmer });
    res.json({ farmer: sanitizeFarmer(farmer) });
  });

  // --- Milk Taker Routes ---
  app.get(
    '/api/milk-taker/farmer/:farmerId',
    requireAuth(['milk_taker']),
    (req: AuthenticatedRequest, res) => {
      const db = getDb();
      const farmerId = String(req.params.farmerId || '').trim();
      if (!isValidFarmerId(farmerId)) {
        res.status(400).json({ error: 'Invalid Farmer ID format (expected XX-XXXXXX-XXXXXX).' });
        return;
      }
      const farmer = db.farmers.find((f) => f.farmer_id === farmerId);
      if (!farmer) {
        res.status(404).json({ error: 'Farmer ID not found.' });
        return;
      }
      if (farmer.status !== 'active') {
        res.status(403).json({ error: 'Farmer account is inactive.' });
        return;
      }
      // Privacy safeguard: expose only minimal identification needed for collection entry
      res.json({
        farmer_id: farmer.farmer_id,
        full_name: farmer.full_name,
        village: farmer.village,
        district: farmer.district,
        status: farmer.status,
      });
    }
  );

  app.get('/api/milk-taker/my-records', requireAuth(['milk_taker']), async (req: AuthenticatedRequest, res) => {
    await refreshFromSupabase();
    const db = getDb();
    const takerId = req.auth?.userId;
    const taker = db.milk_takers.find((mt) => mt.milk_taker_id === takerId);
    const records = db.daily_milk_records
      .filter((r) => r.milk_taker_id === takerId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 100)
      .map((r) => {
        const farmer = db.farmers.find((f) => f.farmer_id === r.farmer_id);
        return {
          ...r,
          farmer_name: farmer?.full_name || r.farmer_id,
          farmer_village: farmer?.village || '',
        };
      });

    res.json({
      milkTaker: taker ? sanitizeMilkTaker(taker) : null,
      activePricingRule: getActivePricingRule(),
      records,
    });
  });

  app.post('/api/milk-taker/records', requireAuth(['milk_taker']), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const takerId = req.auth!.userId;
    const farmerId = String(req.body?.farmer_id || '').trim();
    const date = String(req.body?.date || '').trim();
    const shift: ShiftType = req.body?.shift === 'evening' ? 'evening' : 'morning';
    const litres = Number(req.body?.litres);
    const fat = Number(req.body?.fat);
    const snf = Number(req.body?.snf);
    const remarks = String(req.body?.remarks || '').trim().slice(0, 200);

    if (!isValidFarmerId(farmerId)) {
      res.status(400).json({ error: 'Valid Farmer ID is required.' });
      return;
    }
    const farmer = db.farmers.find((f) => f.farmer_id === farmerId && f.status === 'active');
    if (!farmer) {
      res.status(404).json({ error: 'Active farmer not found for that Farmer ID.' });
      return;
    }
    if (!isValidIsoDate(date)) {
      res.status(400).json({ error: 'Valid collection date (YYYY-MM-DD) is required.' });
      return;
    }
    if (!Number.isFinite(litres) || litres <= 0 || litres > 500) {
      res.status(400).json({ error: 'Milk quantity must be between 0.1 and 500 litres.' });
      return;
    }
    if (!Number.isFinite(fat) || fat < 1.0 || fat > 15.0) {
      res.status(400).json({ error: 'FAT % must be between 1.0% and 15.0%.' });
      return;
    }
    if (!Number.isFinite(snf) || snf < 4.0 || snf > 15.0) {
      res.status(400).json({ error: 'SNF % must be between 4.0% and 15.0%.' });
      return;
    }

    const duplicate = db.daily_milk_records.find(
      (r) => r.farmer_id === farmerId && r.date === date && r.shift === shift
    );
    if (duplicate && !db.app_settings.allow_duplicate_correction_with_permission) {
      res.status(409).json({
        error: `Entry already exists for ${farmer.full_name} on ${date} (${shift} shift). Contact Admin if a correction is required.`,
      });
      return;
    }

    const rule = getActivePricingRule();
    const calc = calculateMilkPricing(litres, fat, snf, rule);
    const now = new Date().toISOString();

    const record: DailyMilkRecord = {
      record_id: `REC-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      farmer_id: farmerId,
      milk_taker_id: takerId,
      date,
      shift,
      litres: Math.round(litres * 100) / 100,
      fat: Math.round(fat * 10) / 10,
      snf: Math.round(snf * 10) / 10,
      ...calc,
      pricing_rule_version: rule.version,
      remarks,
      created_by: takerId,
      created_at: now,
      updated_at: now,
    };

    db.daily_milk_records.unshift(record);
    recomputeAllMonthlySummaries(farmerId);
    const log = addAuditLog(
      takerId,
      'milk_taker',
      calc.is_flagged ? 'RECORD_CREATED_FLAGGED' : 'RECORD_CREATED',
      'daily_milk_record',
      record.record_id,
      `Recorded ${record.litres}L (${record.fat}% FAT, ${record.snf}% SNF) = ₹${record.final_payment} for ${farmerId}`
    );
    await persistChanges({ record, summariesForFarmer: farmerId, auditLog: log });

    res.status(201).json({
      record: {
        ...record,
        farmer_name: farmer.full_name,
        farmer_village: farmer.village,
      },
    });
  });

  // --- Admin Panel Routes ---
  app.get('/api/admin/overview', requireAuth(['admin']), async (_req, res) => {
    await refreshFromSupabase();
    const db = getDb();
    syncMilkTakerSessionCounts();
    const schemaPath = path.resolve(process.cwd(), 'docs/supabase_schema.sql');
    const schemaSql = fs.existsSync(schemaPath) ? fs.readFileSync(schemaPath, 'utf8') : '';

    res.json({
      storage: getStorageInfo(),
      farmers: db.farmers.map(sanitizeFarmer),
      milkTakers: db.milk_takers.map(sanitizeMilkTaker),
      pricingRules: db.pricing_rules,
      activePricingRule: getActivePricingRule(),
      records: db.daily_milk_records.slice(0, 400),
      summaries: db.monthly_milk_summaries,
      doctors: db.doctors,
      recommendations: db.recommendations,
      sessions: db.milk_sessions.filter((s) => !s.revoked),
      auditLogs: db.audit_logs.slice(0, 150),
      settings: {
        max_milk_taker_sessions: db.app_settings.max_milk_taker_sessions,
        session_overflow_policy: db.app_settings.session_overflow_policy,
        allow_duplicate_correction_with_permission:
          db.app_settings.allow_duplicate_correction_with_permission,
      },
      schemaSql,
    });
  });

  app.post('/api/admin/farmers', requireAuth(['admin']), async (req, res) => {
    const db = getDb();
    const fullName = String(req.body?.full_name || '').trim();
    const rawPhone = String(req.body?.phone_number || '').trim();
    const village = String(req.body?.village || '').trim();
    const districtInput = String(req.body?.district || '').trim();
    const pinCode = String(req.body?.pin_code || '').trim();
    const password = String(req.body?.password || '123456');

    if (fullName.length < 2 || !isValidIndianPhone(rawPhone) || village.length < 2 || !isValidPinCode(pinCode)) {
      res.status(400).json({ error: 'Provide valid Full Name, 10-digit Phone, Village, and 6-digit Karnataka PIN.' });
      return;
    }

    const { farmerId, districtCode, districtName, serialNumber } = generateNextFarmerId(
      districtInput,
      pinCode
    );
    const newFarmer: Farmer = {
      farmer_id: farmerId,
      full_name: fullName,
      phone_number: normalizePhone(rawPhone),
      village,
      district: districtName,
      district_code: districtCode,
      pin_code: pinCode,
      serial_number: serialNumber,
      cattle_count: Number(req.body?.cattle_count ?? 2),
      buffalo_count: Number(req.body?.buffalo_count ?? 0),
      preferred_language: req.body?.preferred_language === 'kn' ? 'kn' : 'en',
      profile_photo: '',
      password_hash: hashPassword(password),
      registration_date: new Date().toISOString(),
      status: 'active',
    };

    db.farmers.push(newFarmer);
    const log = addAuditLog('admin', 'admin', 'ADMIN_FARMER_CREATED', 'farmer', farmerId, `Created ${fullName}`);
    await persistChanges({ farmer: newFarmer, auditLog: log });
    res.status(201).json({ farmer: sanitizeFarmer(newFarmer) });
  });

  app.patch('/api/admin/farmers/:farmerId', requireAuth(['admin']), async (req, res) => {
    const db = getDb();
    const farmer = db.farmers.find((f) => f.farmer_id === req.params.farmerId);
    if (!farmer) {
      res.status(404).json({ error: 'Farmer not found.' });
      return;
    }
    if (typeof req.body?.full_name === 'string' && req.body.full_name.trim()) {
      farmer.full_name = req.body.full_name.trim();
    }
    if (typeof req.body?.village === 'string' && req.body.village.trim()) {
      farmer.village = req.body.village.trim();
    }
    if (typeof req.body?.phone_number === 'string' && isValidIndianPhone(req.body.phone_number)) {
      farmer.phone_number = normalizePhone(req.body.phone_number);
    }
    if (req.body?.status === 'active' || req.body?.status === 'inactive') {
      farmer.status = req.body.status;
    }

    const log = addAuditLog(
      'admin',
      'admin',
      'ADMIN_FARMER_UPDATED',
      'farmer',
      farmer.farmer_id,
      `Updated farmer status=${farmer.status}, village=${farmer.village}`
    );
    await persistChanges({ farmer, auditLog: log });
    res.json({ farmer: sanitizeFarmer(farmer) });
  });

  app.post('/api/admin/milk-takers', requireAuth(['admin']), async (req, res) => {
    await refreshFromSupabase();
    const db = getDb();
    const linkedFarmerId = String(req.body?.linked_farmer_id || '').trim();
    const assignedCenter = String(req.body?.assigned_center || '').trim();

    let farmer: Farmer | undefined;
    let createdNewFarmer = false;

    if (linkedFarmerId) {
      farmer = db.farmers.find((f) => f.farmer_id === linkedFarmerId);
      if (!farmer) {
        res.status(404).json({ error: 'Select a valid registered farmer to assign as Milk Taker.' });
        return;
      }
    } else {
      const fullName = String(req.body?.full_name || '').trim();
      const rawPhone = String(req.body?.phone_number || '').trim();
      const village = String(req.body?.village || '').trim();
      const districtInput = String(req.body?.district || 'Chitradurga').trim();
      const pinCode = String(req.body?.pin_code || '').trim();
      const password = String(req.body?.password || '123456');

      if (fullName.length < 2 || !isValidIndianPhone(rawPhone) || village.length < 2 || !isValidPinCode(pinCode)) {
        res.status(400).json({
          error: 'Select an existing farmer OR enter valid Full Name, 10-digit Phone, Village, and 6-digit Karnataka PIN.',
        });
        return;
      }

      const phone = normalizePhone(rawPhone);
      farmer = db.farmers.find(
        (f) => f.phone_number === phone && f.full_name.toLowerCase() === fullName.toLowerCase()
      );

      if (!farmer) {
        const { farmerId, districtCode, districtName, serialNumber } = generateNextFarmerId(
          districtInput,
          pinCode
        );
        farmer = {
          farmer_id: farmerId,
          full_name: fullName,
          phone_number: phone,
          village,
          district: districtName,
          district_code: districtCode,
          pin_code: pinCode,
          serial_number: serialNumber,
          cattle_count: 0,
          buffalo_count: 0,
          preferred_language: 'en',
          profile_photo: '',
          password_hash: hashPassword(password),
          registration_date: new Date().toISOString(),
          status: 'active',
        };
        db.farmers.push(farmer);
        createdNewFarmer = true;
      }
    }

    const exists = db.milk_takers.find((mt) => mt.linked_farmer_id === farmer!.farmer_id);
    if (exists) {
      if (exists.status === 'active') {
        res.status(409).json({
          error: `${farmer.full_name} is already an active Milk Taker (${exists.milk_taker_id}).`,
        });
        return;
      }
      exists.status = 'active';
      exists.name = farmer.full_name;
      exists.village = farmer.village;
      exists.phone_number = farmer.phone_number;
      if (assignedCenter) {
        exists.assigned_center = assignedCenter;
      }
      const log = addAuditLog(
        'admin',
        'admin',
        'MILK_TAKER_REACTIVATED',
        'milk_taker',
        exists.milk_taker_id,
        `Re-activated ${farmer.full_name} (${farmer.farmer_id}) at ${exists.assigned_center}`
      );
      const saved = await persistChanges({ farmer, milkTaker: exists, auditLog: log });
      if (!saved.ok) {
        res.status(500).json({ error: `Unable to save Milk Taker to database: ${saved.error}` });
        return;
      }
      res.json({ milkTaker: sanitizeMilkTaker(exists) });
      return;
    }

    const distCode = farmer.district_code || '16';
    let seq = db.milk_takers.length + 1;
    let nextMilkTakerId = `MT-${distCode}-${String(seq).padStart(2, '0')}`;
    while (db.milk_takers.some((mt) => mt.milk_taker_id === nextMilkTakerId)) {
      seq += 1;
      nextMilkTakerId = `MT-${distCode}-${String(seq).padStart(2, '0')}`;
    }

    const newTaker: MilkTaker = {
      milk_taker_id: nextMilkTakerId,
      linked_farmer_id: farmer.farmer_id,
      name: farmer.full_name,
      village: farmer.village,
      phone_number: farmer.phone_number,
      assigned_center: assignedCenter || `${farmer.village} Milk Collection Center`,
      password_hash: '',
      active_session_count: 0,
      status: 'active',
      created_at: new Date().toISOString(),
    };
    db.milk_takers.push(newTaker);
    const log = addAuditLog(
      'admin',
      'admin',
      'MILK_TAKER_CREATED',
      'milk_taker',
      newTaker.milk_taker_id,
      `Authorized ${farmer.full_name} (${farmer.farmer_id})`
    );
    const saved = await persistChanges({ farmer, milkTaker: newTaker, auditLog: log });
    if (!saved.ok) {
      db.milk_takers = db.milk_takers.filter((mt) => mt.milk_taker_id !== newTaker.milk_taker_id);
      if (createdNewFarmer) {
        db.farmers = db.farmers.filter((f) => f.farmer_id !== farmer!.farmer_id);
      }
      res.status(500).json({ error: `Unable to save Milk Taker to database: ${saved.error}` });
      return;
    }
    res.status(201).json({ milkTaker: sanitizeMilkTaker(newTaker) });
  });

  app.patch('/api/admin/milk-takers/:id', requireAuth(['admin']), async (req, res) => {
    await refreshFromSupabase();
    const db = getDb();
    const mt = db.milk_takers.find((m) => m.milk_taker_id === req.params.id);
    if (!mt) {
      res.status(404).json({ error: 'Milk taker not found.' });
      return;
    }
    if (req.body?.status === 'active' || req.body?.status === 'inactive') {
      mt.status = req.body.status;
      if (mt.status === 'inactive') {
        for (const s of db.milk_sessions) {
          if (s.role === 'milk_taker' && s.user_id === mt.milk_taker_id && !s.revoked) {
            s.revoked = true;
            await persistChanges({ session: s });
          }
        }
        syncMilkTakerSessionCounts();
      }
    }
    if (typeof req.body?.assigned_center === 'string' && req.body.assigned_center.trim()) {
      mt.assigned_center = req.body.assigned_center.trim();
    }
    const linkedFarmer = db.farmers.find((f) => f.farmer_id === mt.linked_farmer_id);
    const log = addAuditLog(
      'admin',
      'admin',
      'MILK_TAKER_UPDATED',
      'milk_taker',
      mt.milk_taker_id,
      `Status=${mt.status}, Center=${mt.assigned_center}`
    );
    const saved = await persistChanges({ farmer: linkedFarmer, milkTaker: mt, auditLog: log });
    if (!saved.ok) {
      res.status(500).json({ error: `Unable to update Milk Taker in database: ${saved.error}` });
      return;
    }
    res.json({ milkTaker: sanitizeMilkTaker(mt) });
  });

  app.patch('/api/admin/records/:recordId', requireAuth(['admin']), async (req, res) => {
    const db = getDb();
    const record = db.daily_milk_records.find((r) => r.record_id === req.params.recordId);
    if (!record) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }

    const litres = Number(req.body?.litres ?? record.litres);
    const fat = Number(req.body?.fat ?? record.fat);
    const snf = Number(req.body?.snf ?? record.snf);
    const reason = String(req.body?.reason || 'Admin correction').trim();

    if (!Number.isFinite(litres) || litres <= 0 || !Number.isFinite(fat) || !Number.isFinite(snf)) {
      res.status(400).json({ error: 'Invalid numeric values for litres, FAT, or SNF.' });
      return;
    }

    const rule =
      db.pricing_rules.find((r) => r.version === record.pricing_rule_version) ||
      getActivePricingRule();
    const calc = calculateMilkPricing(litres, fat, snf, rule);

    const prevSummary = `${record.litres}L / ${record.fat}% FAT / ${record.snf}% SNF`;
    record.litres = Math.round(litres * 100) / 100;
    record.fat = Math.round(fat * 10) / 10;
    record.snf = Math.round(snf * 10) / 10;
    Object.assign(record, calc);
    if (req.body?.clearFlag) {
      record.is_flagged = false;
      record.flag_reason = '';
    }
    record.remarks = String(req.body?.remarks ?? record.remarks);
    record.updated_at = new Date().toISOString();

    recomputeAllMonthlySummaries(record.farmer_id);
    const log = addAuditLog(
      'admin',
      'admin',
      'RECORD_CORRECTED',
      'daily_milk_record',
      record.record_id,
      `Corrected from [${prevSummary}] to [${record.litres}L / ${record.fat}% FAT / ${record.snf}% SNF]. Reason: ${reason}`
    );
    await persistChanges({ record, summariesForFarmer: record.farmer_id, auditLog: log });
    res.json({ record });
  });

  app.post('/api/admin/pricing-rules', requireAuth(['admin']), async (req, res) => {
    const db = getDb();
    const baseRate = Number(req.body?.base_rate);
    const fatRate = Number(req.body?.fat_rate);
    const snfRate = Number(req.body?.snf_rate);
    const incentiveAmount = Number(req.body?.incentive_amount);
    const minFat = Number(req.body?.min_fat);
    const minSnf = Number(req.body?.min_snf);
    const effectiveDate = String(req.body?.effective_date || new Date().toISOString().slice(0, 10));
    const notes = String(req.body?.notes || '').trim();

    if (
      !Number.isFinite(baseRate) ||
      baseRate <= 0 ||
      !Number.isFinite(fatRate) ||
      !Number.isFinite(snfRate) ||
      !Number.isFinite(incentiveAmount)
    ) {
      res.status(400).json({ error: 'All pricing formula parameters must be valid numbers.' });
      return;
    }

    const nextVersion = db.pricing_rules.reduce((m, r) => Math.max(m, r.version), 0) + 1;
    for (const r of db.pricing_rules) {
      r.is_active = false;
    }

    const newRule: PricingRule = {
      rule_id: `RULE-V${nextVersion}-${Date.now()}`,
      version: nextVersion,
      base_rate: baseRate,
      fat_rate: fatRate,
      snf_rate: snfRate,
      incentive_amount: incentiveAmount,
      min_fat: minFat || 3.5,
      min_snf: minSnf || 8.5,
      min_fat_normal: Number(req.body?.min_fat_normal ?? 2.5),
      max_fat_normal: Number(req.body?.max_fat_normal ?? 9.5),
      min_snf_normal: Number(req.body?.min_snf_normal ?? 7.0),
      max_snf_normal: Number(req.body?.max_snf_normal ?? 10.5),
      effective_date: effectiveDate,
      is_active: true,
      notes: notes || `Updated KMF pricing rule v${nextVersion}`,
    };

    db.pricing_rules.push(newRule);
    const log = addAuditLog(
      'admin',
      'admin',
      'PRICING_RULE_ACTIVATED',
      'pricing_rule',
      newRule.rule_id,
      `v${nextVersion}: Base ₹${baseRate}/L + Incentive ₹${incentiveAmount}/L effective ${effectiveDate}`
    );
    await persistChanges({ pricingRules: db.pricing_rules, auditLog: log });
    res.status(201).json({ pricingRule: newRule });
  });

  app.post('/api/admin/doctors', requireAuth(['admin']), async (req, res) => {
    const db = getDb();
    const name = String(req.body?.name || '').trim();
    const village = String(req.body?.village || '').trim();
    const district = String(req.body?.district || '').trim();
    const phone = String(req.body?.phone_number || '').trim();
    if (!name || !village || !district || !isValidIndianPhone(phone)) {
      res.status(400).json({ error: 'Provide valid doctor name, village, district, and 10-digit phone.' });
      return;
    }

    const doc: Doctor = {
      doctor_id: `DOC-${Date.now()}`,
      name,
      specialization: String(req.body?.specialization || 'Veterinary Physician').trim(),
      clinic_area: String(req.body?.clinic_area || `${village} Veterinary Center`).trim(),
      village,
      district,
      phone_number: normalizePhone(phone),
      availability_timing: String(req.body?.availability_timing || '9:00 AM – 6:00 PM').trim(),
      services_offered: Array.isArray(req.body?.services_offered)
        ? req.body.services_offered.map((s: unknown) => String(s).trim()).filter(Boolean)
        : String(req.body?.services_offered || 'General Checkup, Vaccination')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
      is_active: true,
    };

    db.doctors.unshift(doc);
    const log = addAuditLog('admin', 'admin', 'DOCTOR_ADDED', 'doctor', doc.doctor_id, `Added ${doc.name} (${doc.village})`);
    await persistChanges({ doctor: doc, auditLog: log });
    res.status(201).json({ doctor: doc });
  });

  app.delete('/api/admin/doctors/:doctorId', requireAuth(['admin']), async (req, res) => {
    const db = getDb();
    const doctorId = String(req.params.doctorId || '');
    db.doctors = db.doctors.filter((d) => d.doctor_id !== doctorId);
    const log = addAuditLog('admin', 'admin', 'DOCTOR_DELETED', 'doctor', doctorId, 'Removed doctor directory entry');
    await persistChanges({ deletedDoctorId: doctorId, auditLog: log });
    res.json({ ok: true });
  });

  app.post('/api/admin/recommendations', requireAuth(['admin']), async (req, res) => {
    const db = getDb();
    const titleEn = String(req.body?.title_en || '').trim();
    const titleKn = String(req.body?.title_kn || '').trim() || titleEn;
    const descEn = String(req.body?.description_en || '').trim();
    const descKn = String(req.body?.description_kn || '').trim() || descEn;
    const category = (['health', 'nutrition', 'vaccination', 'scheme'].includes(req.body?.category)
      ? req.body.category
      : 'health') as Recommendation['category'];

    if (!titleEn || !descEn) {
      res.status(400).json({ error: 'Title and description are required.' });
      return;
    }

    const rec: Recommendation = {
      recommendation_id: `REC-${Date.now()}`,
      category,
      title_en: titleEn,
      title_kn: titleKn,
      description_en: descEn,
      description_kn: descKn,
      image_key: category === 'nutrition' ? 'nutrition' : 'vet',
      effective_date: new Date().toISOString().slice(0, 10),
      is_active: true,
    };
    db.recommendations.unshift(rec);
    const log = addAuditLog('admin', 'admin', 'RECOMMENDATION_ADDED', 'recommendation', rec.recommendation_id, titleEn);
    await persistChanges({ recommendation: rec, auditLog: log });
    res.status(201).json({ recommendation: rec });
  });

  app.delete('/api/admin/recommendations/:id', requireAuth(['admin']), async (req, res) => {
    const db = getDb();
    const id = String(req.params.id || '');
    db.recommendations = db.recommendations.filter((r) => r.recommendation_id !== id);
    const log = addAuditLog('admin', 'admin', 'RECOMMENDATION_DELETED', 'recommendation', id, 'Removed recommendation');
    await persistChanges({ deletedRecommendationId: id, auditLog: log });
    res.json({ ok: true });
  });

  app.post('/api/admin/sessions/:sessionId/revoke', requireAuth(['admin']), async (req, res) => {
    const db = getDb();
    const session = db.milk_sessions.find((s) => s.session_id === req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    session.revoked = true;
    syncMilkTakerSessionCounts();
    const log = addAuditLog(
      'admin',
      'admin',
      'SESSION_REVOKED',
      'milk_session',
      session.session_id,
      `Revoked ${session.role} session for ${session.user_id}`
    );
    await persistChanges({ session, auditLog: log });
    res.json({ ok: true });
  });

  app.patch('/api/admin/settings', requireAuth(['admin']), async (req, res) => {
    const db = getDb();
    if (req.body?.session_overflow_policy === 'block_new' || req.body?.session_overflow_policy === 'logout_oldest') {
      db.app_settings.session_overflow_policy = req.body.session_overflow_policy;
    }
    if (typeof req.body?.allow_duplicate_correction_with_permission === 'boolean') {
      db.app_settings.allow_duplicate_correction_with_permission =
        req.body.allow_duplicate_correction_with_permission;
    }
    const log = addAuditLog(
      'admin',
      'admin',
      'SETTINGS_UPDATED',
      'app_settings',
      'core',
      `overflow=${db.app_settings.session_overflow_policy}`
    );
    await persistChanges({ settings: true, auditLog: log });
    res.json({ settings: db.app_settings });
  });

  app.get('/api/admin/export/csv', requireAuth(['admin']), (_req, res) => {
    const db = getDb();
    const headers = [
      'Record ID',
      'Farmer ID',
      'Farmer Name',
      'Village',
      'District',
      'Milk Taker ID',
      'Date',
      'Shift',
      'Litres',
      'FAT %',
      'SNF %',
      'Rate/L (INR)',
      'Incentive/L (INR)',
      'Final Payment (INR)',
      'Rule Version',
      'Flagged',
    ];
    const rows = db.daily_milk_records.map((r) => {
      const f = db.farmers.find((x) => x.farmer_id === r.farmer_id);
      return [
        r.record_id,
        r.farmer_id,
        f?.full_name || '',
        f?.village || '',
        f?.district || '',
        r.milk_taker_id,
        r.date,
        r.shift,
        r.litres,
        r.fat,
        r.snf,
        r.price_per_litre,
        r.incentive_per_litre,
        r.final_payment,
        r.pricing_rule_version,
        r.is_flagged ? 'YES' : 'NO',
      ]
        .map(sanitizeCsvCell)
        .join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ksheerasetu-milk-records.csv"');
    res.send(csv);
  });

  // Vite dev middleware or static dist serving
  const { createServer: createHttpServer } = await import('node:http');
  const httpServer = createHttpServer(app);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    if (hmrDisabled) {
      // Prevent browser /@vite/client from attempting dead WebSocket connections when HMR is disabled
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(
          `export function createHotContext() { return { data: {}, accept() {}, dispose() {}, prune() {}, invalidate() {}, on() {}, off() {}, send() {} }; }
export function updateStyle(id, content) {
  let style = document.querySelector('style[data-vite-dev-id="' + id + '"]');
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = document.querySelector('style[data-vite-dev-id="' + id + '"]');
  if (style) style.remove();
}
export function injectQuery(url) { return url; }
`
        );
      });
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`KsheeraSetu server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start KsheeraSetu server:', err);
  process.exit(1);
});
