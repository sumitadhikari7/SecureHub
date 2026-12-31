import { Outlet } from "react-router-dom";
import "./AdminLayout.css";

// Wraps every admin page. This div stays mounted while you navigate
// between admin routes (only <Outlet /> content swaps), so the dark
// background never disappears between pages and there's no white flash.
function AdminLayout() {
  return (
    <div className="admin-layout">
      <Outlet />
    </div>
  );
}

export default AdminLayout;
