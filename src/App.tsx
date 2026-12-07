import { useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthLandingView } from './components/AuthLandingView';
import { FarmerDashboard } from './components/FarmerDashboard';
import { MilkTakerDashboard } from './components/MilkTakerDashboard';
import { OfflineIndicator } from './components/PWAInstallButton';
import type { KarnatakaDistrict, LanguageCode, PricingRule, UserRole } from './types';
import { apiFetch } from './utils/api';

interface PublicConfig {
  districts: KarnatakaDistrict[];
  activePricingRule: PricingRule;
}

export default function App() {
  const [lang, setLang] = useState<LanguageCode>('en');
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | undefined>(undefined);
  const [districts, setDistricts] = useState<KarnatakaDistrict[]>([]);
  const [activePricingRule, setActivePricingRule] = useState<PricingRule | null>(null);

  useEffect(() => {
    apiFetch<PublicConfig>('/api/public/config')
      .then((cfg) => {
        setDistricts(cfg.districts);
        setActivePricingRule(cfg.activePricingRule);
      })
      .catch(() => {});
  }, []);

  const handleLogout = async () => {
    if (authToken) {
      try {
        await apiFetch('/api/auth/logout', { method: 'POST', token: authToken });
      } catch {
        // Ignore network errors on logout
      }
    }
    setAuthToken(null);
    setRole(null);
    setSessionNotice(undefined);
  };

  return (
    <>
      {!authToken || !role ? (
        <AuthLandingView
          lang={lang}
          setLang={setLang}
          districts={districts}
          activePricingRule={activePricingRule}
          onFarmerLoginSuccess={(token, farmer) => {
            const f = farmer as { preferred_language?: LanguageCode };
            if (f?.preferred_language === 'kn' || f?.preferred_language === 'en') {
              setLang(f.preferred_language);
            }
            setAuthToken(token);
            setRole('farmer');
          }}
          onMilkTakerLoginSuccess={(token, _mt, notice) => {
            setSessionNotice(notice);
            setAuthToken(token);
            setRole('milk_taker');
          }}
          onAdminLoginSuccess={(token) => {
            setAuthToken(token);
            setRole('admin');
          }}
        />
      ) : role === 'farmer' ? (
        <FarmerDashboard token={authToken} lang={lang} setLang={setLang} onLogout={handleLogout} />
      ) : role === 'milk_taker' ? (
        <MilkTakerDashboard
          token={authToken}
          lang={lang}
          setLang={setLang}
          sessionNotice={sessionNotice}
          onLogout={handleLogout}
        />
      ) : (
        <AdminDashboard
          token={authToken}
          lang={lang}
          setLang={setLang}
          districts={districts}
          onLogout={handleLogout}
        />
      )}

      <OfflineIndicator lang={lang} />
    </>
  );
}
