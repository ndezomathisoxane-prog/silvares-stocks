import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useBrandConfig } from '../../config/brand.config';
import { BrandLogo, BrandShowcasePanel } from './BrandShowcasePanel';
import { LoginForm } from './LoginForm';
import { RegisterOrganizationWizard } from './RegisterOrganizationWizard';
import { ForgotPasswordForm } from './ForgotPasswordForm';

type AuthView = 'login' | 'register' | 'forgot_password';

export const AuthPage: React.FC = () => {
  const [view, setView] = useState<AuthView>('login');
  const [forgotPrefillEmail, setForgotPrefillEmail] = useState('');
  const activeBrand = useBrandConfig();

  useEffect(() => {
    document.title = `${activeBrand.appName} — Connexion`;
  }, [activeBrand.appName]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between">
      {/* Mobile compact header (brand logo + quick view toggle) */}
      <header className="lg:hidden border-b border-slate-800 bg-slate-950/95 px-4 py-3.5 sticky top-0 z-20 backdrop-blur-sm">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
          <BrandLogo compact />
          <button
            type="button"
            onClick={() => setView(view === 'register' ? 'login' : 'register')}
            className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {view === 'register' ? 'Se connecter' : 'Créer une organisation'}
          </button>
        </div>
      </header>

      {/* Main Two-Column Responsive Container */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        <div className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Left Column (Desktop): White-label visual, slogan & 3 key benefits */}
          <div className="lg:col-span-5 order-2 lg:order-1 flex flex-col">
            <BrandShowcasePanel />
          </div>

          {/* Right Column (Desktop) / Priority on Mobile: Auth Forms */}
          <section
            aria-label="Authentification"
            className="lg:col-span-7 order-1 lg:order-2 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 lg:p-10 shadow-2xl flex flex-col justify-center"
          >
            <AnimatePresence mode="wait">
              {view === 'login' && (
                <motion.div
                  key="auth-login"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                >
                  <LoginForm
                    onGoToRegister={() => setView('register')}
                    onGoToForgotPassword={(currentEmail) => {
                      setForgotPrefillEmail(currentEmail);
                      setView('forgot_password');
                    }}
                  />
                </motion.div>
              )}

              {view === 'forgot_password' && (
                <motion.div
                  key="auth-forgot"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                >
                  <ForgotPasswordForm
                    initialEmail={forgotPrefillEmail}
                    onBackToLogin={() => setView('login')}
                  />
                </motion.div>
              )}

              {view === 'register' && (
                <motion.div
                  key="auth-register"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                >
                  <RegisterOrganizationWizard onGoToLogin={() => setView('login')} />
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>
      </main>
    </div>
  );
};
