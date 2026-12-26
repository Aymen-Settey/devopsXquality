import React, { lazy, Suspense, useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { Toaster } from 'sonner';
import { Sidebar } from './components/Sidebar';
import { Login } from './pages/Login';
import { Signup } from './pages/Signup';
import { Menu, Sprout, Loader2 } from 'lucide-react';
import { AlertBell } from './components/AlertBell';
import { auth } from './firebaseConfig';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';

// Pages connectées chargées à la demande (PA-08) : la connexion ne télécharge ni la carte ni les graphiques.
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Analysis = lazy(() => import('./pages/Analysis').then((m) => ({ default: m.Analysis })));
const History = lazy(() => import('./pages/History').then((m) => ({ default: m.History })));
const SatelliteMap = lazy(() => import('./pages/SatelliteMap').then((m) => ({ default: m.SatelliteMap })));
const UAVInspections = lazy(() => import('./pages/UAVInspections').then((m) => ({ default: m.UAVInspections })));
const ScanDetail = lazy(() => import('./pages/ScanDetail').then((m) => ({ default: m.ScanDetail })));
const Treatments = lazy(() => import('./pages/Treatments').then((m) => ({ default: m.Treatments })));
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));

// --- Protected Layout Component ---
interface ProtectedLayoutProps {
  user: User | null;
  authLoading: boolean;
  isDarkMode: boolean;
  toggleTheme: () => void;
  onLogout: () => void;
}

const ProtectedLayout: React.FC<ProtectedLayoutProps> = ({
  user,
  authLoading,
  isDarkMode,
  toggleTheme,
  onLogout
}) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-olive-50 dark:bg-slate-950">
        <div className="text-center">
          <Sprout className="w-12 h-12 text-olive-600 dark:text-olive-400 mx-auto animate-bounce mb-4" />
          <Loader2 className="w-6 h-6 text-slate-400 animate-spin mx-auto" />
          <p className="text-slate-500 dark:text-slate-400 mt-2 font-medium">Initializing OliveGuard...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-white transition-colors duration-300">
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onLogout={onLogout}
        isDarkMode={isDarkMode}
        toggleTheme={toggleTheme}
      />

      <main className="flex-1 transition-all duration-300 lg:ml-64 flex flex-col min-h-screen">
        {/* Desktop Alert Bell */}
        <div className="hidden lg:flex justify-end p-3 pb-0">
          <AlertBell />
        </div>

        {/* Mobile Header */}
        <header className="lg:hidden bg-slate-900 text-white p-4 flex items-center justify-between sticky top-0 z-30 shadow-md">
          <div className="flex items-center gap-3">
            <div className="bg-olive-500 p-1.5 rounded-lg">
              <Sprout className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-lg tracking-tight">OliveGuard</span>
          </div>
          <div className="flex items-center gap-1">
            <AlertBell />
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="p-2 hover:bg-slate-800 rounded-lg transition-colors"
            >
              <Menu className="w-6 h-6" />
            </button>
          </div>
        </header>

        {/* Content Area */}
        <div className="flex-1">
          <Suspense
            fallback={
              <output className="flex justify-center p-12">
                <Loader2 className="w-6 h-6 text-olive-600 animate-spin" />
                <span className="sr-only">Loading page...</span>
              </output>
            }
          >
            <Outlet />
          </Suspense>
        </div>
      </main>

    </div>
  );
};

// --- Main App Component ---
const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Theme State
  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('theme');
      if (saved) return saved === 'dark';
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  // Apply theme class and save preference
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  const toggleTheme = () => setIsDarkMode(!isDarkMode);

  // Monitor Auth State
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  return (
    <BrowserRouter>
      <Toaster position="bottom-right" richColors closeButton />
      <Routes>
        {/* Public Routes */}
        <Route path="/login" element={user ? <Navigate to="/" /> : <Login />} />
        <Route path="/signup" element={user ? <Navigate to="/" /> : <Signup />} />

        {/* Protected Routes */}
        <Route element={
          <ProtectedLayout
            user={user}
            authLoading={authLoading}
            isDarkMode={isDarkMode}
            toggleTheme={toggleTheme}
            onLogout={handleLogout}
          />
        }>
          <Route path="/" element={<Dashboard isDarkMode={isDarkMode} />} />
          <Route path="/analysis" element={<Analysis />} />
          <Route path="/satellite" element={<SatelliteMap />} />
          <Route path="/uav" element={<UAVInspections />} />
          <Route path="/history/:scanId" element={<ScanDetail />} />
          <Route path="/history" element={<History />} />
          <Route path="/treatments" element={<Treatments />} />
          <Route
            path="/settings"
            element={
              <Settings
                user={user}
                isDarkMode={isDarkMode}
                toggleTheme={toggleTheme}
                onLogout={handleLogout}
              />
            }
          />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;