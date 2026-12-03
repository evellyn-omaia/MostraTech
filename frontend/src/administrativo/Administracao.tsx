import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { Cog, LayoutDashboard, Users } from "lucide-react";
import Dashboard from "./Dashboard";
import Equipes from "./Equipes";
import Cursos from "./Cursos";
export default function Administracao() {
  return (
    <>
      <main className="pagina-admin">
        <Routes>
          <Route path="/admin" element={<Dashboard />} />
          <Route path="/admin/equipes" element={<Equipes />} />
          <Route path="/admin/cursos" element={<Cursos />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </main>
      <nav className="navegacao-admin" aria-label="Administração">
        <NavLink to="/admin" end>
          <LayoutDashboard size={20} />
          Dashboard
        </NavLink>
        <NavLink to="/admin/equipes">
          <Users size={20} />
          Equipes
        </NavLink>
        <NavLink to="/admin/cursos">
          <Cog size={20} />
          Cursos
        </NavLink>
      </nav>
    </>
  );
}
