import { useEffect, useState } from "react";
import type { NavRoute } from "../types/domain";

const VALID_ROUTES = new Set<NavRoute>([
  "overview",
  "customers",
  "customer-new",
  "loans",
  "collections",
  "monitoring",
  "reports",
  "settings",
]);

function readHashRoute(): NavRoute {
  const raw = window.location.hash.replace(/^#\/?/, "").toLowerCase();
  if (raw === "customers/new") return "customer-new";
  return VALID_ROUTES.has(raw as NavRoute) ? (raw as NavRoute) : "overview";
}

export function useNavRoute(): [NavRoute, (route: NavRoute) => void] {
  const [route, setRoute] = useState<NavRoute>(readHashRoute);

  useEffect(() => {
    const onHashChange = () => setRoute(readHashRoute());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = (next: NavRoute) => {
    window.location.hash = next === "customer-new" ? "#/customers/new" : `#/${next}`;
    setRoute(next);
  };

  return [route, navigate];
}
