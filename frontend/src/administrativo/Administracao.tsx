import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { Cog, LayoutDashboard, Users } from "lucide-react";
import Dashboard from "./Dashboard";
import Equipes from "./Equipes";
import Organizacao from "./Cursos";
import { ProvedorResultados } from "./Resultados";
export default function Administracao() {
  return (
    <ProvedorResultados>
      <nav className="navegacao-admin" aria-label="Administração">
        <NavLink to="/admin" end>
          <LayoutDashboard size={20} />
          Dashboard
        </NavLink>
        <NavLink to="/admin/equipes">
          <Users size={20} />
          Equipes
        </NavLink>
        <NavLink to="/admin/organizacao">
          <Cog size={20} />
          Organização
        </NavLink>
      </nav>
      <main className="pagina-admin">
        <Routes>
          <Route path="/admin" element={<Dashboard />} />
          <Route path="/admin/equipes" element={<Equipes />} />
          <Route path="/admin/organizacao" element={<Organizacao />} />
          <Route
            path="/admin/cursos"
            element={<Navigate to="/admin/organizacao" replace />}
          />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </main>
    </ProvedorResultados>
  );
}
