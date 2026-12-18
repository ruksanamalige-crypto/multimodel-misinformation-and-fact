import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BookOpen,
  FileSearch,
  History,
  Home,
  Info,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageSquareText,
  Shield,
  UploadCloud,
  X,
} from 'lucide-react';
import { auth, logOut, signInWithGoogle } from './lib/firebase.ts';
import type { PageRoute } from './types/verification.ts';
import { AboutPage } from './pages/AboutPage.tsx';
import { CaptionAnalysisPage } from './pages/CaptionAnalysisPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { HelpPage } from './pages/HelpPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { ResultsPage } from './pages/ResultsPage.tsx';
import { UploadVerifyPage } from './pages/UploadVerifyPage.tsx';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<PageRoute>('home');
  const [selectedVerificationId, setSelectedVerificationId] = useState<number | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  };

  const handleSignOut = async () => {
    await logOut();
    if (activePage !== 'home' && activePage !== 'about' && activePage !== 'help') {
      setActivePage('home');
    }
  };

  const navigate = (page: PageRoute, verificationId?: number) => {
    setActivePage(page);
    if (typeof verificationId === 'number') {
      setSelectedVerificationId(verificationId);
    }
    setMobileMenuOpen(false);
  };

  const navItems: Array<{
    id: PageRoute;
    label: string;
    Icon: typeof Home;
    requiresAuth?: boolean;
  }> = [
    { id: 'home', label: 'Home', Icon: Home },
    { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard, requiresAuth: true },
    { id: 'upload', label: 'Upload & Verify', Icon: UploadCloud, requiresAuth: true },
    { id: 'caption', label: 'Caption Analysis', Icon: MessageSquareText, requiresAuth: true },
    { id: 'results', label: 'Verification Results', Icon: FileSearch, requiresAuth: true },
    { id: 'history', label: 'Analysis History', Icon: History, requiresAuth: true },
    { id: 'about', label: 'About & Architecture', Icon: Info },
    { id: 'help', label: 'Help & Docs', Icon: BookOpen },
  ];

  const pageLabels: Record<PageRoute, string> = {
    home: 'Home',
    dashboard: 'Dashboard',
    upload: 'Upload & Verify',
    caption: 'Caption Analysis',
    results: 'Verification Results',
    history: 'Analysis History',
    about: 'About & Architecture',
    help: 'Help & Documentation',
  };

  const protectedPages = new Set<PageRoute>(['dashboard', 'upload', 'caption', 'results', 'history']);
  const needsSignInGate = protectedPages.has(activePage) && !user && !authLoading;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-[#0F172A] text-slate-100 shrink-0 border-r border-slate-800">
        <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-800">
          <Shield className="w-5 h-5 text-blue-400 shrink-0" />
          <span className="font-display font-bold text-base tracking-tight whitespace-nowrap">
            VeritasLens
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.Icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-xs text-slate-400">
          {user ? (
            <div className="space-y-2">
              <div className="truncate font-medium text-slate-200">{user.email}</div>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In with Google</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 bg-[#0F172A] text-slate-100 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="font-display font-bold text-base">VeritasLens</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.Icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb / Title + Primary Action */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-500 truncate">
              VeritasLens <span aria-hidden="true">/</span>{' '}
              <span className="text-slate-900 font-semibold">{pageLabels[activePage]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => navigate('upload')}
                className="px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Verify Claim
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Sign In with Google
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-6xl w-full mx-auto">
          {authError && (
            <div className="mb-6 bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
              {authError}
            </div>
          )}

          {needsSignInGate ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4 max-w-lg mx-auto mt-8">
              <Shield className="w-10 h-10 text-blue-800 mx-auto" />
              <h1 className="text-xl font-bold text-slate-900">Sign In Required</h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Sign in with your Google account to upload media, run multimodal verification, and
                store results securely in your PostgreSQL workspace.
              </p>
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
              >
                <LogIn className="w-4 h-4" />
                <span>Continue with Google</span>
              </button>
            </div>
          ) : (
            <>
              {activePage === 'home' && (
                <HomePage
                  onNavigate={navigate}
                  isSignedIn={Boolean(user)}
                  onSignIn={handleSignIn}
                />
              )}
              {activePage === 'dashboard' && <DashboardPage onNavigate={navigate} />}
              {activePage === 'upload' && <UploadVerifyPage onNavigate={navigate} />}
              {activePage === 'caption' && <CaptionAnalysisPage />}
              {activePage === 'results' && (
                <ResultsPage
                  verificationId={selectedVerificationId}
                  onNavigate={navigate}
                />
              )}
              {activePage === 'history' && <HistoryPage onNavigate={navigate} />}
              {activePage === 'about' && <AboutPage />}
              {activePage === 'help' && <HelpPage />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
