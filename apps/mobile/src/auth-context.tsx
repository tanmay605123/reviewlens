import type { AuthUserProfile, Project } from "@reviewlens/shared";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { mobileApi, setMobileToken } from "./api";

interface MobileAuthContextValue {
  user: AuthUserProfile | null;
  projects: Project[];
  activeProjectId: string;
  setActiveProjectId: (id: string) => void;
  setAuthenticatedUser: (user: AuthUserProfile, token: string) => void;
  signOut: () => void;
  refreshProjects: () => Promise<Project[]>;
  loadDemoProject: () => Promise<Project>;
}

const MobileAuthContext = createContext<MobileAuthContextValue | null>(null);

export function MobileAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUserProfile | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("");

  const refreshProjects = useCallback(async () => {
    const list = await mobileApi.listProjects();
    setProjects(list);
    if (list.length > 0) {
      setActiveProjectId((prev) => prev || list[0]!.id);
    }
    return list;
  }, []);

  const setAuthenticatedUser = useCallback(
    (nextUser: AuthUserProfile, token: string) => {
      setMobileToken(token);
      setUser(nextUser);
      void refreshProjects();
    },
    [refreshProjects]
  );

  const loadDemoProject = useCallback(async () => {
    const demo = await mobileApi.createDemoProject();
    await refreshProjects();
    setActiveProjectId(demo.id);
    return demo;
  }, [refreshProjects]);

  const signOut = useCallback(() => {
    setMobileToken(null);
    setUser(null);
    setProjects([]);
    setActiveProjectId("");
  }, []);

  const value = useMemo<MobileAuthContextValue>(
    () => ({
      user,
      projects,
      activeProjectId,
      setActiveProjectId,
      setAuthenticatedUser,
      signOut,
      refreshProjects,
      loadDemoProject,
    }),
    [
      user,
      projects,
      activeProjectId,
      setAuthenticatedUser,
      signOut,
      refreshProjects,
      loadDemoProject,
    ]
  );

  return <MobileAuthContext.Provider value={value}>{children}</MobileAuthContext.Provider>;
}

export function useMobileAuth(): MobileAuthContextValue {
  const ctx = useContext(MobileAuthContext);
  if (!ctx) throw new Error("useMobileAuth must be used inside MobileAuthProvider");
  return ctx;
}
