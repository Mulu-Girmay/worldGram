import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import "./index.css";
import AppBootstrap from "./AppBootstrap.jsx";
import { store } from "./Redux/userRedux/store";
import { InstallExperience, NetworkStatus } from "./components/PwaExperience";
import { registerServiceWorker } from "./registerServiceWorker";

registerServiceWorker();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Provider store={store}>
      <>
        <NetworkStatus />
        <InstallExperience />
        <AppBootstrap />
      </>
    </Provider>
  </StrictMode>,
);
