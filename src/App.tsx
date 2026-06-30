import { type ReactElement } from "react";
import { Navigate, Route, Routes } from "react-router-dom";

import { BuilderPage } from "@/pages/Builder";
import { NotFoundPage } from "@/pages/NotFound";

export function App(): ReactElement {
  return (
    <Routes>
      <Route path="/" element={<BuilderPage />} />
      <Route path="/v/:version" element={<BuilderPage />} />
      <Route path="/404" element={<NotFoundPage />} />
      <Route path="*" element={<Navigate to="/404" replace />} />
    </Routes>
  );
}
