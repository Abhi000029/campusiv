import { useCallback, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AnimatePresence, MotionConfig } from "framer-motion";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { SplashScreen } from "./components/SplashScreen";
import { ToastContainer } from "./components/ToastContainer";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { ToastProvider } from "./hooks/useToast";
import { AdminLoginPage } from "./pages/AdminLoginPage";
import { AdminPage } from "./pages/AdminPage";
import { AutoPlanPage } from "./pages/AutoPlanPage";
import { CompaniesPage } from "./pages/CompaniesPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DecisionsPage } from "./pages/DecisionsPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { GeminiStudioPage } from "./pages/GeminiStudioPage";
import { HotelsPage } from "./pages/HotelsPage";
import { HRPortalPage } from "./pages/HRPortalPage";
import { ItinerariesPage } from "./pages/ItinerariesPage";
import { LoginPage } from "./pages/LoginPage";
import { MapPage } from "./pages/MapPage";
import { PlannerPage } from "./pages/PlannerPage";
import { RegisterCompanyPage } from "./pages/RegisterCompanyPage";
import { RegisterPage } from "./pages/RegisterPage";
import { SetupPasswordPage } from "./pages/SetupPasswordPage";
import { StudentDetailsPage } from "./pages/StudentDetailsPage";
import { TripDetailPage } from "./pages/TripDetailPage";
import { TripDocumentsPage } from "./pages/TripDocumentsPage";
import { TripsPage } from "./pages/TripsPage";
import { VerifyOtpPage } from "./pages/VerifyOtpPage";

function AppRoutes() {
  const { user, isLoading } = useAuth();

  return (
    <Routes>
      <Route
        path="/"
        element={
          isLoading ? null : (
            <Navigate to={user ? "/dashboard" : "/login"} replace />
          )
        }
      />
      <Route
        path="/login"
        element={user && !isLoading ? <Navigate to="/dashboard" replace /> : <LoginPage />}
      />
      <Route
        path="/register"
        element={user && !isLoading ? <Navigate to="/dashboard" replace /> : <RegisterPage />}
      />
      <Route path="/verify-otp" element={<VerifyOtpPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/hr/respond/:token" element={<HRPortalPage />} />
      <Route path="/admin/login" element={<AdminLoginPage />} />
      <Route
        path="/setup-password"
        element={
          <ProtectedRoute>
            <SetupPasswordPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/companies"
        element={
          <ProtectedRoute>
            <CompaniesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/companies/register"
        element={
          <ProtectedRoute>
            <RegisterCompanyPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/hotels"
        element={
          <ProtectedRoute>
            <HotelsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/decisions"
        element={
          <ProtectedRoute>
            <DecisionsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <StudentDetailsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/planner"
        element={
          <ProtectedRoute>
            <PlannerPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/gemini"
        element={
          <ProtectedRoute>
            <GeminiStudioPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/itineraries"
        element={
          <ProtectedRoute>
            <ItinerariesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/trips"
        element={
          <ProtectedRoute>
            <TripsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/auto-plan"
        element={
          <ProtectedRoute>
            <AutoPlanPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/map"
        element={
          <ProtectedRoute>
            <MapPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute redirectTo="/admin/login">
            <AdminPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/trips/:tripId"
        element={
          <ProtectedRoute>
            <TripDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/trips/:tripId/documents"
        element={
          <ProtectedRoute>
            <TripDocumentsPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  const skipSplash =
    typeof window !== "undefined" &&
    (window.location.pathname.startsWith("/hr/respond/") ||
      window.location.pathname.startsWith("/admin"));
  const [showSplash, setShowSplash] = useState(!skipSplash);

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <ToastContainer />
            <AnimatePresence mode="wait">
              {showSplash && <SplashScreen onComplete={handleSplashComplete} />}
            </AnimatePresence>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
