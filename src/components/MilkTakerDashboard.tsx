import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Languages,
  LogOut,
  RefreshCw,
  Search,
  UserCheck,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { t } from '../i18n/translations';
import type {
  DailyMilkRecord,
  LanguageCode,
  MilkTakerProfile,
  OfflineMilkDraft,
  PricingRule,
  ShiftType,
} from '../types';
import { apiFetch, calculateClientMilkPreview } from '../utils/api';

const OFFLINE_QUEUE_KEY = 'ksheerasetu_offline_milk_queue';

interface MilkTakerDashboardProps {
  token: string;
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  sessionNotice?: string;
  onLogout: () => void;
}

interface VerifiedFarmerLookup {
  farmer_id: string;
  full_name: string;
  village: string;
  district: string;
  status: string;
}

export const MilkTakerDashboard: React.FC<MilkTakerDashboardProps> = ({
  token,
  lang,
  setLang,
  sessionNotice,
  onLogout,
}) => {
  const isOnline = useOnlineStatus();
  const [milkTaker, setMilkTaker] = useState<MilkTakerProfile | null>(null);
  const [activeRule, setActiveRule] = useState<PricingRule | null>(null);
  const [records, setRecords] = useState<DailyMilkRecord[]>([]);
  const [offlineQueue, setOfflineQueue] = useState<OfflineMilkDraft[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      return raw ? (JSON.parse(raw) as OfflineMilkDraft[]) : [];
    } catch {
      return [];
    }
  });

  // Lookup & Form state
  const [farmerIdInput, setFarmerIdInput] = useState('16-577501-000123');
  const [verifiedFarmer, setVerifiedFarmer] = useState<VerifiedFarmerLookup | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shift, setShift] = useState<ShiftType>('morning');
  const [litres, setLitres] = useState('5.0');
  const [fat, setFat] = useState('3.8');
  const [snf, setSnf] = useState('8.6');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState('');
  const [submitError, setSubmitError] = useState('');

  const loadMyRecords = async () => {
    try {
      const res = await apiFetch<{
        milkTaker: MilkTakerProfile | null;
        activePricingRule: PricingRule;
        records: DailyMilkRecord[];
      }>('/api/milk-taker/my-records', { token });
      setMilkTaker(res.milkTaker);
      setActiveRule(res.activePricingRule);
      setRecords(res.records);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to load center records');
    }
  };

  useEffect(() => {
    loadMyRecords();
  }, [token]);

  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(offlineQueue));
    } catch {
      // Ignore storage quota issues
    }
  }, [offlineQueue]);

  // Auto-sync when connectivity returns
  useEffect(() => {
    if (isOnline && offlineQueue.length > 0) {
      syncOfflineEntries();
    }
  }, [isOnline]);

  const handleLookupFarmer = async () => {
    setLookupError('');
    setVerifiedFarmer(null);
    try {
      const res = await apiFetch<VerifiedFarmerLookup>(
        `/api/milk-taker/farmer/${encodeURIComponent(farmerIdInput.trim())}`,
        { token }
      );
      setVerifiedFarmer(res);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Farmer ID not found');
    }
  };

  const liveCalc = useMemo(() => {
    if (!activeRule) return null;
    const l = Number(litres);
    const f = Number(fat);
    const s = Number(snf);
    if (!Number.isFinite(l) || !Number.isFinite(f) || !Number.isFinite(s) || l <= 0) return null;
    return calculateClientMilkPreview(l, f, s, activeRule);
  }, [litres, fat, snf, activeRule]);

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitMessage('');

    if (!verifiedFarmer) {
      setSubmitError('Please verify the Farmer ID first.');
      return;
    }

    const payload = {
      farmer_id: verifiedFarmer.farmer_id,
      date,
      shift,
      litres: Number(litres),
      fat: Number(fat),
      snf: Number(snf),
      remarks,
    };

    if (!isOnline) {
      const draft: OfflineMilkDraft = {
        local_id: `OFF-${Date.now()}`,
        farmer_name: verifiedFarmer.full_name,
        ...payload,
        created_at: new Date().toISOString(),
      };
      setOfflineQueue((prev) => [draft, ...prev]);
      setSubmitMessage('Saved locally in Offline Queue. Will sync automatically when online.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ record: DailyMilkRecord }>('/api/milk-taker/records', {
        method: 'POST',
        token,
        body: payload,
      });
      setRecords((prev) => [res.record, ...prev]);
      setSubmitMessage(
        `Saved ${res.record.litres}L for ${verifiedFarmer.full_name} — ₹${res.record.final_payment.toFixed(2)} credited immediately.`
      );
      setRemarks('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save entry');
    } finally {
      setSubmitting(false);
    }
  };

  const saveDraftOfflineManually = () => {
    if (!verifiedFarmer) {
      setSubmitError('Verify Farmer ID before saving a draft.');
      return;
    }
    const draft: OfflineMilkDraft = {
      local_id: `OFF-${Date.now()}`,
      farmer_id: verifiedFarmer.farmer_id,
      farmer_name: verifiedFarmer.full_name,
      date,
      shift,
      litres: Number(litres) || 0,
      fat: Number(fat) || 0,
      snf: Number(snf) || 0,
      remarks,
      created_at: new Date().toISOString(),
    };
    setOfflineQueue((prev) => [draft, ...prev]);
    setSubmitMessage('Entry queued offline on this device.');
  };

  const syncOfflineEntries = async () => {
    if (!isOnline || offlineQueue.length === 0) return;
    const remaining: OfflineMilkDraft[] = [];
    let syncedCount = 0;

    for (const draft of offlineQueue) {
      try {
        const res = await apiFetch<{ record: DailyMilkRecord }>('/api/milk-taker/records', {
          method: 'POST',
          token,
          body: {
            farmer_id: draft.farmer_id,
            date: draft.date,
            shift: draft.shift,
            litres: draft.litres,
            fat: draft.fat,
            snf: draft.snf,
            remarks: draft.remarks,
          },
        });
        setRecords((prev) => [res.record, ...prev]);
        syncedCount++;
      } catch {
        remaining.push(draft);
      }
    }

    setOfflineQueue(remaining);
    if (syncedCount > 0) {
      setSubmitMessage(`Synced ${syncedCount} offline entry(ies) to the database.`);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FBF6] text-[#142817]">
      <header className="sticky top-0 z-30 border-b border-[#DCE8D8] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div>
            <span className="text-lg font-bold text-[#2E7D32]">{t(lang, 'brand')} Collection Desk</span>
            <p className="text-xs text-[#4B634E]">
              {milkTaker?.assigned_center || 'Village Dairy Center'} · {milkTaker?.name || ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'kn' : 'en')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs font-semibold cursor-pointer"
            >
              <Languages className="h-4 w-4 text-[#2E7D32]" />
              <span>{lang === 'en' ? 'ಕನ್ನಡ' : 'English'}</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DCE8D8] px-3 text-xs font-semibold text-[#4B634E] hover:bg-red-50 hover:text-red-700 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>{t(lang, 'signOut')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        {sessionNotice && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
            {sessionNotice}
          </div>
        )}

        {milkTaker && (
          <section className="rounded-2xl border border-[#DCE8D8] bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFF6EC] pb-3">
              <div>
                <h2 className="text-sm font-bold text-[#142817]">{milkTaker.name}</h2>
                <p className="text-xs text-[#4B634E]">{milkTaker.assigned_center}</p>
              </div>
              <span className="rounded-lg bg-[#EFF6EC] px-3 py-1 text-xs font-semibold text-[#2E7D32] capitalize">
                {milkTaker.status} Milk Taker
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div>
                <p className="text-[#4B634E]">Milk Taker ID</p>
                <p className="mt-0.5 font-mono-tabular font-bold text-[#142817]">{milkTaker.milk_taker_id}</p>
              </div>
              <div>
                <p className="text-[#4B634E]">Linked Farmer ID</p>
                <p className="mt-0.5 font-mono-tabular font-semibold text-[#142817]">{milkTaker.linked_farmer_id}</p>
              </div>
              <div>
                <p className="text-[#4B634E]">Village</p>
                <p className="mt-0.5 font-semibold text-[#142817]">{milkTaker.village}</p>
              </div>
              <div>
                <p className="text-[#4B634E]">Phone Number</p>
                <p className="mt-0.5 font-mono-tabular font-semibold text-[#142817]">{milkTaker.phone_number}</p>
              </div>
            </div>
          </section>
        )}

        {/* Offline Queue Status */}
        {offlineQueue.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4">
            <div className="flex items-center gap-2.5 text-xs font-semibold text-amber-900">
              <CloudOff className="h-4 w-4" />
              <span>
                {t(lang, 'pendingOfflineCount')}: {offlineQueue.length}
              </span>
            </div>
            <button
              type="button"
              disabled={!isOnline}
              onClick={syncOfflineEntries}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#2E7D32] px-4 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t(lang, 'syncOfflineNow')}</span>
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Milk Entry Form */}
          <section className="rounded-2xl border border-[#DCE8D8] bg-white p-5 sm:p-6 lg:col-span-6">
            <h1 className="text-lg font-bold text-[#142817]">Daily Milk Collection Entry</h1>
            <p className="mt-1 text-xs text-[#4B634E]">
              Step 1: Verify Farmer ID · Step 2: Enter Litres, FAT % &amp; SNF %
            </p>

            {/* Farmer Lookup */}
            <div className="mt-4 flex gap-2">
              <input
                type="text"
                value={farmerIdInput}
                onChange={(e) => setFarmerIdInput(e.target.value)}
                placeholder="16-577501-000123"
                className="flex-1 min-h-[46px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm font-mono-tabular outline-none focus:border-[#2E7D32]"
              />
              <button
                type="button"
                onClick={handleLookupFarmer}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#2E7D32] px-4 text-sm font-semibold text-white hover:bg-[#236326] whitespace-nowrap cursor-pointer"
              >
                <Search className="h-4 w-4" />
                <span>{t(lang, 'verifyFarmerId')}</span>
              </button>
            </div>

            {lookupError && (
              <p className="mt-2 text-xs font-medium text-red-700">{lookupError}</p>
            )}

            {verifiedFarmer && (
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-[#A8E6A3] bg-[#EFF6EC] px-4 py-3">
                <UserCheck className="h-5 w-5 shrink-0 text-[#2E7D32]" />
                <div>
                  <p className="text-sm font-bold text-[#142817]">{verifiedFarmer.full_name}</p>
                  <p className="text-xs text-[#334D36]">
                    {verifiedFarmer.village}, {verifiedFarmer.district} ·{' '}
                    <span className="font-mono-tabular">{verifiedFarmer.farmer_id}</span>
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleSaveEntry} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334D36]">
                    {t(lang, 'dateCol')}
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334D36]">
                    {t(lang, 'shiftCol')}
                  </label>
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#EFF6EC] p-1">
                    <button
                      type="button"
                      onClick={() => setShift('morning')}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                        shift === 'morning' ? 'bg-[#2E7D32] text-white' : 'text-[#4B634E]'
                      }`}
                    >
                      {t(lang, 'morning')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShift('evening')}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer ${
                        shift === 'evening' ? 'bg-[#2E7D32] text-white' : 'text-[#4B634E]'
                      }`}
                    >
                      {t(lang, 'evening')}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334D36]">
                    {t(lang, 'qtyCol')}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={litres}
                    onChange={(e) => setLitres(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-base font-bold font-mono-tabular outline-none focus:border-[#2E7D32]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334D36]">
                    {t(lang, 'fatCol')}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    max="15"
                    required
                    value={fat}
                    onChange={(e) => setFat(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-base font-bold font-mono-tabular outline-none focus:border-[#2E7D32]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334D36]">
                    {t(lang, 'snfCol')}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="4"
                    max="15"
                    required
                    value={snf}
                    onChange={(e) => setSnf(e.target.value)}
                    className="w-full min-h-[48px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-base font-bold font-mono-tabular outline-none focus:border-[#2E7D32]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#334D36]">
                  Remarks (optional)
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Clean sample, morning collection"
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm outline-none"
                />
              </div>

              {/* Live Price Preview */}
              {liveCalc && activeRule && (
                <div className="rounded-2xl border border-[#A8E6A3] bg-[#EFF6EC] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#334D36]">
                    <span>
                      Base ₹{activeRule.base_rate.toFixed(2)} + FAT ({liveCalc.fatBonusPerL >= 0 ? '+' : ''}
                      ₹{liveCalc.fatBonusPerL.toFixed(2)}) + SNF ({liveCalc.snfBonusPerL >= 0 ? '+' : ''}
                      ₹{liveCalc.snfBonusPerL.toFixed(2)})
                    </span>
                    <span className="font-mono-tabular font-semibold">
                      ₹{liveCalc.pricePerLitre.toFixed(2)}/L
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#2E7D32]">
                    <span>State Incentive (₹{activeRule.incentive_amount.toFixed(2)}/L)</span>
                    <span className="font-mono-tabular font-semibold">
                      +₹{liveCalc.totalIncentive.toFixed(2)}
                    </span>
                  </div>
                  <div className="border-t border-[#CDE4C8] pt-2 flex items-center justify-between">
                    <span className="text-sm font-bold text-[#142817]">Calculated Final Payment</span>
                    <span className="text-xl font-bold text-[#2E7D32] font-mono-tabular">
                      ₹{liveCalc.finalPayment.toFixed(2)}
                    </span>
                  </div>
                  {liveCalc.abnormal && (
                    <div className="flex items-center gap-2 rounded-lg bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>Abnormal FAT/SNF value — entry will be flagged for Admin review.</span>
                    </div>
                  )}
                </div>
              )}

              {submitError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                  {submitError}
                </div>
              )}
              {submitMessage && (
                <div className="flex items-center gap-2 rounded-xl border border-[#A8E6A3] bg-[#EFF6EC] px-4 py-3 text-xs font-semibold text-[#1B4D1E]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2E7D32]" />
                  <span>{submitMessage}</span>
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="submit"
                  disabled={submitting || !verifiedFarmer}
                  className="flex-1 min-h-[48px] rounded-xl bg-[#2E7D32] px-4 text-sm font-semibold text-white hover:bg-[#236326] disabled:opacity-50 cursor-pointer"
                >
                  {isOnline ? t(lang, 'saveMilkEntry') : t(lang, 'saveOfflineDraft')}
                </button>
                {isOnline && (
                  <button
                    type="button"
                    onClick={saveDraftOfflineManually}
                    className="min-h-[48px] rounded-xl border border-[#DCE8D8] bg-white px-4 text-xs font-semibold text-[#4B634E] hover:bg-[#F8FBF6] cursor-pointer"
                  >
                    {t(lang, 'saveOfflineDraft')}
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* Recent Entries Logged */}
          <section className="rounded-2xl border border-[#DCE8D8] bg-white p-5 sm:p-6 lg:col-span-6">
            <h2 className="text-base font-bold text-[#142817]">{t(lang, 'recentCenterEntries')}</h2>
            <p className="mt-1 text-xs text-[#4B634E]">
              Saved records appear instantly on the respective farmer&apos;s dashboard.
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE8D8] text-[#4B634E]">
                    <th className="py-2 pr-2 font-medium">Farmer</th>
                    <th className="py-2 pr-2 font-medium">Date / Shift</th>
                    <th className="py-2 pr-2 text-right font-medium">Qty</th>
                    <th className="py-2 pr-2 text-right font-medium">FAT/SNF</th>
                    <th className="py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {records.slice(0, 15).map((r) => (
                    <tr key={r.record_id} className="border-b border-[#EFF6EC]">
                      <td className="py-2.5 pr-2">
                        <p className="font-semibold text-[#142817]">{r.farmer_name || r.farmer_id}</p>
                        <p className="font-mono-tabular text-[11px] text-[#4B634E]">{r.farmer_id}</p>
                      </td>
                      <td className="py-2.5 pr-2 font-mono-tabular">
                        {r.date} · {r.shift === 'morning' ? 'AM' : 'PM'}
                      </td>
                      <td className="py-2.5 pr-2 text-right font-mono-tabular font-semibold">
                        {r.litres.toFixed(1)}L
                      </td>
                      <td className="py-2.5 pr-2 text-right font-mono-tabular">
                        {r.fat.toFixed(1)} / {r.snf.toFixed(1)}
                      </td>
                      <td className="py-2.5 text-right font-mono-tabular font-bold text-[#2E7D32]">
                        ₹{r.final_payment.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
