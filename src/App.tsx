import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import Onboarding from "./pages/Onboarding";
import Profile from "./pages/Profile";
import Connections from "./pages/Connections";
import CalendarPage from "./pages/CalendarPage";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import Unsubscribe from "./pages/Unsubscribe";
import DeleteAccount from "./pages/DeleteAccount";
import Privacy from "./pages/Privacy";
import Signup from "./pages/Signup";
import CuratePage from "./pages/CuratePage";
import PartnerSubmit from "./pages/PartnerSubmit";
import CheckIn from "./pages/CheckIn";
import HostCheckIn from "./pages/HostCheckIn";
import ReturnToRedirect from "./components/ReturnToRedirect";
import CheckinOnboardingGate from "./components/CheckinOnboardingGate";
import OnboardingGate from "./components/OnboardingGate";
import WelcomeBack from "./pages/WelcomeBack";
import AuthProfileSync from "./components/AuthProfileSync";
import RequireProfile from "./components/RequireProfile";

import { SocialProvider } from "./context/SocialContext";
import { ActivityHistoryProvider } from "./context/ActivityHistoryContext";
import { WishlistProvider } from "./context/WishlistContext";
import { AttendingProvider } from "./context/AttendingContext";
import { InvitesProvider } from "./context/InvitesContext";
import { SearchProvider } from "./context/SearchContext";
import { EventMediaProvider } from "./context/EventMediaContext";
import { EventRatingProvider } from "./context/EventRatingContext";
import { EventsProvider } from "./context/EventsContext";
import ConnectionsDbSync from "./components/ConnectionsDbSync";
import InterestNudge from "./components/InterestNudge";
import { mockEvents } from "./data/mockData";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <ConnectionsDbSync />
      <EventsProvider>
      <SocialProvider>
        <ActivityHistoryProvider>
          <WishlistProvider allEvents={mockEvents}>
<AttendingProvider>
            <InvitesProvider>
              <SearchProvider>
                <EventRatingProvider>
                <EventMediaProvider>
                <Toaster />
                <Sonner />
                <AuthProfileSync />
                <InterestNudge />
              <BrowserRouter>
                <ReturnToRedirect />
                <OnboardingGate />
                <CheckinOnboardingGate />
                <Routes>
                  <Route path="/" element={<Index />} />
                  <Route path="/onboarding" element={<Onboarding />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/reset-password" element={<ResetPassword />} />
                  <Route path="/unsubscribe" element={<Unsubscribe />} />
                  <Route path="/delete-account" element={<DeleteAccount />} />
                  <Route path="/privacy" element={<Privacy />} />
                  <Route path="/signup" element={<Signup />} />
                  <Route path="/profile" element={<RequireProfile><Profile /></RequireProfile>} />
                  <Route path="/profile/connections" element={<RequireProfile><Connections /></RequireProfile>} />
                  <Route path="/calendar" element={<CalendarPage />} />
                  <Route path="/curate" element={<CuratePage />} />
                  <Route path="/submit/:token" element={<PartnerSubmit />} />
                  <Route path="/checkin/:code" element={<CheckIn />} />
                  <Route path="/welcome" element={<RequireProfile><WelcomeBack /></RequireProfile>} />
                  <Route path="/host/checkin/:eventId" element={<HostCheckIn />} />

                  {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                  <Route path="*" element={<NotFound />} />
                </Routes>
</BrowserRouter>
                <Analytics />
                </EventMediaProvider>
                </EventRatingProvider>
              </SearchProvider>
            </InvitesProvider>
            </AttendingProvider>
          </WishlistProvider>
        </ActivityHistoryProvider>
      </SocialProvider>
      </EventsProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
