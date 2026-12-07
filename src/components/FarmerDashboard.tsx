import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  HeartPulse,
  Home,
  Image as ImageIcon,
  Languages,
  LogOut,
  Phone,
  PhoneCall,
  ShieldAlert,
  Stethoscope,
  User,
  X,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type {
  DailyMilkRecord,
  Doctor,
  FarmerProfile,
  LanguageCode,
  MonthlyMilkSummary,
  PricingRule,
  Recommendation,
} from '../types';
import { apiFetch } from '../utils/api';
import {
  downloadFarmerRecordsCSV,
  downloadMonthlyStatementImage,
  downloadMonthlyStatementPDF,
} from '../utils/exportStatements';
import { MilkTrendChart } from './MilkTrendChart';
import { PWAInstallButton } from './PWAInstallButton';

type FarmerTab = 'home' | 'records' | 'graphs' | 'health' | 'profile';
type HealthSubTab = 'guidance' | 'schemes' | 'doctors';

interface FarmerDashboardResponse {
  farmer: FarmerProfile;
  activePricingRule: PricingRule;
  records: DailyMilkRecord[];
  summaries: MonthlyMilkSummary[];
  doctors: {
    matchScope: 'village' | 'district' | 'nearest';
    villageDoctors: Doctor[];
    districtDoctors: Doctor[];
    otherDoctors: Doctor[];
  };
  recommendations: Recommendation[];
}

interface FarmerDashboardProps {
  token: string;
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  onLogout: () => void;
}

export const FarmerDashboard: React.FC<FarmerDashboardProps> = ({
  token,
  lang,
  setLang,
  onLogout,
}) => {
  const [tab, setTab] = useState<FarmerTab>('home');
  const [healthTab, setHealthTab] = useState<HealthSubTab>('guidance');
  const [data, setData] = useState<FarmerDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  // Filters
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [shiftFilter, setShiftFilter] = useState<'all' | 'morning' | 'evening'>('all');
  const [minLitres, setMinLitres] = useState<string>('');
  const [selectedRecord, setSelectedRecord] = useState<DailyMilkRecord | null>(null);

  // Profile edit state
  const [editVillage, setEditVillage] = useState('');
  const [editCattle, setEditCattle] = useState(0);
  const [editBuffalo, setEditBuffalo] = useState(0);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<FarmerDashboardResponse>('/api/farmer/dashboard', { token });
      setData(res);
      setEditVillage(res.farmer.village);
      setEditCattle(res.farmer.cattle_count);
      setEditBuffalo(res.farmer.buffalo_count);
      if (res.summaries.length > 0 && monthFilter === 'all') {
        const latest = [...res.summaries].sort((a, b) => b.month_year.localeCompare(a.month_year))[0];
        setMonthFilter(latest.month_year);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [token]);

  const sortedSummaries = useMemo(() => {
    if (!data) return [];
    return [...data.summaries].sort((a, b) => b.month_year.localeCompare(a.month_year));
  }, [data]);

  const activeSummary = useMemo(() => {
    if (sortedSummaries.length === 0) return undefined;
    if (monthFilter === 'all') return sortedSummaries[0];
    return sortedSummaries.find((s) => s.month_year === monthFilter) || sortedSummaries[0];
  }, [sortedSummaries, monthFilter]);

  const prevSummary = useMemo(() => {
    if (!activeSummary) return undefined;
    const idx = sortedSummaries.findIndex((s) => s.month_year === activeSummary.month_year);
    return idx >= 0 && idx + 1 < sortedSummaries.length ? sortedSummaries[idx + 1] : undefined;
  }, [sortedSummaries, activeSummary]);

  const momPaymentDeltaPct = useMemo(() => {
    if (!activeSummary || !prevSummary || prevSummary.total_payment === 0) return null;
    return Math.round(
      ((activeSummary.total_payment - prevSummary.total_payment) / prevSummary.total_payment) * 100
    );
  }, [activeSummary, prevSummary]);

  const filteredRecords = useMemo(() => {
    if (!data) return [];
    return data.records.filter((r) => {
      if (monthFilter !== 'all' && !r.date.startsWith(monthFilter)) return false;
      if (dateFilter && r.date !== dateFilter) return false;
      if (shiftFilter !== 'all' && r.shift !== shiftFilter) return false;
      if (minLitres && r.litres < Number(minLitres)) return false;
      return true;
    });
  }, [data, monthFilter, dateFilter, shiftFilter, minLitres]);

  const handleCopyId = () => {
    if (!data) return;
    navigator.clipboard?.writeText(data.farmer.farmer_id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice('');
    try {
      const res = await apiFetch<{ farmer: FarmerProfile }>('/api/farmer/profile', {
        method: 'PUT',
        token,
        body: {
          village: editVillage,
          cattle_count: editCattle,
          buffalo_count: editBuffalo,
          preferred_language: lang,
        },
      });
      setData((prev) => (prev ? { ...prev, farmer: res.farmer } : prev));
      setProfileNotice('Farm profile updated successfully.');
    } catch (err) {
      setProfileNotice(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSavingProfile(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-[#F8FBF6] p-6">
        <div className="mx-auto max-w-6xl space-y-4 animate-pulse">
          <div className="h-14 rounded-2xl bg-[#E4EFE0]" />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="h-28 rounded-2xl bg-[#E4EFE0]" />
            <div className="h-28 rounded-2xl bg-[#E4EFE0]" />
            <div className="h-28 rounded-2xl bg-[#E4EFE0]" />
            <div className="h-28 rounded-2xl bg-[#E4EFE0]" />
          </div>
          <div className="h-64 rounded-2xl bg-[#E4EFE0]" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FBF6] p-4">
        <div className="max-w-md rounded-2xl border border-[#DCE8D8] bg-white p-6 text-center">
          <p className="text-sm font-semibold text-red-700">{error || 'Dashboard unavailable'}</p>
          <div className="mt-4 flex justify-center gap-3">
            <button
              type="button"
              onClick={loadDashboard}
              className="min-h-[44px] rounded-xl bg-[#2E7D32] px-4 text-sm font-semibold text-white cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[44px] rounded-xl border border-[#DCE8D8] px-4 text-sm font-semibold text-[#142817] cursor-pointer"
            >
              {t(lang, 'signOut')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { farmer, activePricingRule, doctors, recommendations } = data;
  const displayedDoctors =
    doctors.villageDoctors.length > 0
      ? doctors.villageDoctors
      : doctors.districtDoctors.length > 0
        ? doctors.districtDoctors
        : doctors.otherDoctors;

  const navItems: Array<{ id: FarmerTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: t(lang, 'navHome'), icon: <Home className="h-5 w-5" /> },
    { id: 'records', label: t(lang, 'navRecords'), icon: <FileSpreadsheet className="h-5 w-5" /> },
    { id: 'graphs', label: t(lang, 'navGraphs'), icon: <BarChart3 className="h-5 w-5" /> },
    { id: 'health', label: t(lang, 'navHealth'), icon: <HeartPulse className="h-5 w-5" /> },
    { id: 'profile', label: t(lang, 'navProfile'), icon: <User className="h-5 w-5" /> },
  ];

  return (
    <div className="min-h-screen bg-[#F8FBF6] pb-24 text-[#142817] md:flex md:pb-0">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-[#DCE8D8] bg-white p-5 md:flex">
        <div>
          <div className="flex items-center justify-between">
            <span className="text-xl font-bold text-[#2E7D32]">{t(lang, 'brand')}</span>
          </div>
          <p className="mt-1 text-xs text-[#4B634E]">{farmer.village}, {farmer.district}</p>

          <nav className="mt-6 space-y-1.5">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition-colors cursor-pointer ${
                  tab === item.id
                    ? 'bg-[#EFF6EC] text-[#2E7D32]'
                    : 'text-[#4B634E] hover:bg-[#F8FBF6] hover:text-[#142817]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="space-y-3 border-t border-[#DCE8D8] pt-4">
          <div className="rounded-xl bg-[#F8FBF6] p-3">
            <p className="text-[11px] font-medium text-[#4B634E]">{t(lang, 'farmerId')}</p>
            <p className="mt-0.5 font-mono-tabular text-xs font-bold text-[#142817]">
              {farmer.farmer_id}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#DCE8D8] text-xs font-semibold text-[#4B634E] hover:bg-red-50 hover:text-red-700 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>{t(lang, 'signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1">
        {/* Sticky Top Header (Mobile <= 52px) */}
        <header className="sticky top-0 z-30 border-b border-[#DCE8D8] bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-[54px] max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-base font-bold text-[#2E7D32] md:hidden whitespace-nowrap">
                {t(lang, 'brand')}
              </span>
              <span className="hidden text-sm font-semibold text-[#142817] md:inline truncate">
                {navItems.find((n) => n.id === tab)?.label}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLang(lang === 'en' ? 'kn' : 'en')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#DCE8D8] bg-[#F8FBF6] px-2.5 text-xs font-semibold text-[#142817] whitespace-nowrap cursor-pointer"
              >
                <Languages className="h-3.5 w-3.5 text-[#2E7D32]" />
                <span>{lang === 'en' ? 'ಕನ್ನಡ' : 'EN'}</span>
              </button>
              <PWAInstallButton lang={lang} />
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[#DCE8D8] px-2.5 text-xs font-semibold text-[#4B634E] md:hidden cursor-pointer"
                aria-label={t(lang, 'signOut')}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
          {/* HOME TAB */}
          {tab === 'home' && (
            <>
              {/* Farmer Greeting & ID Banner */}
              <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[#DCE8D8] bg-white p-5 sm:flex-row sm:items-center">
                <div className="flex items-center gap-4">
                  <img
                    src={
                      farmer.profile_photo ||
                      '/src/assets/images/farmer_avatar_default_1796589975220.jpg'
                    }
                    alt={farmer.full_name}
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 rounded-2xl border border-[#DCE8D8] object-cover shrink-0"
                  />
                  <div>
                    <p className="text-xs font-medium text-[#2E7D32]">
                      {farmer.village} · {farmer.district} ({farmer.pin_code})
                    </p>
                    <h1 className="text-xl font-bold text-[#142817] sm:text-2xl">
                      {t(lang, 'welcomeBack')}, {farmer.full_name}
                    </h1>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-xl border border-[#A8E6A3] bg-[#EFF6EC] px-3.5 py-2.5">
                  <div>
                    <p className="text-[11px] font-medium text-[#2E7D32]">{t(lang, 'farmerId')}</p>
                    <p className="font-mono-tabular text-sm font-bold text-[#142817]">
                      {farmer.farmer_id}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyId}
                    className="ml-2 flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-white text-[#2E7D32] border border-[#DCE8D8] cursor-pointer"
                    aria-label={t(lang, 'copyId')}
                  >
                    {copiedId ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </section>

              {/* Active Rate Strip */}
              <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE8D8] bg-white px-5 py-3.5 text-xs">
                <div className="font-semibold text-[#142817]">
                  {t(lang, 'activeRateBanner')} (v{activePricingRule.version})
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono-tabular text-[#334D36]">
                  <span>
                    {t(lang, 'baseRateLabel')}: <strong>₹{activePricingRule.base_rate.toFixed(2)}/L</strong>
                  </span>
                  <span>
                    {t(lang, 'incentiveLabel')}: <strong className="text-[#2E7D32]">+₹{activePricingRule.incentive_amount.toFixed(2)}/L</strong>
                  </span>
                  <span>
                    Benchmark ({activePricingRule.min_fat}% FAT / {activePricingRule.min_snf}% SNF):{' '}
                    <strong className="text-[#2E7D32]">
                      ₹{(activePricingRule.base_rate + activePricingRule.incentive_amount).toFixed(2)}/L
                    </strong>
                  </span>
                </div>
              </section>

              {/* 4 KPI Cards */}
              <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-2xl border border-[#DCE8D8] bg-white p-4">
                  <p className="text-xs text-[#4B634E]">{t(lang, 'totalLitres')}</p>
                  <p className="mt-1 text-2xl font-bold text-[#142817] font-mono-tabular">
                    {activeSummary?.total_litres.toFixed(1) || '0.0'} L
                  </p>
                  <p className="mt-1 text-xs text-[#4B634E]">
                    {activeSummary?.month_year || '-'} · {activeSummary?.collection_days || 0} days
                  </p>
                </div>

                <div className="rounded-2xl border border-[#DCE8D8] bg-white p-4">
                  <p className="text-xs text-[#4B634E]">{t(lang, 'avgFat')}</p>
                  <p className="mt-1 text-2xl font-bold text-[#142817] font-mono-tabular">
                    {activeSummary?.avg_fat.toFixed(2) || '0.00'}%
                  </p>
                  <p className="mt-1 text-xs text-[#4B634E]">
                    Benchmark {activePricingRule.min_fat}%+
                  </p>
                </div>

                <div className="rounded-2xl border border-[#DCE8D8] bg-white p-4">
                  <p className="text-xs text-[#4B634E]">{t(lang, 'avgSnf')}</p>
                  <p className="mt-1 text-2xl font-bold text-[#142817] font-mono-tabular">
                    {activeSummary?.avg_snf.toFixed(2) || '0.00'}%
                  </p>
                  <p className="mt-1 text-xs text-[#4B634E]">
                    Benchmark {activePricingRule.min_snf}%+
                  </p>
                </div>

                <div className="rounded-2xl border border-[#A8E6A3] bg-[#EFF6EC] p-4">
                  <p className="text-xs font-medium text-[#2E7D32]">{t(lang, 'totalPayment')}</p>
                  <p className="mt-1 text-2xl font-bold text-[#142817] font-mono-tabular">
                    ₹{activeSummary?.total_payment.toLocaleString('en-IN') || '0'}
                  </p>
                  <p className="mt-1 text-xs text-[#2E7D32]">
                    {momPaymentDeltaPct !== null
                      ? `${momPaymentDeltaPct >= 0 ? '+' : ''}${momPaymentDeltaPct}% ${t(lang, 'momChange')}`
                      : activeSummary?.best_day_date
                        ? `${t(lang, 'bestDay')}: ${activeSummary.best_day_litres}L`
                        : '-'}
                  </p>
                </div>
              </section>

              {/* Selectable FAT / SNF / Price Graph */}
              <MilkTrendChart summaries={data.summaries} lang={lang} />

              {/* Recent Deliveries */}
              <section className="rounded-2xl border border-[#DCE8D8] bg-white p-4 sm:p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#142817]">{t(lang, 'recentDeliveries')}</h2>
                  <button
                    type="button"
                    onClick={() => setTab('records')}
                    className="text-xs font-semibold text-[#2E7D32] hover:underline cursor-pointer"
                  >
                    View all records →
                  </button>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#DCE8D8] text-[#4B634E]">
                        <th className="py-2.5 pr-3 font-medium">{t(lang, 'dateCol')}</th>
                        <th className="py-2.5 pr-3 font-medium">{t(lang, 'shiftCol')}</th>
                        <th className="py-2.5 pr-3 text-right font-medium">{t(lang, 'qtyCol')}</th>
                        <th className="py-2.5 pr-3 text-right font-medium">{t(lang, 'fatCol')}</th>
                        <th className="py-2.5 pr-3 text-right font-medium">{t(lang, 'snfCol')}</th>
                        <th className="py-2.5 text-right font-medium">{t(lang, 'totalCol')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.records.slice(0, 6).map((r) => (
                        <tr
                          key={r.record_id}
                          onClick={() => setSelectedRecord(r)}
                          className="border-b border-[#EFF6EC] transition-colors hover:bg-[#F8FBF6] cursor-pointer"
                        >
                          <td className="py-3 pr-3 font-mono-tabular">{r.date}</td>
                          <td className="py-3 pr-3 capitalize">
                            {r.shift === 'morning' ? t(lang, 'morning') : t(lang, 'evening')}
                          </td>
                          <td className="py-3 pr-3 text-right font-mono-tabular font-semibold">
                            {r.litres.toFixed(1)} L
                          </td>
                          <td className="py-3 pr-3 text-right font-mono-tabular">{r.fat.toFixed(1)}%</td>
                          <td className="py-3 pr-3 text-right font-mono-tabular">{r.snf.toFixed(1)}%</td>
                          <td className="py-3 text-right font-mono-tabular font-bold text-[#2E7D32]">
                            ₹{r.final_payment.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-[11px] text-[#4B634E]">
                  Tap any delivery row to see the exact base rate, quality adjustment, and state incentive breakdown.
                </p>
              </section>
            </>
          )}

          {/* MILK RECORDS TAB */}
          {tab === 'records' && (
            <section className="space-y-4">
              <div className="rounded-2xl border border-[#DCE8D8] bg-white p-4 sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h1 className="text-lg font-bold text-[#142817]">{t(lang, 'navRecords')}</h1>
                    <p className="text-xs text-[#4B634E]">
                      Last 3+ months daily collection ledger · Tap any row for calculation breakdown
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        downloadMonthlyStatementPDF(
                          farmer,
                          monthFilter === 'all' ? 'All-Months' : monthFilter,
                          activeSummary,
                          filteredRecords
                        )
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#2E7D32] px-3.5 text-xs font-semibold text-white hover:bg-[#236326] whitespace-nowrap cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{t(lang, 'downloadPdf')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadMonthlyStatementImage(
                          farmer,
                          monthFilter === 'all' ? 'Summary' : monthFilter,
                          activeSummary
                        )
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-xs font-semibold text-[#142817] hover:bg-[#EFF6EC] whitespace-nowrap cursor-pointer"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-[#2E7D32]" />
                      <span>{t(lang, 'downloadImage')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadFarmerRecordsCSV(farmer, filteredRecords)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCE8D8] bg-white px-3 text-xs font-semibold text-[#4B634E] hover:bg-[#EFF6EC] whitespace-nowrap cursor-pointer"
                    >
                      <span>{t(lang, 'exportCsv')}</span>
                    </button>
                  </div>
                </div>

                {/* Filters */}
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B634E]">
                      {t(lang, 'filterMonth')}
                    </label>
                    <select
                      value={monthFilter}
                      onChange={(e) => setMonthFilter(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs font-medium outline-none"
                    >
                      <option value="all">All Months</option>
                      {sortedSummaries.map((s) => (
                        <option key={s.month_year} value={s.month_year}>
                          {s.month_year}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B634E]">
                      {t(lang, 'dateCol')}
                    </label>
                    <input
                      type="date"
                      value={dateFilter}
                      onChange={(e) => setDateFilter(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B634E]">
                      {t(lang, 'filterShift')}
                    </label>
                    <select
                      value={shiftFilter}
                      onChange={(e) => setShiftFilter(e.target.value as 'all' | 'morning' | 'evening')}
                      className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs font-medium outline-none"
                    >
                      <option value="all">{t(lang, 'allShifts')}</option>
                      <option value="morning">{t(lang, 'morning')}</option>
                      <option value="evening">{t(lang, 'evening')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B634E]">
                      {t(lang, 'minLitres')}
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={minLitres}
                      onChange={(e) => setMinLitres(e.target.value)}
                      placeholder="e.g. 5"
                      className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-xs font-mono-tabular outline-none"
                    />
                  </div>
                </div>

                {/* Monthly Summary Banner */}
                {activeSummary && (
                  <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-[#A8E6A3] bg-[#EFF6EC] p-3.5 sm:grid-cols-5">
                    <div>
                      <p className="text-[11px] text-[#2E7D32]">{t(lang, 'totalLitres')}</p>
                      <p className="font-mono-tabular text-sm font-bold">{activeSummary.total_litres.toFixed(2)} L</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#2E7D32]">{t(lang, 'avgFat')}</p>
                      <p className="font-mono-tabular text-sm font-bold">{activeSummary.avg_fat.toFixed(2)}%</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#2E7D32]">{t(lang, 'avgSnf')}</p>
                      <p className="font-mono-tabular text-sm font-bold">{activeSummary.avg_snf.toFixed(2)}%</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#2E7D32]">{t(lang, 'bestDay')}</p>
                      <p className="font-mono-tabular text-sm font-bold">
                        {activeSummary.best_day_date || '-'} ({activeSummary.best_day_litres}L)
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#2E7D32]">{t(lang, 'totalPayment')}</p>
                      <p className="font-mono-tabular text-sm font-bold text-[#142817]">
                        ₹{activeSummary.total_payment.toLocaleString('en-IN')}
                      </p>
                    </div>
                  </div>
                )}

                {/* Records Table */}
                {filteredRecords.length === 0 ? (
                  <div className="mt-6 rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] p-8 text-center">
                    <p className="text-sm font-medium text-[#4B634E]">
                      No milk delivery records match your current filters.
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-[#DCE8D8] text-[#4B634E]">
                          <th className="py-2.5 pr-3 font-medium">{t(lang, 'dateCol')}</th>
                          <th className="py-2.5 pr-3 font-medium">{t(lang, 'shiftCol')}</th>
                          <th className="py-2.5 pr-3 text-right font-medium">{t(lang, 'qtyCol')}</th>
                          <th className="py-2.5 pr-3 text-right font-medium">{t(lang, 'fatCol')}</th>
                          <th className="py-2.5 pr-3 text-right font-medium">{t(lang, 'snfCol')}</th>
                          <th className="py-2.5 pr-3 text-right font-medium">{t(lang, 'rateCol')}</th>
                          <th className="py-2.5 pr-3 text-right font-medium">{t(lang, 'incentiveCol')}</th>
                          <th className="py-2.5 text-right font-medium">{t(lang, 'totalCol')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRecords.map((r) => (
                          <tr
                            key={r.record_id}
                            onClick={() => setSelectedRecord(r)}
                            className={`border-b border-[#EFF6EC] cursor-pointer hover:bg-[#F8FBF6] ${
                              r.is_flagged ? 'bg-amber-50/60' : ''
                            }`}
                          >
                            <td className="py-3 pr-3 font-mono-tabular">{r.date}</td>
                            <td className="py-3 pr-3 capitalize">
                              {r.shift === 'morning' ? t(lang, 'morning') : t(lang, 'evening')}
                            </td>
                            <td className="py-3 pr-3 text-right font-mono-tabular font-semibold">
                              {r.litres.toFixed(2)} L
                            </td>
                            <td className="py-3 pr-3 text-right font-mono-tabular">{r.fat.toFixed(1)}%</td>
                            <td className="py-3 pr-3 text-right font-mono-tabular">{r.snf.toFixed(1)}%</td>
                            <td className="py-3 pr-3 text-right font-mono-tabular">₹{r.price_per_litre.toFixed(2)}</td>
                            <td className="py-3 pr-3 text-right font-mono-tabular text-[#2E7D32]">
                              +₹{r.total_incentive.toFixed(2)}
                            </td>
                            <td className="py-3 text-right font-mono-tabular font-bold">
                              ₹{r.final_payment.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* GRAPHS TAB */}
          {tab === 'graphs' && (
            <section className="space-y-6">
              <MilkTrendChart summaries={data.summaries} lang={lang} />

              <div className="rounded-2xl border border-[#DCE8D8] bg-white p-4 sm:p-6">
                <h2 className="text-base font-bold text-[#142817]">Monthly Aggregated Ledger</h2>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#DCE8D8] text-[#4B634E]">
                        <th className="py-2.5 pr-3 font-medium">{t(lang, 'filterMonth')}</th>
                        <th className="py-2.5 pr-3 text-right font-medium">{t(lang, 'totalLitres')}</th>
                        <th className="py-2.5 pr-3 text-right font-medium">{t(lang, 'avgFat')}</th>
                        <th className="py-2.5 pr-3 text-right font-medium">{t(lang, 'avgSnf')}</th>
                        <th className="py-2.5 pr-3 text-right font-medium">Days</th>
                        <th className="py-2.5 text-right font-medium">{t(lang, 'totalPayment')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedSummaries.map((s) => (
                        <tr key={s.summary_id} className="border-b border-[#EFF6EC]">
                          <td className="py-3 pr-3 font-mono-tabular font-semibold">{s.month_year}</td>
                          <td className="py-3 pr-3 text-right font-mono-tabular">{s.total_litres.toFixed(1)} L</td>
                          <td className="py-3 pr-3 text-right font-mono-tabular">{s.avg_fat.toFixed(2)}%</td>
                          <td className="py-3 pr-3 text-right font-mono-tabular">{s.avg_snf.toFixed(2)}%</td>
                          <td className="py-3 pr-3 text-right font-mono-tabular">{s.collection_days}</td>
                          <td className="py-3 text-right font-mono-tabular font-bold text-[#2E7D32]">
                            ₹{s.total_payment.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* HEALTH & RECOMMENDATIONS TAB */}
          {tab === 'health' && (
            <section className="space-y-5">
              {/* 1962 Emergency Animal Helpline Banner */}
              <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#A8E6A3] bg-[#EFF6EC] p-5 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#2E7D32] text-white">
                    <PhoneCall className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#142817]">{t(lang, 'helplineTitle')}</h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#334D36]">
                      {t(lang, 'helplineDesc')}
                    </p>
                  </div>
                </div>
                <a
                  href="tel:1962"
                  className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#2E7D32] px-5 text-sm font-semibold text-white hover:bg-[#236326] whitespace-nowrap"
                >
                  <Phone className="h-4 w-4" />
                  <span>{t(lang, 'call1962')}</span>
                </a>
              </div>

              {/* Health Section Tabs */}
              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#EFF6EC] p-1">
                <button
                  type="button"
                  onClick={() => setHealthTab('guidance')}
                  className={`flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    healthTab === 'guidance' ? 'bg-white text-[#142817] shadow-xs' : 'text-[#4B634E]'
                  }`}
                >
                  <Activity className="h-4 w-4 text-[#2E7D32]" />
                  <span>{t(lang, 'tabGuidance')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHealthTab('schemes')}
                  className={`flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    healthTab === 'schemes' ? 'bg-white text-[#142817] shadow-xs' : 'text-[#4B634E]'
                  }`}
                >
                  <Award className="h-4 w-4 text-[#2E7D32]" />
                  <span>{t(lang, 'tabSchemes')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHealthTab('doctors')}
                  className={`flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    healthTab === 'doctors' ? 'bg-white text-[#142817] shadow-xs' : 'text-[#4B634E]'
                  }`}
                >
                  <Stethoscope className="h-4 w-4 text-[#2E7D32]" />
                  <span>{t(lang, 'tabDoctors')}</span>
                </button>
              </div>

              {/* Section 1: Animal Health & Milk Quality */}
              {healthTab === 'guidance' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="overflow-hidden rounded-2xl border border-[#DCE8D8] bg-white">
                      <img
                        src="/src/assets/images/dairy_nutrition_feed_1796589975428.jpg"
                        alt="Balanced dairy cattle fodder and clean water"
                        referrerPolicy="no-referrer"
                        className="h-48 w-full object-cover"
                      />
                      <div className="p-5">
                        <h3 className="text-base font-bold text-[#142817]">
                          {lang === 'kn' ? 'ಸಮತೋಲಿತ ಮೇವು ಮತ್ತು ಶುದ್ಧ ನೀರು' : 'Balanced Feed & Clean Water'}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-[#4B634E]">
                          {lang === 'kn'
                            ? 'ಹಸಿರು ಮೇವು, ಒಣ ಹುಲ್ಲು, ಖನಿಜ ಮಿಶ್ರಣ ಮತ್ತು ಸಾಕಷ್ಟು ಶುದ್ಧ ಕುಡಿಯುವ ನೀರು ನೀಡುವುದರಿಂದ FAT ಮತ್ತು SNF ಮಟ್ಟ ಸ್ಥಿರವಾಗಿರುತ್ತದೆ.'
                            : 'Pair green Napier/maize fodder with dry straw, daily mineral mixture, and continuous clean drinking water to keep FAT and SNF steady.'}
                        </p>
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-2xl border border-[#DCE8D8] bg-white">
                      <img
                        src="/src/assets/images/vet_care_karnataka_1796589974153.jpg"
                        alt="Veterinarian examining dairy cow in Karnataka"
                        referrerPolicy="no-referrer"
                        className="h-48 w-full object-cover"
                      />
                      <div className="p-5">
                        <h3 className="text-base font-bold text-[#142817]">
                          {lang === 'kn' ? 'ನಿಯಮಿತ ಆರೋಗ್ಯ ತಪಾಸಣೆ ಮತ್ತು ನೈರ್ಮಲ್ಯ' : 'Milking Hygiene & Regular Vet Checkups'}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-[#4B634E]">
                          {lang === 'kn'
                            ? 'ಶುದ್ಧ ಸ್ಟೀಲ್ ಕ್ಯಾನ್ ಬಳಸಿ, ಕೊಟ್ಟಿಗೆ ಒಣಗಿಸಿಡಿ ಮತ್ತು ಬೇಸಿಗೆಯಲ್ಲಿ ತಂಪು ನೆರಳು ಒದಗಿಸಿ. ದಿಢೀರ್ ಹಾಲು ಇಳುವರಿ ಕುಸಿದರೆ ವೈದ್ಯರನ್ನು ಕಾಣಿ.'
                            : 'Use clean stainless-steel cans, maintain dry bedding to prevent mastitis, provide shade in summer, and call a vet for sudden yield changes.'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {recommendations
                    .filter((r) => r.category === 'health' || r.category === 'nutrition')
                    .map((rec) => (
                      <div
                        key={rec.recommendation_id}
                        className="rounded-2xl border border-[#DCE8D8] bg-white p-5"
                      >
                        <p className="text-xs font-medium text-[#2E7D32] capitalize">
                          {rec.category} · Updated {rec.effective_date}
                        </p>
                        <h3 className="mt-1 text-base font-bold text-[#142817]">
                          {lang === 'kn' ? rec.title_kn : rec.title_en}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-[#4B634E]">
                          {lang === 'kn' ? rec.description_kn : rec.description_en}
                        </p>
                      </div>
                    ))}

                  <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <p>{t(lang, 'medicalDisclaimer')}</p>
                  </div>
                </div>
              )}

              {/* Section 2: Govt Schemes & Vaccines */}
              {healthTab === 'schemes' && (
                <div className="space-y-4">
                  {recommendations
                    .filter((r) => r.category === 'vaccination' || r.category === 'scheme')
                    .map((rec) => (
                      <div
                        key={rec.recommendation_id}
                        className="rounded-2xl border border-[#DCE8D8] bg-white p-5"
                      >
                        <p className="text-xs font-medium text-[#2E7D32] capitalize">
                          {rec.category === 'vaccination' ? 'Karnataka Vaccination Program' : 'Government Scheme'} ·{' '}
                          {rec.effective_date}
                        </p>
                        <h3 className="mt-1 text-base font-bold text-[#142817]">
                          {lang === 'kn' ? rec.title_kn : rec.title_en}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-[#4B634E]">
                          {lang === 'kn' ? rec.description_kn : rec.description_en}
                        </p>
                      </div>
                    ))}
                </div>
              )}

              {/* Section 3: Nearby Doctors (Village -> District fallback) */}
              {healthTab === 'doctors' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[#DCE8D8] bg-white px-4 py-3 text-xs font-medium text-[#2E7D32]">
                    {doctors.matchScope === 'village'
                      ? `${t(lang, 'villageMatchNote')} (${farmer.village})`
                      : doctors.matchScope === 'district'
                        ? `${t(lang, 'districtMatchNote')} (${farmer.district})`
                        : t(lang, 'nearestMatchNote')}
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {displayedDoctors.map((doc) => (
                      <div
                        key={doc.doctor_id}
                        className="flex flex-col justify-between rounded-2xl border border-[#DCE8D8] bg-white p-5"
                      >
                        <div>
                          <p className="text-xs font-medium text-[#2E7D32]">
                            {doc.village} · {doc.district}
                          </p>
                          <h3 className="mt-1 text-base font-bold text-[#142817]">{doc.name}</h3>
                          <p className="text-xs font-medium text-[#4B634E]">{doc.specialization}</p>
                          <p className="mt-2 text-xs text-[#334D36]">{doc.clinic_area}</p>
                          <p className="mt-1 text-xs text-[#4B634E]">{doc.availability_timing}</p>
                          <p className="mt-2 text-xs text-[#4B634E]">
                            Services: {doc.services_offered.join(' · ')}
                          </p>
                        </div>

                        <a
                          href={`tel:${doc.phone_number}`}
                          className="mt-4 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#2E7D32] px-4 text-sm font-semibold text-white hover:bg-[#236326]"
                        >
                          <Phone className="h-4 w-4" />
                          <span>
                            {t(lang, 'callDoctor')} · {doc.phone_number}
                          </span>
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* PROFILE TAB */}
          {tab === 'profile' && (
            <section className="mx-auto max-w-2xl space-y-5">
              <div className="rounded-2xl border border-[#DCE8D8] bg-white p-6">
                <div className="flex items-center gap-4">
                  <img
                    src={
                      farmer.profile_photo ||
                      '/src/assets/images/farmer_avatar_default_1796589975220.jpg'
                    }
                    alt={farmer.full_name}
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 rounded-2xl border border-[#DCE8D8] object-cover"
                  />
                  <div>
                    <h2 className="text-lg font-bold text-[#142817]">{farmer.full_name}</h2>
                    <p className="text-xs text-[#4B634E]">
                      {farmer.phone_number} · {farmer.district} ({farmer.pin_code})
                    </p>
                  </div>
                </div>

                <div className="mt-5 rounded-xl border border-[#A8E6A3] bg-[#EFF6EC] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[#2E7D32]">{t(lang, 'farmerId')}</p>
                      <p className="mt-0.5 font-mono-tabular text-lg font-bold text-[#142817]">
                        {farmer.farmer_id}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyId}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DCE8D8] bg-white px-3 text-xs font-semibold text-[#142817] cursor-pointer"
                    >
                      {copiedId ? <Check className="h-4 w-4 text-[#2E7D32]" /> : <Copy className="h-4 w-4" />}
                      <span>{copiedId ? t(lang, 'copied') : t(lang, 'copyId')}</span>
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-[#334D36]">{t(lang, 'immutableIdNote')}</p>
                </div>

                <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#334D36]">
                      {t(lang, 'village')}
                    </label>
                    <input
                      type="text"
                      value={editVillage}
                      onChange={(e) => setEditVillage(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm outline-none focus:border-[#2E7D32]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#334D36]">
                        {t(lang, 'cattleCount')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editCattle}
                        onChange={(e) => setEditCattle(Number(e.target.value))}
                        className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm font-mono-tabular outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#334D36]">
                        {t(lang, 'buffaloCount')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editBuffalo}
                        onChange={(e) => setEditBuffalo(Number(e.target.value))}
                        className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm font-mono-tabular outline-none"
                      />
                    </div>
                  </div>

                  {profileNotice && (
                    <p className="text-xs font-medium text-[#2E7D32]">{profileNotice}</p>
                  )}

                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full min-h-[46px] rounded-xl bg-[#2E7D32] text-sm font-semibold text-white hover:bg-[#236326] cursor-pointer"
                  >
                    {t(lang, 'saveProfile')}
                  </button>
                </form>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (5 tabs: Home, Milk Records, Graphs, Health, Profile) */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-5 items-center border-t border-[#DCE8D8] bg-white/95 backdrop-blur-md pb-safe md:hidden">
        {navItems.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                active ? 'text-[#2E7D32]' : 'text-[#567059]'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[68px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Price Breakdown Modal */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl border border-[#DCE8D8] bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#142817]">{t(lang, 'priceBreakdown')}</h3>
                <p className="text-xs text-[#4B634E] font-mono-tabular">
                  {selectedRecord.date} · {selectedRecord.shift} · Rule v{selectedRecord.pricing_rule_version}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#4B634E] hover:bg-[#EFF6EC]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 rounded-xl bg-[#F8FBF6] p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-[#4B634E]">Quantity Supplied</span>
                <span className="font-mono-tabular font-semibold">{selectedRecord.litres.toFixed(2)} L</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4B634E]">Measured Quality</span>
                <span className="font-mono-tabular font-semibold">
                  {selectedRecord.fat.toFixed(1)}% FAT · {selectedRecord.snf.toFixed(1)}% SNF
                </span>
              </div>
              <div className="border-t border-[#DCE8D8] pt-2 flex justify-between">
                <span className="text-[#4B634E]">Base Procurement Amount</span>
                <span className="font-mono-tabular">₹{selectedRecord.base_amount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4B634E]">FAT Quality Adjustment</span>
                <span className="font-mono-tabular">
                  {selectedRecord.fat_bonus >= 0 ? '+' : ''}₹{selectedRecord.fat_bonus.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4B634E]">SNF Quality Adjustment</span>
                <span className="font-mono-tabular">
                  {selectedRecord.snf_bonus >= 0 ? '+' : ''}₹{selectedRecord.snf_bonus.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4B634E]">
                  Karnataka State Incentive (₹{selectedRecord.incentive_per_litre.toFixed(2)}/L)
                </span>
                <span className="font-mono-tabular text-[#2E7D32]">
                  +₹{selectedRecord.total_incentive.toFixed(2)}
                </span>
              </div>
              <div className="border-t border-[#DCE8D8] pt-2.5 flex justify-between text-base font-bold">
                <span>Total Credited</span>
                <span className="font-mono-tabular text-[#2E7D32]">
                  ₹{selectedRecord.final_payment.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
