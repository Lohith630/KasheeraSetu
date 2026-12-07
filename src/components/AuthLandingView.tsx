import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Languages,
  PhoneCall,
  ShieldCheck,
  Tractor,
  UserCheck,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type { KarnatakaDistrict, LanguageCode, PricingRule } from '../types';
import { apiFetch } from '../utils/api';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthLandingViewProps {
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  districts: KarnatakaDistrict[];
  activePricingRule: PricingRule | null;
  onFarmerLoginSuccess: (token: string, farmer: unknown) => void;
  onMilkTakerLoginSuccess: (token: string, milkTaker: unknown, notice?: string) => void;
  onAdminLoginSuccess: (token: string) => void;
}

type PortalTab = 'farmer' | 'milk_taker' | 'admin';

export const AuthLandingView: React.FC<AuthLandingViewProps> = ({
  lang,
  setLang,
  districts,
  activePricingRule,
  onFarmerLoginSuccess,
  onMilkTakerLoginSuccess,
  onAdminLoginSuccess,
}) => {
  const [portal, setPortal] = useState<PortalTab>('farmer');
  const [farmerMode, setFarmerMode] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Farmer Login state
  const [loginName, setLoginName] = useState('');
  const [loginPhone, setLoginPhone] = useState('');
  const [loginFarmerId, setLoginFarmerId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginOtp, setLoginOtp] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [needsPasswordSetup, setNeedsPasswordSetup] = useState(false);
  const [previewOtp, setPreviewOtp] = useState('');
  const [newPasswordOnOtp, setNewPasswordOnOtp] = useState('');

  // Farmer Register state
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regVillage, setRegVillage] = useState('');
  const [regDistrict, setRegDistrict] = useState('Chitradurga');
  const [regPin, setRegPin] = useState('577501');
  const [regCattle, setRegCattle] = useState(2);
  const [regBuffalo, setRegBuffalo] = useState(1);
  const [regLang, setRegLang] = useState<LanguageCode>(lang);
  const [regPassword, setRegPassword] = useState('');
  const [regPhoto, setRegPhoto] = useState('');
  const [registeredCard, setRegisteredCard] = useState<{
    farmerId: string;
    token: string;
    farmer: unknown;
  } | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Milk Taker state
  const [mtName, setMtName] = useState('');
  const [mtVillage, setMtVillage] = useState('');
  const [mtFarmerId, setMtFarmerId] = useState('');

  // Admin state
  const [adminStatus, setAdminStatus] = useState<{
    configured: boolean;
    mode: 'env' | 'claimed' | 'unclaimed';
  } | null>(null);
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');

  useEffect(() => {
    apiFetch<{ configured: boolean; mode: 'env' | 'claimed' | 'unclaimed' }>('/api/auth/admin/status')
      .then(setAdminStatus)
      .catch(() => {});
  }, []);

  const selectedDistrictObj =
    districts.find((d) => d.name_en === regDistrict) || districts[15] || { code: '16', name_en: 'Chitradurga' };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400_000) {
      setError('Please choose a photo smaller than 400 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setRegPhoto(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSendOtp = async () => {
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        sent: boolean;
        previewOtp?: string;
        needsPasswordSetup: boolean;
        message: string;
      }>('/api/auth/farmer/otp', {
        method: 'POST',
        body: {
          full_name: loginName,
          phone_number: loginPhone,
          farmer_id: loginFarmerId,
        },
      });
      setOtpRequested(true);
      setNeedsPasswordSetup(res.needsPasswordSetup);
      setPreviewOtp(res.previewOtp || '');
      setInfoMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleFarmerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; farmer: unknown }>('/api/auth/farmer/login', {
        method: 'POST',
        body: {
          full_name: loginName,
          phone_number: loginPhone,
          farmer_id: loginFarmerId,
          password: loginPassword,
          otp: loginOtp,
          new_password: newPasswordOnOtp,
        },
      });
      onFarmerLoginSuccess(res.token, res.farmer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleFarmerRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        farmer: { farmer_id: string };
      }>('/api/auth/farmer/register', {
        method: 'POST',
        body: {
          full_name: regName,
          phone_number: regPhone,
          village: regVillage,
          district: regDistrict,
          pin_code: regPin,
          cattle_count: regCattle,
          buffalo_count: regBuffalo,
          preferred_language: regLang,
          profile_photo: regPhoto,
          password: regPassword,
        },
      });
      setRegisteredCard({
        farmerId: res.farmer.farmer_id,
        token: res.token,
        farmer: res.farmer,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleMilkTakerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        milkTaker: unknown;
        evictedOldest: boolean;
      }>('/api/auth/milk-taker/login', {
        method: 'POST',
        body: {
          name: mtName,
          village: mtVillage,
          farmer_id: mtFarmerId,
        },
      });
      onMilkTakerLoginSuccess(
        res.token,
        res.milkTaker,
        res.evictedOldest
          ? 'Oldest active device session was signed out (2-device limit).'
          : undefined
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Milk Taker sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (adminStatus && !adminStatus.configured) {
        if (adminPassword !== adminConfirmPassword) {
          throw new Error('Passwords do not match.');
        }
        const res = await apiFetch<{ token: string }>('/api/auth/admin/claim', {
          method: 'POST',
          body: { password: adminPassword },
        });
        onAdminLoginSuccess(res.token);
      } else {
        const res = await apiFetch<{ token: string }>('/api/auth/admin/login', {
          method: 'POST',
          body: { password: adminPassword },
        });
        onAdminLoginSuccess(res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const fillSampleFarmer = () => {
    setError('');
    setLoginName('Ramesh Gowda');
    setLoginPhone('9845012345');
    setLoginFarmerId('16-577501-000123');
  };

  const fillSampleMilkTaker = () => {
    setError('');
    setMtName('Ramesh Gowda');
    setMtVillage('Holalkere Road');
    setMtFarmerId('16-577501-000123');
  };

  return (
    <div className="min-h-screen bg-[#F8FBF6] text-[#142817]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-[#DCE8D8] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3 sm:px-6">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-[#2E7D32] whitespace-nowrap shrink-0 sm:text-xl"
          >
            {t(lang, 'brand')}
          </a>

          <nav className="hidden items-center gap-6 text-sm font-medium text-[#4B634E] md:flex">
            <a
              href="#rates"
              className="transition-colors hover:text-[#142817] whitespace-nowrap shrink-0"
            >
              {t(lang, 'baseRateLabel')}
            </a>
            <a
              href="tel:1962"
              className="transition-colors hover:text-[#142817] whitespace-nowrap shrink-0"
            >
              1962 Vet Helpline
            </a>
            <button
              type="button"
              onClick={() => setPortal('milk_taker')}
              className="transition-colors hover:text-[#142817] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, 'milkTakerPortal')}
            </button>
            <button
              type="button"
              onClick={() => setPortal('admin')}
              className="transition-colors hover:text-[#142817] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, 'adminPortal')}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'kn' : 'en')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DCE8D8] bg-[#F8FBF6] px-3 py-1.5 text-xs font-semibold text-[#142817] hover:bg-[#EFF6EC] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Languages className="h-4 w-4 text-[#2E7D32]" />
              <span>{lang === 'en' ? 'ಕನ್ನಡ' : 'English'}</span>
            </button>
            <PWAInstallButton lang={lang} />
          </div>
        </div>
      </header>

      {/* Main Hero & Auth Split */}
      <main id="top" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-10">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          {/* Left Hero Column */}
          <div className="flex flex-col justify-between gap-6 lg:col-span-7">
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#2E7D32]">
                {t(lang, 'tagline')}
              </p>
              <h1 className="mt-2 text-3xl font-bold leading-tight text-[#142817] sm:text-4xl lg:text-[2.65rem]">
                {t(lang, 'heroTitle')}
              </h1>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#4B634E]">
                {t(lang, 'heroSubtitle')}
              </p>
            </div>

            {/* Hero Photography Card */}
            <div className="relative overflow-hidden rounded-2xl border border-[#DCE8D8] bg-[#EFF6EC]">
              <img
                src="/src/assets/images/hero_karnataka_dairy_1796589974244.jpg"
                alt="Karnataka dairy pasture and village milk collection center"
                referrerPolicy="no-referrer"
                className="h-56 w-full object-cover sm:h-72 lg:h-80"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-5 text-white">
                <p className="text-xs font-medium text-[#A8E6A3]">
                  24/7 Milk Records · Morning &amp; Evening Shifts · Kannada &amp; English
                </p>
                <p className="mt-1 text-sm font-semibold">
                  Chitradurga · Mandya · Hassan · Tumakuru · All 31 Karnataka Districts
                </p>
              </div>
            </div>

            {/* Active Procurement Rate KPI Strip */}
            <div id="rates" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[#DCE8D8] bg-white p-4">
                <p className="text-xs text-[#4B634E]">{t(lang, 'baseRateLabel')}</p>
                <p className="mt-1 text-xl font-bold text-[#142817] font-mono-tabular">
                  ₹{activePricingRule?.base_rate.toFixed(2) || '42.00'}
                </p>
              </div>
              <div className="rounded-xl border border-[#DCE8D8] bg-white p-4">
                <p className="text-xs text-[#4B634E]">{t(lang, 'incentiveLabel')}</p>
                <p className="mt-1 text-xl font-bold text-[#2E7D32] font-mono-tabular">
                  +₹{activePricingRule?.incentive_amount.toFixed(2) || '5.00'}
                </p>
              </div>
              <div className="rounded-xl border border-[#A8E6A3] bg-[#EFF6EC] p-4">
                <p className="text-xs font-medium text-[#2E7D32]">{t(lang, 'effectiveRateLabel')}</p>
                <p className="mt-1 text-xl font-bold text-[#142817] font-mono-tabular">
                  ₹{((activePricingRule?.base_rate || 42) + (activePricingRule?.incentive_amount || 5)).toFixed(2)}/L
                </p>
              </div>
              <a
                href="tel:1962"
                className="flex flex-col justify-between rounded-xl border border-[#DCE8D8] bg-white p-4 transition-colors hover:border-[#4CAF50]"
              >
                <span className="text-xs text-[#4B634E]">24/7 Animal Helpline</span>
                <span className="mt-1 inline-flex items-center gap-1.5 text-lg font-bold text-[#2E7D32] font-mono-tabular">
                  <PhoneCall className="h-4 w-4" />
                  1962
                </span>
              </a>
            </div>
          </div>

          {/* Right Auth & Onboarding Panel */}
          <div className="lg:col-span-5">
            <div className="h-full rounded-2xl border border-[#DCE8D8] bg-white p-5 sm:p-6">
              {/* Role Selector */}
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EFF6EC] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPortal('farmer');
                    setError('');
                  }}
                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    portal === 'farmer' ? 'bg-[#2E7D32] text-white' : 'text-[#334D36] hover:bg-white/70'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Farmer</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPortal('milk_taker');
                    setError('');
                  }}
                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    portal === 'milk_taker' ? 'bg-[#2E7D32] text-white' : 'text-[#334D36] hover:bg-white/70'
                  }`}
                >
                  <Tractor className="h-3.5 w-3.5" />
                  <span>Milk Taker</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPortal('admin');
                    setError('');
                  }}
                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    portal === 'admin' ? 'bg-[#2E7D32] text-white' : 'text-[#334D36] hover:bg-white/70'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Admin</span>
                </button>
              </div>

              {error && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                  {error}
                </div>
              )}

              {infoMsg && (
                <div className="mt-4 rounded-xl border border-[#A8E6A3] bg-[#EFF6EC] px-4 py-3 text-xs font-medium text-[#1B4D1E]">
                  {infoMsg}
                </div>
              )}

              {/* FARMER PORTAL */}
              {portal === 'farmer' && (
                <div className="mt-5">
                  {registeredCard ? (
                    <div className="space-y-4 rounded-2xl border border-[#A8E6A3] bg-[#EFF6EC] p-5 text-center">
                      <p className="text-xs font-semibold text-[#2E7D32]">Registration Complete</p>
                      <h2 className="text-xl font-bold text-[#142817]">Your Permanent Farmer ID</h2>
                      <div className="rounded-xl border border-[#DCE8D8] bg-white px-4 py-4 font-mono-tabular text-2xl font-bold tracking-wider text-[#2E7D32]">
                        {registeredCard.farmerId}
                      </div>
                      <p className="text-xs text-[#4B634E]">
                        Save or copy this ID. Share it at your village milk collection center whenever you deliver milk.
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(registeredCard.farmerId);
                            setCopiedId(true);
                            setTimeout(() => setCopiedId(false), 2000);
                          }}
                          className="flex flex-1 min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#DCE8D8] bg-white px-4 text-sm font-semibold text-[#142817] cursor-pointer"
                        >
                          {copiedId ? <Check className="h-4 w-4 text-[#2E7D32]" /> : <Copy className="h-4 w-4" />}
                          <span>{copiedId ? t(lang, 'copied') : t(lang, 'copyId')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onFarmerLoginSuccess(registeredCard.token, registeredCard.farmer)}
                          className="flex flex-1 min-h-[44px] items-center justify-center rounded-xl bg-[#2E7D32] px-4 text-sm font-semibold text-white hover:bg-[#236326] cursor-pointer"
                        >
                          Open Dashboard
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex border-b border-[#DCE8D8]">
                        <button
                          type="button"
                          onClick={() => {
                            setFarmerMode('login');
                            setError('');
                          }}
                          className={`flex-1 pb-3 text-sm font-semibold transition-colors cursor-pointer ${
                            farmerMode === 'login'
                              ? 'border-b-2 border-[#2E7D32] text-[#2E7D32]'
                              : 'text-[#4B634E]'
                          }`}
                        >
                          {t(lang, 'loginTab')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFarmerMode('register');
                            setError('');
                          }}
                          className={`flex-1 pb-3 text-sm font-semibold transition-colors cursor-pointer ${
                            farmerMode === 'register'
                              ? 'border-b-2 border-[#2E7D32] text-[#2E7D32]'
                              : 'text-[#4B634E]'
                          }`}
                        >
                          {t(lang, 'registerTab')}
                        </button>
                      </div>

                      {farmerMode === 'login' ? (
                        <form onSubmit={handleFarmerLogin} className="mt-4 space-y-3.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-[#4B634E]">
                              Sign in with Name + Phone + Farmer ID
                            </span>
                            <button
                              type="button"
                              onClick={fillSampleFarmer}
                              className="text-xs font-semibold text-[#2E7D32] underline-offset-2 hover:underline cursor-pointer"
                            >
                              {t(lang, 'sampleFill')}
                            </button>
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-medium text-[#334D36]">
                              {t(lang, 'fullName')}
                            </label>
                            <input
                              type="text"
                              required
                              value={loginName}
                              onChange={(e) => setLoginName(e.target.value)}
                              placeholder="Ramesh Gowda"
                              className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm outline-none focus:border-[#2E7D32] focus:bg-white"
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-medium text-[#334D36]">
                              {t(lang, 'phoneNumber')}
                            </label>
                            <input
                              type="tel"
                              required
                              value={loginPhone}
                              onChange={(e) => setLoginPhone(e.target.value)}
                              placeholder="9845012345"
                              className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm font-mono-tabular outline-none focus:border-[#2E7D32] focus:bg-white"
                            />
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-medium text-[#334D36]">
                              {t(lang, 'farmerId')}
                            </label>
                            <input
                              type="text"
                              required
                              value={loginFarmerId}
                              onChange={(e) => setLoginFarmerId(e.target.value)}
                              placeholder="16-577501-000123"
                              className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm font-mono-tabular outline-none focus:border-[#2E7D32] focus:bg-white"
                            />
                          </div>

                          {!otpRequested ? (
                            <div className="space-y-3">
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                  {t(lang, 'passwordLabel')}
                                </label>
                                <input
                                  type="password"
                                  value={loginPassword}
                                  onChange={(e) => setLoginPassword(e.target.value)}
                                  placeholder="Enter password or verify via OTP"
                                  className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm outline-none focus:border-[#2E7D32] focus:bg-white"
                                />
                              </div>

                              <div className="flex flex-col gap-2 sm:flex-row">
                                <button
                                  type="submit"
                                  disabled={loading}
                                  className="flex-1 min-h-[46px] rounded-xl bg-[#2E7D32] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#236326] disabled:opacity-60 cursor-pointer"
                                >
                                  {t(lang, 'signInWithPassword')}
                                </button>
                                <button
                                  type="button"
                                  disabled={loading || !loginName || !loginPhone || !loginFarmerId}
                                  onClick={handleSendOtp}
                                  className="min-h-[46px] rounded-xl border border-[#2E7D32] bg-white px-4 text-sm font-semibold text-[#2E7D32] hover:bg-[#EFF6EC] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                >
                                  {t(lang, 'sendOtp')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-3 rounded-xl border border-[#A8E6A3] bg-[#F8FBF6] p-3.5">
                              {previewOtp && (
                                <p className="text-xs text-[#2E7D32]">
                                  Preview Verification Code:{' '}
                                  <strong className="font-mono-tabular text-sm">{previewOtp}</strong>
                                </p>
                              )}
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                  {t(lang, 'otpCode')}
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={loginOtp}
                                  onChange={(e) => setLoginOtp(e.target.value)}
                                  placeholder="6-digit OTP"
                                  className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-white px-3.5 text-sm font-mono-tabular outline-none focus:border-[#2E7D32]"
                                />
                              </div>
                              {needsPasswordSetup && (
                                <div>
                                  <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                    Set Future Password (optional)
                                  </label>
                                  <input
                                    type="password"
                                    value={newPasswordOnOtp}
                                    onChange={(e) => setNewPasswordOnOtp(e.target.value)}
                                    placeholder="Set 4+ character password"
                                    className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-white px-3.5 text-sm outline-none focus:border-[#2E7D32]"
                                  />
                                </div>
                              )}
                              <button
                                type="submit"
                                disabled={loading}
                                className="w-full min-h-[46px] rounded-xl bg-[#2E7D32] px-4 text-sm font-semibold text-white hover:bg-[#236326] cursor-pointer"
                              >
                                {t(lang, 'verifyAndLogin')}
                              </button>
                            </div>
                          )}
                        </form>
                      ) : (
                        <form onSubmit={handleFarmerRegister} className="mt-4 space-y-3">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                {t(lang, 'fullName')} *
                              </label>
                              <input
                                type="text"
                                required
                                value={regName}
                                onChange={(e) => setRegName(e.target.value)}
                                placeholder="Manjunath Gowda"
                                className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm outline-none focus:border-[#2E7D32]"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                {t(lang, 'phoneNumber')} *
                              </label>
                              <input
                                type="tel"
                                required
                                value={regPhone}
                                onChange={(e) => setRegPhone(e.target.value)}
                                placeholder="9845098450"
                                className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm font-mono-tabular outline-none focus:border-[#2E7D32]"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                {t(lang, 'district')} *
                              </label>
                              <select
                                value={regDistrict}
                                onChange={(e) => setRegDistrict(e.target.value)}
                                className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm outline-none focus:border-[#2E7D32]"
                              >
                                {districts.map((d) => (
                                  <option key={d.code} value={d.name_en}>
                                    {d.code} — {lang === 'kn' ? d.name_kn : d.name_en}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                {t(lang, 'pinCode')} *
                              </label>
                              <input
                                type="text"
                                required
                                maxLength={6}
                                value={regPin}
                                onChange={(e) => setRegPin(e.target.value)}
                                placeholder="577501"
                                className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm font-mono-tabular outline-none focus:border-[#2E7D32]"
                              />
                            </div>
                          </div>

                          <div className="rounded-xl border border-[#DCE8D8] bg-[#EFF6EC] px-3.5 py-2 text-xs text-[#2E7D32]">
                            ID Preview:{' '}
                            <span className="font-mono-tabular font-bold">
                              {selectedDistrictObj.code}-{regPin || '577501'}-XXXXXX
                            </span>
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-medium text-[#334D36]">
                              {t(lang, 'village')} *
                            </label>
                            <input
                              type="text"
                              required
                              value={regVillage}
                              onChange={(e) => setRegVillage(e.target.value)}
                              placeholder="Holalkere Road"
                              className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm outline-none focus:border-[#2E7D32]"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                {t(lang, 'cattleCount')}
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={regCattle}
                                onChange={(e) => setRegCattle(Number(e.target.value))}
                                className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm font-mono-tabular outline-none"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                {t(lang, 'buffaloCount')}
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={regBuffalo}
                                onChange={(e) => setRegBuffalo(Number(e.target.value))}
                                className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm font-mono-tabular outline-none"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                Language
                              </label>
                              <select
                                value={regLang}
                                onChange={(e) => setRegLang(e.target.value as LanguageCode)}
                                className="w-full min-h-[42px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-2 text-sm outline-none"
                              >
                                <option value="en">English</option>
                                <option value="kn">ಕನ್ನಡ</option>
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                {t(lang, 'passwordLabel')} *
                              </label>
                              <input
                                type="password"
                                required
                                minLength={4}
                                value={regPassword}
                                onChange={(e) => setRegPassword(e.target.value)}
                                placeholder="4+ chars"
                                className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3 text-sm outline-none focus:border-[#2E7D32]"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-[#334D36]">
                                Photo (optional)
                              </label>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handlePhotoUpload}
                                className="w-full py-2 text-xs text-[#4B634E]"
                              />
                            </div>
                          </div>

                          <button
                            type="submit"
                            disabled={loading}
                            className="w-full min-h-[48px] rounded-xl bg-[#2E7D32] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#236326] disabled:opacity-60 cursor-pointer"
                          >
                            {t(lang, 'registerButton')}
                          </button>
                        </form>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* MILK TAKER PORTAL */}
              {portal === 'milk_taker' && (
                <form onSubmit={handleMilkTakerLogin} className="mt-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-[#142817]">{t(lang, 'takerLoginTitle')}</h2>
                      <p className="mt-0.5 text-xs text-[#4B634E]">{t(lang, 'takerLoginDesc')}</p>
                    </div>
                    <button
                      type="button"
                      onClick={fillSampleMilkTaker}
                      className="text-xs font-semibold text-[#2E7D32] hover:underline shrink-0 cursor-pointer"
                    >
                      Fill Sample
                    </button>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#334D36]">
                      {t(lang, 'fullName')}
                    </label>
                    <input
                      type="text"
                      required
                      value={mtName}
                      onChange={(e) => setMtName(e.target.value)}
                      placeholder="Ramesh Gowda"
                      className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm outline-none focus:border-[#2E7D32]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#334D36]">
                      {t(lang, 'village')}
                    </label>
                    <input
                      type="text"
                      required
                      value={mtVillage}
                      onChange={(e) => setMtVillage(e.target.value)}
                      placeholder="Holalkere Road"
                      className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm outline-none focus:border-[#2E7D32]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#334D36]">
                      {t(lang, 'farmerId')}
                    </label>
                    <input
                      type="text"
                      required
                      value={mtFarmerId}
                      onChange={(e) => setMtFarmerId(e.target.value)}
                      placeholder="16-577501-000123"
                      className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm font-mono-tabular outline-none focus:border-[#2E7D32]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] rounded-xl bg-[#2E7D32] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#236326] disabled:opacity-60 cursor-pointer"
                  >
                    Open Milk Collection Desk
                  </button>
                </form>
              )}

              {/* ADMIN PORTAL */}
              {portal === 'admin' && (
                <form onSubmit={handleAdminSubmit} className="mt-5 space-y-4">
                  <div className="flex items-start gap-3 rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] p-3.5">
                    <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#2E7D32]" />
                    <div>
                      <h2 className="text-sm font-bold text-[#142817]">
                        {adminStatus && !adminStatus.configured
                          ? 'First-Run Admin Setup'
                          : 'Cooperative Administrator Sign In'}
                      </h2>
                      <p className="mt-0.5 text-xs text-[#4B634E]">
                        {adminStatus && !adminStatus.configured
                          ? 'No admin passcode is configured yet. Create your secure admin password once to claim ownership.'
                          : 'Manage farmers, milk takers, pricing rules, doctors, health notices, and audit logs.'}
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#334D36]">
                      Admin Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm outline-none focus:border-[#2E7D32]"
                    />
                  </div>

                  {adminStatus && !adminStatus.configured && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#334D36]">
                        Confirm Admin Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={adminConfirmPassword}
                        onChange={(e) => setAdminConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full min-h-[44px] rounded-xl border border-[#DCE8D8] bg-[#F8FBF6] px-3.5 text-sm outline-none focus:border-[#2E7D32]"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] rounded-xl bg-[#2E7D32] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#236326] disabled:opacity-60 cursor-pointer"
                  >
                    {adminStatus && !adminStatus.configured
                      ? 'Set Admin Password & Enter'
                      : 'Sign In to Admin Panel'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
