import { useRouterState, useParams, useSearch, useNavigate } from "@tanstack/react-router";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import type { RouteContext, ExecuteContext, ModalName } from "./types";

interface CommandContextValue {
  /** Active route contexts */
  contexts: RouteContext[];

  /** Current route params */
  params: Record<string, string>;

  /** Current search params */
  search: Record<string, unknown>;

  /** Selected item IDs */
  selectedIds: string[];

  /** Type of selected items */
  selectionType?: "task" | "thread" | "habit" | "schedule";

  /** Set selection */
  setSelection: (
    ids: string[],
    type?: "task" | "thread" | "habit" | "schedule"
  ) => void;

  /** Clear selection */
  clearSelection: () => void;

  /** Currently open modal */
  activeModal: ModalName | null;

  /** Open a modal */
  openModal: (name: ModalName) => void;

  /** Close current modal */
  closeModal: () => void;

  /** Toggle sidebar */
  toggleSidebar: () => void;

  /** Get execute context for commands */
  getExecuteContext: () => ExecuteContext;
}

const CommandContext = createContext<CommandContextValue | null>(null);

interface CommandContextProviderProps {
  children: ReactNode;
  onToggleSidebar?: () => void;
}

export function CommandContextProvider({
  children,
  onToggleSidebar,
}: CommandContextProviderProps) {
  const routerState = useRouterState();
  const params = useParams({ strict: false }) as Record<string, string>;
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const navigate = useNavigate();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectionType, setSelectionType] =
    useState<CommandContextValue["selectionType"]>();
  const [activeModal, setActiveModal] = useState<ModalName | null>(null);

  // Derive contexts from current route
  const contexts = useMemo(() => {
    const pathname = routerState.location.pathname;
    const result: RouteContext[] = ["global"];

    // Chat contexts
    if (pathname.startsWith("/chat")) {
      result.push("chat");
      if (pathname.match(/^\/chat\/[^/]+$/)) {
        result.push("chat:thread");
      }
    }

    // Tasks contexts
    if (pathname.startsWith("/tasks")) {
      result.push("tasks");
      const view = search?.view as string;
      if (view === "today") result.push("tasks:today");
      if (view === "inbox") result.push("tasks:inbox");
      if (selectedIds.length > 0 && selectionType === "task") {
        result.push("tasks:selected");
      }
    }

    // Habits contexts
    if (pathname.startsWith("/habits")) {
      result.push("habits");
      if (selectedIds.length > 0 && selectionType === "habit") {
        result.push("habits:selected");
      }
    }

    // Schedules contexts
    if (pathname.startsWith("/schedules")) {
      result.push("schedules");
      if (pathname.match(/^\/schedules\/[^/]+$/)) {
        result.push("schedules:detail");
      }
    }

    // Files context
    if (pathname.startsWith("/files")) {
      result.push("files");
    }

    // Settings context
    if (pathname.startsWith("/settings")) {
      result.push("settings");
    }

    return result;
  }, [routerState.location.pathname, search, selectedIds, selectionType]);

  const setSelection = useCallback(
    (ids: string[], type?: typeof selectionType) => {
      setSelectedIds(ids);
      setSelectionType(type);
    },
    []
  );

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
    setSelectionType(undefined);
  }, []);

  const openModal = useCallback((name: ModalName) => {
    setActiveModal(name);
  }, []);

  const closeModal = useCallback(() => {
    setActiveModal(null);
  }, []);

  const toggleSidebar = useCallback(() => {
    onToggleSidebar?.();
  }, [onToggleSidebar]);

  const getExecuteContext = useCallback((): ExecuteContext => {
    return {
      route: contexts,
      params,
      search,
      selectedIds,
      selectionType,
      navigate: (opts) => {
        navigate({ to: opts.to, search: opts.search as never });
      },
      openModal,
      closeModal,
      toggleSidebar,
    };
  }, [
    contexts,
    params,
    search,
    selectedIds,
    selectionType,
    navigate,
    openModal,
    closeModal,
    toggleSidebar,
  ]);

  const value: CommandContextValue = useMemo(
    () => ({
      contexts,
      params,
      search,
      selectedIds,
      selectionType,
      setSelection,
      clearSelection,
      activeModal,
      openModal,
      closeModal,
      toggleSidebar,
      getExecuteContext,
    }),
    [
      contexts,
      params,
      search,
      selectedIds,
      selectionType,
      setSelection,
      clearSelection,
      activeModal,
      openModal,
      closeModal,
      toggleSidebar,
      getExecuteContext,
    ]
  );

  return (
    <CommandContext.Provider value={value}>{children}</CommandContext.Provider>
  );
}

export function useCommandContext() {
  const context = useContext(CommandContext);
  if (!context) {
    throw new Error(
      "useCommandContext must be used within CommandContextProvider"
    );
  }
  return context;
}
