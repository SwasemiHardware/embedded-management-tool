import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useUser } from '../../hooks/auth/useUser';
import { useRecoilValue } from 'recoil';
import { isAuthLoadingAtom } from '../../state/atoms';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const ProtectedRoute = ({ children, allowedRoles }) => {
  const isAuthLoading = useRecoilValue(isAuthLoadingAtom);
  const { data: user } = useUser();
  const location = useLocation();

  if (isAuthLoading) {
    return <div>Loading</div>;
  }

  if (!user) {
    return <Navigate to="/" replace state={{ from: location.pathname }} />;
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const userRole = user.role?.toUpperCase();
    if (userRole === 'SUPER_ADMIN') {
      return children ? children : <Outlet />;
    }
    const hasAccess = allowedRoles.map((r) => r.toUpperCase()).includes(userRole);
    if (!hasAccess) {
      return <Navigate to="/" replace />;
    }
  }

  return children ? children : <Outlet />;
};

export default ProtectedRoute;