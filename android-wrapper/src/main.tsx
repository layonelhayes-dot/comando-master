import React from "react";
import { createRoot } from "react-dom/client";
import { KsiApp } from "../../src/routes/index";
import { KsiAuthGate } from "../../src/components/KsiAuthGate";
import "../../src/styles.css";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("KSI root element was not found.");

createRoot(rootElement).render(
  <React.StrictMode>
    <KsiAuthGate>
      <KsiApp />
    </KsiAuthGate>
  </React.StrictMode>,
);
