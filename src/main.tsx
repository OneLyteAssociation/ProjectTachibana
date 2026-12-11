import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { IdeProvider } from "./lib/store";
import "./styles/globals.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <IdeProvider>
      <App />
    </IdeProvider>
  </React.StrictMode>
);
