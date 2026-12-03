import React from "react";
import { createRoot } from "react-dom/client";
import { Index } from "../../src/routes/index";
import "../../src/styles.css";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Command Center root element was not found.");

createRoot(rootElement).render(
  <React.StrictMode>
    <Index />
  </React.StrictMode>,
);
