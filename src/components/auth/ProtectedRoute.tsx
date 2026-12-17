import React from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isValidJwtToken } from '../../utils/authValidation';
import { AuthPage } from './AuthPage';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

/**
 * Protège l'accès au tableau de bord et aux modules métier :
 * - Si aucun jeton JWT valide n'est présent, affiche la page d'authentification.
 * - Si l'utilisateur est connecté avec un jeton valide, affiche l'application.
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated, token, isRestoringSession } = useAuth();

  if (isRestoringSession && !isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center p-4">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
          <span>Vérification de la session...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !isValidJwtToken(token)) {
    return <AuthPage />;
  }

  return <>{children}</>;
};
