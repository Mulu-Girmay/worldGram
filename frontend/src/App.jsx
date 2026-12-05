import React, { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import { selectIsAuthenticated } from "./Redux/userRedux/authSelector";
import LoadingStream from "./components/LoadingStream";
import PageLayout from "./components/PageLayout";

const Signup = lazy(() => import("./pages/Signup"));
const Login = lazy(() => import("./pages/Login"));
const HomePage = lazy(() => import("./pages/HomePage"));
const SideBar = lazy(() => import("./components/SideBar"));
const Channel = lazy(() => import("./components/Channel"));
const Chat = lazy(() => import("./components/Chat"));
const JoinChannel = lazy(() => import("./pages/JoinChannel"));
const JoinGroup = lazy(() => import("./pages/JoinGroup"));
const Contacts = lazy(() => import("./pages/Contacts"));

const ProtectedRoute = ({ children }) => {
  const isAuthenticated = useSelector(selectIsAuthenticated);
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return children;
};

const PublicOnlyRoute = ({ children }) => {
  const isAuthenticated = useSelector(selectIsAuthenticated);
  if (isAuthenticated) {
    return <Navigate to="/home" replace />;
  }
  return children;
};

const StoryRouteRedirect = () => {
  const location = useLocation();
  return (
    <Navigate
      to="/home"
      replace
      state={{ ...(location.state || {}), openStoryModal: true }}
    />
  );
};

const AppLoader = () => (
  <div className="min-h-screen grid place-items-center px-4">
    <LoadingStream
      label="Loading application"
      lines={4}
      className="w-full max-w-sm rounded-2xl border border-[var(--border-color)] bg-white/75 p-4 shadow-[0_10px_24px_rgba(74,127,74,0.12)]"
    />
  </div>
);

const page = (element, variant = "content", inputBorderless = true) => (
  <PageLayout variant={variant} inputBorderless={inputBorderless}>
    {element}
  </PageLayout>
);

const App = () => {
  return (
    <BrowserRouter>
      <a href="#app-content" className="skip-link">
        Skip to main content
      </a>
      <div id="app-content" tabIndex={-1} aria-label="Application content">
        <Suspense fallback={<AppLoader />}>
          <Routes>
          <Route
            index
            element={
              <PublicOnlyRoute>
                {page(<Login />, "centered", false)}
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/signup"
            element={
              <PublicOnlyRoute>
                {page(<Signup />, "centered", false)}
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                {page(<Login />, "centered", false)}
              </PublicOnlyRoute>
            }
          />
          <Route path="/join-channel" element={page(<JoinChannel />, "centered")} />
          <Route path="/join-group" element={page(<JoinGroup />, "centered")} />
          <Route
            path="/home"
            element={
              <ProtectedRoute>
                {page(<HomePage />, "workspace")}
              </ProtectedRoute>
            }
          />
          <Route
            path="/sidebar"
            element={
              <ProtectedRoute>
                {page(<SideBar />)}
              </ProtectedRoute>
            }
          />
          <Route
            path="/channel"
            element={
              <ProtectedRoute>
                {page(<Channel />, "workspace")}
              </ProtectedRoute>
            }
          />
          <Route
            path="/chat"
            element={
              <ProtectedRoute>
                {page(<Chat />, "workspace")}
              </ProtectedRoute>
            }
          />
          <Route
            path="/story"
            element={
              <ProtectedRoute>
                <StoryRouteRedirect />
              </ProtectedRoute>
            }
          />
          <Route
            path="/newchannel"
            element={
              <ProtectedRoute>
                <Navigate
                  to="/home"
                  replace
                  state={{ openCreationModal: "channel" }}
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/newgroup"
            element={
              <ProtectedRoute>
                <Navigate
                  to="/home"
                  replace
                  state={{ openCreationModal: "group" }}
                />
              </ProtectedRoute>
            }
          />
          <Route
            path="/myprofile"
            element={
              <ProtectedRoute>
                <Navigate to="/home" replace state={{ openAccountModal: "profile" }} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <Navigate to="/home" replace state={{ openAccountModal: "settings" }} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contacts"
            element={
              <ProtectedRoute>
                {page(<Contacts />)}
              </ProtectedRoute>
            }
          />
          </Routes>
        </Suspense>
      </div>
    </BrowserRouter>
  );
};

export default App;
