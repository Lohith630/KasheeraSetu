import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Edit3,
  Languages,
  LogOut,
  Plus,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type {
  ActiveSession,
  AuditLog,
  DailyMilkRecord,
  Doctor,
  FarmerProfile,
  KarnatakaDistrict,
  LanguageCode,
  MilkTakerProfile,
  MonthlyMilkSummary,
  PricingRule,
  Recommendation,
} from '../types';
import { apiFetch } from '../utils/api';

type AdminTab = 'overview' | 'farmers' | 'milk_takers' | 'records' | 'pricing' | 'health_dir' | 'security';

interface AdminOverviewResponse {
  storage: {
    storageMode: string;
    supabaseConfigured: boolean;
    supabaseReady: boolean;
    message: string;
  };
  farmers: FarmerProfile[];
  milkTakers: MilkTakerProfile[];
  pricingRules: PricingRule[];
  activePricingRule: PricingRule;
  records: DailyMilkRecord[];
  summaries: MonthlyMilkSummary[];
  doctors: Doctor[];
  recommendations: Recommendation[];
  sessions: ActiveSession[];
  auditLogs: AuditLog[];
  settings: {
    max_milk_taker_sessions: number;
    session_overflow_policy: 'logout_oldest' | 'block_new';
    allow_duplicate_correction_with_permission: boolean;
  };
  schemaSql: string;
}

interface AdminDashboardProps {
  token: string;
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  districts: KarnatakaDistrict[];
  onLogout: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  token,
  lang,
  setLang,
  districts,
  onLogout,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Search & reports grouping
  const [farmerSearch, setFarmerSearch] = useState('');
  const [reportGroup, setReportGroup] = useState<'village' | 'district' | 'milk_taker' | 'farmer'>('village');

  // Add Farmer form
  const [newFarmerName, setNewFarmerName] = useState('');
  const [newFarmerPhone, setNewFarmerPhone] = useState('');
  const [newFarmerVillage, setNewFarmerVillage] = useState('');
  const [newFarmerDistrict, setNewFarmerDistrict] = useState('Chitradurga');
  const [newFarmerPin, setNewFarmerPin] = useState('577501');

  // Add Milk Taker form & inline center edit
  const [mtAssignMode, setMtAssignMode] = useState<'existing' | 'new'>('existing');
  const [mtFarmerId, setMtFarmerId] = useState('');
  const [mtCenter, setMtCenter] = useState('');
  const [mtNewName, setMtNewName] = useState('');
  const [mtNewPhone, setMtNewPhone] = useState('');
  const [mtNewVillage, setMtNewVillage] = useState('');
  const [mtNewDistrict, setMtNewDistrict] = useState('Chitradurga');
  const [mtNewPin, setMtNewPin] = useState('577501');
  const [editingTakerId, setEditingTakerId] = useState<string | null>(null);
  const [editingCenterName, setEditingCenterName] = useState('');

  // Record Correction modal
  const [editingRecord, setEditingRecord] = useState<DailyMilkRecord | null>(null);
  const [corrLitres, setCorrLitres] = useState('');
  const [corrFat, setCorrFat] = useState('');
  const [corrSnf, setCorrSnf] = useState('');
  const [corrReason, setCorrReason] = useState('');

  // Pricing Rule form
  const [baseRate, setBaseRate] = useState('42');
  const [fatRate, setFatRate] = useState('3.5');
  const [snfRate, setSnfRate] = useState('2.5');
  const [incentiveAmt, setIncentiveAmt] = useState('5');
  const [minFat, setMinFat] = useState('3.5');
  const [minSnf, setMinSnf] = useState('8.5');
  const [effectiveDate, setEffectiveDate] = useState('2026-11-01');
  const [ruleNotes, setRuleNotes] = useState('');

  // Add Doctor form
  const [docName, setDocName] = useState('');
  const [docSpec, setDocSpec] = useState('Veterinary Officer');
  const [docClinic, setDocClinic] = useState('');
  const [docVillage, setDocVillage] = useState('');
  const [docDistrict, setDocDistrict] = useState('Chitradurga');
  const [docPhone, setDocPhone] = useState('');
  const [docTiming, setDocTiming] = useState('9:00 AM – 6:00 PM');
  const [docServices, setDocServices] = useState('Checkup, Vaccination, Mastitis Care');

  // Add Recommendation form
  const [recCat, setRecCat] = useState<'health' | 'nutrition' | 'vaccination' | 'scheme'>('health');
  const [recTitleEn, setRecTitleEn] = useState('');
  const [recTitleKn, setRecTitleKn] = useState('');
  const [recDescEn, setRecDescEn] = useState('');
  const [recDescKn, setRecDescKn] = useState('');

  const [copiedSql, setCopiedSql] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AdminOverviewResponse>('/api/admin/overview', { token });
      setData(res);
      setBaseRate(String(res.activePricingRule.base_rate));
      setFatRate(String(res.activePricingRule.fat_rate));
      setSnfRate(String(res.activePricingRule.snf_rate));
      setIncentiveAmt(String(res.activePricingRule.incentive_amount));
      setMinFat(String(res.activePricingRule.min_fat));
      setMinSnf(String(res.activePricingRule.min_snf));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, [token]);

  const flaggedRecords = useMemo(
    () => (data ? data.records.filter((r) => r.is_flagged) : []),
    [data]
  );

  const monthlyGroupedReport = useMemo(() => {
    if (!data) return [];
    const map = new Map<string, { label: string; litres: number; payout: number; count: number }>();
    for (const r of data.records) {
      const farmer = data.farmers.find((f) => f.farmer_id === r.farmer_id);
      let key = r.farmer_id;
      let label = `${farmer?.full_name || r.farmer_id} (${r.farmer_id})`;
      if (reportGroup === 'village') {
        key = farmer?.village || 'Unknown';
        label = `${key} (${farmer?.district || ''})`;
      } else if (reportGroup === 'district') {
        key = farmer?.district || 'Unknown';
        label = key;
      } else if (reportGroup === 'milk_taker') {
        key = r.milk_taker_id;
        label = r.milk_taker_id;
      }
      const prev = map.get(key) || { label, litres: 0, payout: 0, count: 0 };
      prev.litres += r.litres;
      prev.payout += r.final_payment;
      prev.count += 1;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.litres - a.litres);
  }, [data, reportGroup]);

  const handleExportCsv = async () => {
    try {
      const res = await fetch('/api/admin/export/csv', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const csv = await res.text();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ksheerasetu-all-milk-records.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('CSV export failed');
    }
  };

  const handleAddFarmer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ farmer: FarmerProfile }>('/api/admin/farmers', {
        method: 'POST',
        token,
        body: {
          full_name: newFarmerName,
          phone_number: newFarmerPhone,
          village: newFarmerVillage,
          district: newFarmerDistrict,
          pin_code: newFarmerPin,
        },
      });
      setNotice(`Registered farmer ${res.farmer.full_name} with ID ${res.farmer.farmer_id}`);
      setNewFarmerName('');
      setNewFarmerPhone('');
      setNewFarmerVillage('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create farmer');
    }
  };

  const handleToggleFarmerStatus = async (farmer: FarmerProfile) => {
    try {
      await apiFetch(`/api/admin/farmers/${encodeURIComponent(farmer.farmer_id)}`, {
        method: 'PATCH',
        token,
        body: { status: farmer.status === 'active' ? 'inactive' : 'active' },
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleAddMilkTaker = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (mtAssignMode === 'existing' && !mtFarmerId) {
      setError('Please select a registered farmer to assign as Milk Taker.');
      return;
    }

    try {
      const payload =
        mtAssignMode === 'existing'
          ? { linked_farmer_id: mtFarmerId, assigned_center: mtCenter }
          : {
              full_name: mtNewName,
              phone_number: mtNewPhone,
              village: mtNewVillage,
              district: mtNewDistrict,
              pin_code: mtNewPin,
              assigned_center: mtCenter || `${mtNewVillage} Milk Collection Center`,
            };

      const res = await apiFetch<{ milkTaker: MilkTakerProfile }>('/api/admin/milk-takers', {
        method: 'POST',
        token,
        body: payload,
      });
      setNotice(
        `Assigned ${res.milkTaker.name} (${res.milkTaker.milk_taker_id}) — Login ID: ${res.milkTaker.linked_farmer_id} at ${res.milkTaker.assigned_center}.`
      );
      setMtFarmerId('');
      setMtCenter('');
      setMtNewName('');
      setMtNewPhone('');
      setMtNewVillage('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign milk taker');
    }
  };

  const handleAssignFarmerAsMilkTaker = async (farmer: FarmerProfile) => {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ milkTaker: MilkTakerProfile }>('/api/admin/milk-takers', {
        method: 'POST',
        token,
        body: {
          linked_farmer_id: farmer.farmer_id,
          assigned_center: `${farmer.village} Milk Collection Center`,
        },
      });
      setNotice(
        `Assigned ${farmer.full_name} (${farmer.farmer_id}) as active Milk Taker (${res.milkTaker.milk_taker_id}).`
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign milk taker');
    }
  };

  const handleToggleMilkTakerStatus = async (mt: MilkTakerProfile) => {
    setError('');
    setNotice('');
    try {
      const nextStatus = mt.status === 'active' ? 'inactive' : 'active';
      await apiFetch(`/api/admin/milk-takers/${encodeURIComponent(mt.milk_taker_id)}`, {
        method: 'PATCH',
        token,
        body: { status: nextStatus },
      });
      setNotice(`${mt.name} (${mt.milk_taker_id}) Milk Taker access set to ${nextStatus}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update milk taker status');
    }
  };

  const handleSaveTakerCenter = async (mt: MilkTakerProfile) => {
    setError('');
    setNotice('');
    if (!editingCenterName.trim()) {
      setError('Assigned center name cannot be empty.');
      return;
    }
    try {
      await apiFetch(`/api/admin/milk-takers/${encodeURIComponent(mt.milk_taker_id)}`, {
        method: 'PATCH',
        token,
        body: { assigned_center: editingCenterName.trim() },
      });
      setEditingTakerId(null);
      setEditingCenterName('');
      setNotice(`Updated collection center for ${mt.name}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update assigned center');
    }
  };

  const handleSaveRecordCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    try {
      await apiFetch(`/api/admin/records/${encodeURIComponent(editingRecord.record_id)}`, {
        method: 'PATCH',
        token,
        body: {
          litres: Number(corrLitres),
          fat: Number(corrFat),
          snf: Number(corrSnf),
          reason: corrReason,
          clearFlag: true,
        },
      });
      setEditingRecord(null);
      setNotice('Record corrected and logged in audit trail.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Correction failed');
    }
  };

  const handlePublishPricingRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/admin/pricing-rules', {
        method: 'POST',
        token,
        body: {
          base_rate: Number(baseRate),
          fat_rate: Number(fatRate),
          snf_rate: Number(snfRate),
          incentive_amount: Number(incentiveAmt),
          min_fat: Number(minFat),
          min_snf: Number(minSnf),
          effective_date: effectiveDate,
          notes: ruleNotes,
        },
      });
      setNotice('New pricing rule activated for future milk entries.');
      setRuleNotes('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save pricing rule');
    }
  };

  const handleAddDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/doctors', {
        method: 'POST',
        token,
        body: {
          name: docName,
          specialization: docSpec,
          clinic_area: docClinic,
          village: docVillage,
          district: docDistrict,
          phone_number: docPhone,
          availability_timing: docTiming,
          services_offered: docServices,
        },
      });
      setDocName('');
      setDocClinic('');
      setDocVillage('');
      setDocPhone('');
      setNotice('Doctor added to village directory.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add doctor');
    }
  };

  const handleDeleteDoctor = async (id: string) => {
    await apiFetch(`/api/admin/doctors/${encodeURIComponent(id)}`, { method: 'DELETE', token });
    await loadOverview();
  };

  const handleAddRecommendation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/recommendations', {
        method: 'POST',
        token,
        body: {
          category: recCat,
          title_en: recTitleEn,
          title_kn: recTitleKn,
          description_en: recDescEn,
          description_kn: recDescKn,
        },
      });
      setRecTitleEn('');
      setRecTitleKn('');
      setRecDescEn('');
      setRecDescKn('');
      setNotice('Published recommendation to Farmers Health section.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish recommendation');
    }
  };

  const handleDeleteRec = async (id: string) => {
    await apiFetch(`/api/admin/recommendations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    });
    await loadOverview();
  };

  const handleRevokeSession = async (sessionId: string) => {
    await apiFetch(`/api/admin/sessions/${encodeURIComponent(sessionId)}/revoke`, {
      method: 'POST',
      token,
    });
    await loadOverview();
  };

  const handlePolicyChange = async (policy: 'logout_oldest' | 'block_new') => {
    await apiFetch('/api/admin/settings', {
      method: 'PATCH',
      token,
      body: { session_overflow_policy: policy },
    });
    await loadOverview();
  };

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-[#F8FBF6] p-8">
        <div className="mx-auto max-w-7xl space-y-4 animate-pulse">
          <div className="h-14 rounded-2xl bg-[#E4EFE0]" />
          <div className="h-72 rounded-2xl bg-[#E4EFE0]" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const totalLitresAll = data.records.reduce((s, r) => s + r.litres, 0);
  const totalPayoutAll = data.records.reduce((s, r) => s + r.final_payment, 0);

  return (
    <div className="min-h-screen bg-[#F8FBF6] text-[#142817]">
      <header className="sticky top-0 z-30 border-b border-[#DCE8D8] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div>
            <span className="text-lg font-bold text-[#2E7D32]">{t(lang, 'brand')} Admin Console</span>
            <p className="text-xs text-[#4B634E]">
              {data.storage.supabaseReady ? 'Connected: Supabase PostgreSQL' : 'Server-Persistent Mode'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2E7D32] px-3.5 text-xs font-semibold text-white hover:bg-[#236326] whitespace-nowrap cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'kn' : 'en')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DCE8D8] px-3 text-xs font-semibold cursor-pointer"
            >
              <Languages className="h-4 w-4 text-[#2E7D32]" />
              <span>{lang === 'en' ? 'ಕನ್ನಡ' : 'EN'}</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DCE8D8] px-3 text-xs font-semibold text-[#4B634E] hover:bg-red-50 hover:text-red-700 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
        {/* Sub-navigation tabs */}
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-[#EFF6EC] p-1">
          {[
            { id: 'overview', label: 'Overview & Reports' },
            { id: 'farmers', label: `Farmers (${data.farmers.length})` },
            {
              id: 'milk_takers',
              label: `Milk Takers (${data.milkTakers.filter((m) => m.status === 'active').length})`,
            },
            { id: 'records', label: `Records (${flaggedRecords.length} Flagged)` },
            { id: 'pricing', label: 'Pricing Rules' },
            { id: 'health_dir', label: 'Doctors & Health Tips' },
            { id: 'security', label: 'Sessions, Audit & Supabase' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as AdminTab)}
              className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id ? 'bg-[#2E7D32] text-white' : 'text-[#334D36] hover:bg-white/70'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}
        {notice && (
          <div className="flex items-center gap-2 rounded-xl border border-[#A8E6A3] bg-[#EFF6EC] px-4 py-3 text-xs font-semibold text-[#1B4D1E]">
            <CheckCircle2 className="h-4 w-4 text-[#2E7D32]" />
            <span>{notice}</span>
          </div>
        )}

        {/* OVERVIEW & REPORTS */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              <div className="rounded-2xl border border-[#DCE8D8] bg-white p-4">
                <p className="text-xs text-[#4B634E]">Registered Farmers</p>
                <p className="mt-1 text-2xl font-bold font-mono-tabular">{data.farmers.length}</p>
              </div>
              <div className="rounded-2xl border border-[#DCE8D8] bg-white p-4">
                <p className="text-xs text-[#4B634E]">Active Milk Takers</p>
                <p className="mt-1 text-2xl font-bold text-[#2E7D32] font-mono-tabular">
                  {data.milkTakers.filter((m) => m.status === 'active').length}
                </p>
              </div>
              <div className="rounded-2xl border border-[#DCE8D8] bg-white p-4">
                <p className="text-xs text-[#4B634E]">Total Milk Recorded</p>
                <p className="mt-1 text-2xl font-bold font-mono-tabular">
                  {totalLitresAll.toFixed(1)} L
                </p>
              </div>
              <div className="rounded-2xl border border-[#DCE8D8] bg-white p-4">
                <p className="text-xs text-[#4B634E]">Total Farmer Payouts</p>
                <p className="mt-1 text-2xl font-bold text-[#2E7D32] font-mono-tabular">
                  ₹{Math.round(totalPayoutAll).toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-2xl border border-[#DCE8D8] bg-white p-4">
                <p className="text-xs text-[#4B634E]">Flagged Entries</p>
                <p className="mt-1 text-2xl font-bold text-amber-700 font-mono-tabular">
                  {flaggedRecords.length}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#DCE8D8] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-[#142817]">Procurement Reports Breakdown</h2>
                <div className="flex gap-1 rounded-xl bg-[#EFF6EC] p-1">
                  {(['village', 'district', 'milk_taker', 'farmer'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setReportGroup(g)}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold capitalize cursor-pointer ${
                        reportGroup === g ? 'bg-white text-[#142817] shadow-xs' : 'text-[#4B634E]'
                      }`}
                    >
                      {g.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#DCE8D8] text-[#4B634E]">
                      <th className="py-2 pr-3 font-medium">Group</th>
                      <th className="py-2 pr-3 text-right font-medium">Entries</th>
                      <th className="py-2 pr-3 text-right font-medium">Total Milk</th>
                      <th className="py-2 text-right font-medium">Total Payout</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthlyGroupedReport.map((row) => (
                      <tr key={row.label} className="border-b border-[#EFF6EC]">
                        <td className="py-2.5 pr-3 font-semibold">{row.label}</td>
                        <td className="py-2.5 pr-3 text-right font-mono-tabular">{row.count}</td>
                        <td className="py-2.5 pr-3 text-right font-mono-tabular">{row.litres.toFixed(1)} L</td>
                        <td className="py-2.5 text-right font-mono-tabular font-bold text-[#2E7D32]">
                          ₹{row.payout.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* FARMERS DIRECTORY */}
        {tab === 'farmers' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 rounded-2xl border border-[#DCE8D8] bg-white p-5 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#142817]">Farmers Directory</h2>
                <input
                  type="text"
                  value={farmerSearch}
                  onChange={(e) => setFarmerSearch(e.target.value)}
                  placeholder="Search name, ID, village..."
                  className="min-h-[38px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs outline-none"
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE8D8] text-[#4B634E]">
                      <th className="py-2 pr-2 font-medium">Farmer ID</th>
                      <th className="py-2 pr-2 font-medium">Name &amp; Village</th>
                      <th className="py-2 pr-2 font-medium">Phone</th>
                      <th className="py-2 pr-2 font-medium">Milk Taker Role</th>
                      <th className="py-2 text-right font-medium">Account</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.farmers
                      .filter(
                        (f) =>
                          f.full_name.toLowerCase().includes(farmerSearch.toLowerCase()) ||
                          f.farmer_id.toLowerCase().includes(farmerSearch.toLowerCase()) ||
                          f.village.toLowerCase().includes(farmerSearch.toLowerCase())
                      )
                      .map((f) => {
                        const assignedTaker = data.milkTakers.find(
                          (mt) => mt.linked_farmer_id === f.farmer_id
                        );
                        return (
                          <tr key={f.farmer_id} className="border-b border-[#EFF6EC]">
                            <td className="py-2.5 pr-2 font-mono-tabular font-semibold whitespace-nowrap">
                              {f.farmer_id}
                            </td>
                            <td className="py-2.5 pr-2">
                              <p className="font-semibold">{f.full_name}</p>
                              <p className="text-[#4B634E]">
                                {f.village}, {f.district}
                              </p>
                            </td>
                            <td className="py-2.5 pr-2 font-mono-tabular whitespace-nowrap">
                              {f.phone_number}
                            </td>
                            <td className="py-2.5 pr-2">
                              {!assignedTaker ? (
                                <button
                                  type="button"
                                  onClick={() => handleAssignFarmerAsMilkTaker(f)}
                                  className="min-h-[32px] rounded-lg border border-[#2E7D32] px-2.5 text-xs font-semibold text-[#2E7D32] hover:bg-[#EFF6EC] cursor-pointer whitespace-nowrap"
                                >
                                  Assign Milk Taker
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleToggleMilkTakerStatus(assignedTaker)}
                                  className={`min-h-[32px] rounded-lg px-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                                    assignedTaker.status === 'active'
                                      ? 'bg-[#EFF6EC] text-[#2E7D32]'
                                      : 'bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  {assignedTaker.status === 'active'
                                    ? `Assigned (${assignedTaker.milk_taker_id})`
                                    : 'Re-Enable Milk Taker'}
                                </button>
                              )}
                            </td>
                            <td className="py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleFarmerStatus(f)}
                                className={`min-h-[32px] rounded-lg px-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                                  f.status === 'active'
                                    ? 'bg-[#EFF6EC] text-[#2E7D32]'
                                    : 'bg-red-50 text-red-700'
                                }`}
                              >
                                {f.status === 'active' ? 'Active' : 'Inactive'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-6 lg:col-span-4">
              {/* Add Farmer */}
              <form
                onSubmit={handleAddFarmer}
                className="space-y-3 rounded-2xl border border-[#DCE8D8] bg-white p-5"
              >
                <h3 className="text-sm font-bold text-[#142817]">Add New Farmer</h3>
                <input
                  type="text"
                  required
                  value={newFarmerName}
                  onChange={(e) => setNewFarmerName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="tel"
                    required
                    value={newFarmerPhone}
                    onChange={(e) => setNewFarmerPhone(e.target.value)}
                    placeholder="10-digit Phone"
                    className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs font-mono-tabular"
                  />
                  <input
                    type="text"
                    required
                    value={newFarmerPin}
                    onChange={(e) => setNewFarmerPin(e.target.value)}
                    placeholder="PIN (577501)"
                    className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs font-mono-tabular"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={newFarmerVillage}
                    onChange={(e) => setNewFarmerVillage(e.target.value)}
                    placeholder="Village"
                    className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs"
                  />
                  <select
                    value={newFarmerDistrict}
                    onChange={(e) => setNewFarmerDistrict(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-2 text-xs"
                  >
                    {districts.map((d) => (
                      <option key={d.code} value={d.name_en}>
                        {d.code} — {d.name_en}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex w-full min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#2E7D32] text-xs font-semibold text-white cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Register Farmer</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* DEDICATED MILK TAKERS MANAGEMENT TAB */}
        {tab === 'milk_takers' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Assign Farmer or New Person as Milk Taker */}
            <form
              onSubmit={handleAddMilkTaker}
              className="space-y-4 rounded-2xl border border-[#DCE8D8] bg-white p-5 lg:col-span-4 h-fit"
            >
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-[#142817]">
                  <Users className="h-4 w-4 text-[#2E7D32]" />
                  <span>Assign Milk Taker</span>
                </h2>
                <p className="mt-1 text-xs text-[#4B634E]">
                  Authorize an existing farmer or register a brand-new Milk Taker. Only active assigned Milk Takers can log in to the Milk Taker portal.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#EFF6EC] p-1">
                <button
                  type="button"
                  onClick={() => setMtAssignMode('existing')}
                  className={`min-h-[34px] rounded-lg text-xs font-semibold cursor-pointer ${
                    mtAssignMode === 'existing' ? 'bg-white text-[#142817] shadow-xs' : 'text-[#4B634E]'
                  }`}
                >
                  Existing Farmer
                </button>
                <button
                  type="button"
                  onClick={() => setMtAssignMode('new')}
                  className={`min-h-[34px] rounded-lg text-xs font-semibold cursor-pointer ${
                    mtAssignMode === 'new' ? 'bg-white text-[#142817] shadow-xs' : 'text-[#4B634E]'
                  }`}
                >
                  New Milk Taker
                </button>
              </div>

              {mtAssignMode === 'existing' ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334D36]">
                    Select Registered Farmer *
                  </label>
                  <select
                    required
                    value={mtFarmerId}
                    onChange={(e) => {
                      const selectedId = e.target.value;
                      setMtFarmerId(selectedId);
                      const f = data.farmers.find((item) => item.farmer_id === selectedId);
                      if (f) {
                        setMtCenter(`${f.village} Milk Collection Center`);
                      }
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs outline-none focus:border-[#2E7D32]"
                  >
                    <option value="">-- Choose a farmer --</option>
                    {data.farmers.map((f) => {
                      const existing = data.milkTakers.find((mt) => mt.linked_farmer_id === f.farmer_id);
                      const tag = existing
                        ? existing.status === 'active'
                          ? ' [Already Active Milk Taker]'
                          : ' [Inactive — Select to Re-activate]'
                        : '';
                      return (
                        <option
                          key={f.farmer_id}
                          value={f.farmer_id}
                          disabled={Boolean(existing && existing.status === 'active')}
                        >
                          {f.full_name} — {f.village} ({f.farmer_id}){tag}
                        </option>
                      );
                    })}
                  </select>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#334D36]">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={mtNewName}
                      onChange={(e) => setMtNewName(e.target.value)}
                      placeholder="Full Name"
                      className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs outline-none focus:border-[#2E7D32]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#334D36]">Phone *</label>
                      <input
                        type="tel"
                        required
                        value={mtNewPhone}
                        onChange={(e) => setMtNewPhone(e.target.value)}
                        placeholder="10-digit mobile"
                        className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs font-mono-tabular outline-none focus:border-[#2E7D32]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#334D36]">PIN Code *</label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={mtNewPin}
                        onChange={(e) => setMtNewPin(e.target.value)}
                        placeholder="577501"
                        className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs font-mono-tabular outline-none focus:border-[#2E7D32]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#334D36]">Village *</label>
                      <input
                        type="text"
                        required
                        value={mtNewVillage}
                        onChange={(e) => {
                          setMtNewVillage(e.target.value);
                          if (!mtCenter || mtCenter.endsWith('Milk Collection Center')) {
                            setMtCenter(e.target.value ? `${e.target.value} Milk Collection Center` : '');
                          }
                        }}
                        placeholder="Village name"
                        className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs outline-none focus:border-[#2E7D32]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#334D36]">District *</label>
                      <select
                        value={mtNewDistrict}
                        onChange={(e) => setMtNewDistrict(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-2 text-xs outline-none focus:border-[#2E7D32]"
                      >
                        {districts.map((d) => (
                          <option key={d.code} value={d.name_en}>
                            {d.code} — {d.name_en}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-[#334D36]">
                  Assigned Milk Collection Center *
                </label>
                <input
                  type="text"
                  required
                  value={mtCenter}
                  onChange={(e) => setMtCenter(e.target.value)}
                  placeholder="e.g. Holalkere Road Milk Collection Center"
                  className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs outline-none focus:border-[#2E7D32]"
                />
              </div>

              <button
                type="submit"
                className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2E7D32] text-xs font-semibold text-white hover:bg-[#236326] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>
                  {mtAssignMode === 'existing'
                    ? 'Assign & Authorize Milk Taker'
                    : 'Create & Assign New Milk Taker'}
                </span>
              </button>

              <div className="rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] p-3 text-[11px] text-[#4B634E]">
                Once assigned, the Milk Taker logs in on the <strong>Milk Taker</strong> tab using their exact{' '}
                <strong>Name</strong>, <strong>Village</strong>, and <strong>Farmer ID</strong> (or{' '}
                <strong>Milk Taker ID</strong>). Unassigned farmers are blocked.
              </div>
            </form>

            {/* Milk Takers Full Details Table */}
            <div className="space-y-4 rounded-2xl border border-[#DCE8D8] bg-white p-5 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#142817]">Authorized Milk Takers Directory</h2>
                  <p className="text-xs text-[#4B634E]">
                    Full details, assigned collection centers, active device sessions, and access control.
                  </p>
                </div>
                <span className="rounded-lg bg-[#EFF6EC] px-3 py-1 text-xs font-semibold text-[#2E7D32] font-mono-tabular">
                  {data.milkTakers.length} Total · {data.milkTakers.filter((m) => m.status === 'active').length} Active
                </span>
              </div>

              {data.milkTakers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#DCE8D8] bg-[#F8FBF6] p-8 text-center text-xs text-[#4B634E]">
                  No Milk Takers assigned yet. Use the form on the left to assign a registered farmer as a Milk Taker.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE8D8] text-[#4B634E]">
                        <th className="py-2 pr-3 font-medium">Milk Taker ID</th>
                        <th className="py-2 pr-3 font-medium">Name &amp; Linked Farmer ID</th>
                        <th className="py-2 pr-3 font-medium">Village &amp; Phone</th>
                        <th className="py-2 pr-3 font-medium">Assigned Center</th>
                        <th className="py-2 pr-3 text-center font-medium">Sessions</th>
                        <th className="py-2 text-right font-medium">Status / Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.milkTakers.map((mt) => (
                        <tr key={mt.milk_taker_id} className="border-b border-[#EFF6EC] align-top">
                          <td className="py-3 pr-3 font-mono-tabular font-bold text-[#2E7D32] whitespace-nowrap">
                            {mt.milk_taker_id}
                          </td>
                          <td className="py-3 pr-3">
                            <p className="font-semibold text-[#142817]">{mt.name}</p>
                            <p className="font-mono-tabular text-[11px] text-[#4B634E]">{mt.linked_farmer_id}</p>
                          </td>
                          <td className="py-3 pr-3">
                            <p className="font-medium text-[#142817]">{mt.village}</p>
                            <p className="font-mono-tabular text-[11px] text-[#4B634E]">{mt.phone_number}</p>
                          </td>
                          <td className="py-3 pr-3">
                            {editingTakerId === mt.milk_taker_id ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={editingCenterName}
                                  onChange={(e) => setEditingCenterName(e.target.value)}
                                  className="min-h-[30px] w-44 rounded-lg border border-[#2E7D32] bg-white px-2 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveTakerCenter(mt)}
                                  className="rounded-lg bg-[#2E7D32] px-2 py-1 text-[11px] font-semibold text-white cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTakerId(null)}
                                  className="rounded-lg border border-[#DCE8D8] px-2 py-1 text-[11px] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <span className="text-[#142817]">{mt.assigned_center}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingTakerId(mt.milk_taker_id);
                                    setEditingCenterName(mt.assigned_center);
                                  }}
                                  className="text-[#2E7D32] hover:underline cursor-pointer"
                                  title="Edit assigned center"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-3 text-center font-mono-tabular">
                            {mt.active_session_count}/2
                          </td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleToggleMilkTakerStatus(mt)}
                              className={`min-h-[32px] rounded-lg px-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                                mt.status === 'active'
                                  ? 'bg-[#EFF6EC] text-[#2E7D32] hover:bg-red-50 hover:text-red-700'
                                  : 'bg-red-50 text-red-700 hover:bg-[#EFF6EC] hover:text-[#2E7D32]'
                              }`}
                            >
                              {mt.status === 'active' ? 'Active (Revoke)' : 'Inactive (Activate)'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* MILK RECORDS & CORRECTIONS */}
        {tab === 'records' && (
          <div className="rounded-2xl border border-[#DCE8D8] bg-white p-5">
            <h2 className="text-base font-bold text-[#142817]">All Daily Milk Records &amp; Corrections</h2>
            <p className="mt-0.5 text-xs text-[#4B634E]">
              Flagged abnormal FAT/SNF entries appear at the top. Every correction writes an immutable audit log.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE8D8] text-[#4B634E]">
                    <th className="py-2 pr-2 font-medium">Date / Shift</th>
                    <th className="py-2 pr-2 font-medium">Farmer ID</th>
                    <th className="py-2 pr-2 text-right font-medium">Litres</th>
                    <th className="py-2 pr-2 text-right font-medium">FAT %</th>
                    <th className="py-2 pr-2 text-right font-medium">SNF %</th>
                    <th className="py-2 pr-2 text-right font-medium">Final</th>
                    <th className="py-2 pr-2 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {[...flaggedRecords, ...data.records.filter((r) => !r.is_flagged)]
                    .slice(0, 60)
                    .map((r) => (
                      <tr
                        key={r.record_id}
                        className={`border-b border-[#EFF6EC] ${r.is_flagged ? 'bg-amber-50' : ''}`}
                      >
                        <td className="py-2.5 pr-2 font-mono-tabular">
                          {r.date} · {r.shift === 'morning' ? 'AM' : 'PM'}
                        </td>
                        <td className="py-2.5 pr-2 font-mono-tabular">{r.farmer_id}</td>
                        <td className="py-2.5 pr-2 text-right font-mono-tabular">{r.litres.toFixed(1)}L</td>
                        <td className="py-2.5 pr-2 text-right font-mono-tabular">{r.fat.toFixed(1)}%</td>
                        <td className="py-2.5 pr-2 text-right font-mono-tabular">{r.snf.toFixed(1)}%</td>
                        <td className="py-2.5 pr-2 text-right font-mono-tabular font-bold">
                          ₹{r.final_payment.toFixed(2)}
                        </td>
                        <td className="py-2.5 pr-2">
                          {r.is_flagged ? (
                            <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                              <AlertTriangle className="h-3.5 w-3.5" /> Flagged
                            </span>
                          ) : (
                            <span className="text-[#2E7D32]">Verified</span>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRecord(r);
                              setCorrLitres(String(r.litres));
                              setCorrFat(String(r.fat));
                              setCorrSnf(String(r.snf));
                              setCorrReason('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE8D8] px-2.5 py-1 text-xs font-semibold hover:bg-[#EFF6EC] cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" /> Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* PRICING RULES */}
        {tab === 'pricing' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handlePublishPricingRule}
              className="space-y-4 rounded-2xl border border-[#DCE8D8] bg-white p-5 lg:col-span-6"
            >
              <h2 className="text-base font-bold text-[#142817]">Configure KMF Procurement Pricing Formula</h2>
              <p className="text-xs text-[#4B634E]">
                Activating a new rule preserves historical payments using their original rule version.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Base Rate (₹/L)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={baseRate}
                    onChange={(e) => setBaseRate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">State Incentive (₹/L)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={incentiveAmt}
                    onChange={(e) => setIncentiveAmt(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">FAT Rate (₹ per 1% diff)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={fatRate}
                    onChange={(e) => setFatRate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">SNF Rate (₹ per 1% diff)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={snfRate}
                    onChange={(e) => setSnfRate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Benchmark Min FAT %</label>
                  <input
                    type="number"
                    step="0.1"
                    value={minFat}
                    onChange={(e) => setMinFat(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Benchmark Min SNF %</label>
                  <input
                    type="number"
                    step="0.1"
                    value={minSnf}
                    onChange={(e) => setMinSnf(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Effective Date</label>
                <input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Notes</label>
                <input
                  type="text"
                  value={ruleNotes}
                  onChange={(e) => setRuleNotes(e.target.value)}
                  placeholder="Revision description"
                  className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-[#2E7D32] text-sm font-semibold text-white hover:bg-[#236326] cursor-pointer"
              >
                Activate New Pricing Rule
              </button>
            </form>

            <div className="space-y-3 rounded-2xl border border-[#DCE8D8] bg-white p-5 lg:col-span-6">
              <h3 className="text-base font-bold text-[#142817]">Rule Version History</h3>
              {data.pricingRules.map((r) => (
                <div
                  key={r.rule_id}
                  className={`rounded-xl border p-4 text-xs ${
                    r.is_active ? 'border-[#A8E6A3] bg-[#EFF6EC]' : 'border-[#DCE8D8] bg-[#F8FBF6]'
                  }`}
                >
                  <div className="flex justify-between font-bold">
                    <span>
                      Version {r.version} {r.is_active ? '(Active)' : '(Archived)'}
                    </span>
                    <span className="font-mono-tabular">{r.effective_date}</span>
                  </div>
                  <p className="mt-1 font-mono-tabular">
                    Base ₹{r.base_rate}/L + Incentive ₹{r.incentive_amount}/L · Benchmark {r.min_fat}% FAT /{' '}
                    {r.min_snf}% SNF
                  </p>
                  <p className="mt-1 text-[#4B634E]">{r.notes}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* DOCTORS & HEALTH RECOMMENDATIONS */}
        {tab === 'health_dir' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Doctors */}
            <div className="space-y-4 rounded-2xl border border-[#DCE8D8] bg-white p-5">
              <h2 className="text-base font-bold text-[#142817]">Village Veterinarians Directory</h2>
              <form onSubmit={handleAddDoctor} className="space-y-2.5 border-b border-[#DCE8D8] pb-4">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={docName}
                    onChange={(e) => setDocName(e.target.value)}
                    placeholder="Doctor Name"
                    className="min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs"
                  />
                  <input
                    type="tel"
                    required
                    value={docPhone}
                    onChange={(e) => setDocPhone(e.target.value)}
                    placeholder="10-digit Phone"
                    className="min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs font-mono-tabular"
                  />
                  <input
                    type="text"
                    required
                    value={docVillage}
                    onChange={(e) => setDocVillage(e.target.value)}
                    placeholder="Village"
                    className="min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs"
                  />
                  <select
                    value={docDistrict}
                    onChange={(e) => setDocDistrict(e.target.value)}
                    className="min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-2 text-xs"
                  >
                    {districts.map((d) => (
                      <option key={d.code} value={d.name_en}>
                        {d.name_en}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={docClinic}
                  onChange={(e) => setDocClinic(e.target.value)}
                  placeholder="Clinic / Service Area"
                  className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={docSpec}
                    onChange={(e) => setDocSpec(e.target.value)}
                    placeholder="Specialization"
                    className="min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs"
                  />
                  <input
                    type="text"
                    value={docTiming}
                    onChange={(e) => setDocTiming(e.target.value)}
                    placeholder="Timings"
                    className="min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs"
                  />
                </div>
                <input
                  type="text"
                  value={docServices}
                  onChange={(e) => setDocServices(e.target.value)}
                  placeholder="Services (comma separated)"
                  className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs"
                />
                <button
                  type="submit"
                  className="w-full min-h-[42px] rounded-xl bg-[#2E7D32] text-xs font-semibold text-white cursor-pointer"
                >
                  Add Veterinarian
                </button>
              </form>

              <div className="space-y-2 max-h-96 overflow-y-auto">
                {data.doctors.map((d) => (
                  <div
                    key={d.doctor_id}
                    className="flex items-start justify-between rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold">{d.name}</p>
                      <p className="text-[#4B634E]">
                        {d.village}, {d.district} · {d.phone_number}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteDoctor(d.doctor_id)}
                      className="text-red-600 hover:text-red-800 p-1 cursor-pointer"
                      aria-label="Delete doctor"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Recommendations */}
            <div className="space-y-4 rounded-2xl border border-[#DCE8D8] bg-white p-5">
              <h2 className="text-base font-bold text-[#142817]">Health Tips &amp; Govt Schemes</h2>
              <form onSubmit={handleAddRecommendation} className="space-y-2.5 border-b border-[#DCE8D8] pb-4">
                <select
                  value={recCat}
                  onChange={(e) => setRecCat(e.target.value as typeof recCat)}
                  className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs"
                >
                  <option value="health">Animal Health</option>
                  <option value="nutrition">Feed &amp; Nutrition</option>
                  <option value="vaccination">Vaccination Notice</option>
                  <option value="scheme">Karnataka Govt Scheme</option>
                </select>
                <input
                  type="text"
                  required
                  value={recTitleEn}
                  onChange={(e) => setRecTitleEn(e.target.value)}
                  placeholder="Title (English)"
                  className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs"
                />
                <input
                  type="text"
                  value={recTitleKn}
                  onChange={(e) => setRecTitleKn(e.target.value)}
                  placeholder="Title (Kannada - optional)"
                  className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs"
                />
                <textarea
                  required
                  rows={2}
                  value={recDescEn}
                  onChange={(e) => setRecDescEn(e.target.value)}
                  placeholder="Guidance / Scheme Details (English)"
                  className="w-full rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] p-3 text-xs"
                />
                <textarea
                  rows={2}
                  value={recDescKn}
                  onChange={(e) => setRecDescKn(e.target.value)}
                  placeholder="Guidance Details (Kannada - optional)"
                  className="w-full rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] p-3 text-xs"
                />
                <button
                  type="submit"
                  className="w-full min-h-[42px] rounded-xl bg-[#2E7D32] text-xs font-semibold text-white cursor-pointer"
                >
                  Publish Notice / Tip
                </button>
              </form>

              <div className="space-y-2 max-h-96 overflow-y-auto">
                {data.recommendations.map((r) => (
                  <div
                    key={r.recommendation_id}
                    className="flex items-start justify-between rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] p-3 text-xs"
                  >
                    <div>
                      <p className="text-[11px] font-semibold uppercase text-[#2E7D32]">{r.category}</p>
                      <p className="font-bold">{r.title_en}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteRec(r.recommendation_id)}
                      className="text-red-600 hover:text-red-800 p-1 cursor-pointer"
                      aria-label="Delete recommendation"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* SECURITY, SESSIONS & SUPABASE DEPLOYMENT */}
        {tab === 'security' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 rounded-2xl border border-[#DCE8D8] bg-white p-5 lg:col-span-6">
              <h2 className="flex items-center gap-2 text-base font-bold text-[#142817]">
                <Shield className="h-4 w-4 text-[#2E7D32]" />
                <span>Milk Taker Session Concurrency (Max 2 Devices)</span>
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handlePolicyChange('logout_oldest')}
                  className={`flex-1 min-h-[40px] rounded-xl border px-3 text-xs font-semibold cursor-pointer ${
                    data.settings.session_overflow_policy === 'logout_oldest'
                      ? 'border-[#2E7D32] bg-[#EFF6EC] text-[#2E7D32]'
                      : 'border-[#DCE8D8]'
                  }`}
                >
                  3rd Login: Auto-Logout Oldest
                </button>
                <button
                  type="button"
                  onClick={() => handlePolicyChange('block_new')}
                  className={`flex-1 min-h-[40px] rounded-xl border px-3 text-xs font-semibold cursor-pointer ${
                    data.settings.session_overflow_policy === 'block_new'
                      ? 'border-[#2E7D32] bg-[#EFF6EC] text-[#2E7D32]'
                      : 'border-[#DCE8D8]'
                  }`}
                >
                  3rd Login: Block New Login
                </button>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {data.sessions.map((s) => (
                  <div
                    key={s.session_id}
                    className="flex items-center justify-between rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold">
                        {s.role.toUpperCase()} · {s.user_id}
                      </p>
                      <p className="text-[11px] text-[#4B634E] truncate max-w-[240px]">
                        {s.device_info}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(s.session_id)}
                      className="rounded-lg bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 cursor-pointer"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>

              <h3 className="pt-2 text-sm font-bold text-[#142817]">Recent Audit Logs</h3>
              <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs">
                {data.auditLogs.slice(0, 25).map((log) => (
                  <div key={log.log_id} className="rounded-lg border border-[#EFF6EC] bg-[#F8FBF6] p-2.5">
                    <div className="flex justify-between font-mono-tabular text-[11px] text-[#2E7D32]">
                      <span>{log.action}</span>
                      <span>{log.created_at.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <p className="mt-0.5 text-[#142817]">{log.details}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-[#DCE8D8] bg-white p-5 lg:col-span-6">
              <h2 className="flex items-center gap-2 text-base font-bold text-[#142817]">
                <Database className="h-4 w-4 text-[#2E7D32]" />
                <span>Supabase Backend &amp; Deployment Guide</span>
              </h2>
              <div className="rounded-xl border border-[#A8E6A3] bg-[#EFF6EC] p-3.5 text-xs text-[#142817]">
                <p className="font-semibold">Status: {data.storage.message}</p>
                <p className="mt-1 text-[#334D36]">
                  1. Add <code>SUPABASE_URL</code>, <code>SUPABASE_PUBLISHABLE_KEY</code>, and{' '}
                  <code>SUPABASE_SECRET_KEY</code> in Settings → Secrets.<br />
                  2. Paste the SQL schema below into your Supabase SQL Editor and run it once.
                </p>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#4B634E]">docs/supabase_schema.sql</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(data.schemaSql);
                    setCopiedSql(true);
                    setTimeout(() => setCopiedSql(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE8D8] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{copiedSql ? 'Copied SQL' : 'Copy Schema SQL'}</span>
                </button>
              </div>
              <pre className="max-h-80 overflow-auto rounded-xl bg-[#142817] p-4 font-mono text-[11px] text-[#D7F5D4]">
                {data.schemaSql}
              </pre>
            </div>
          </div>
        )}
      </main>

      {/* Edit / Correct Record Modal */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveRecordCorrection}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#DCE8D8] bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#142817]">Correct Milk Record</h3>
              <button type="button" onClick={() => setEditingRecord(null)}>
                <X className="h-5 w-5 text-[#4B634E]" />
              </button>
            </div>
            <p className="text-xs font-mono-tabular text-[#4B634E]">
              {editingRecord.record_id} · Farmer {editingRecord.farmer_id} · {editingRecord.date}
            </p>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs">Litres</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={corrLitres}
                  onChange={(e) => setCorrLitres(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] px-3 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs">FAT %</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={corrFat}
                  onChange={(e) => setCorrFat(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] px-3 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs">SNF %</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={corrSnf}
                  onChange={(e) => setCorrSnf(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] px-3 text-sm font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs">Audit Reason *</label>
              <input
                type="text"
                required
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                placeholder="Reason for correcting entry"
                className="w-full min-h-[40px] rounded-xl border border-[#DCE8D8] px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#2E7D32] text-sm font-semibold text-white cursor-pointer"
            >
              Save Correction &amp; Recalculate Monthly Summary
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
