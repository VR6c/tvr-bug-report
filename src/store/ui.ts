"use client";

/**
 * BITS — global UI state (active view, selected ticket, grid filters, paging).
 */
import { create } from "zustand";
import type { TriageClassification, WorkflowStatus } from "@/lib/types";

export type ViewKey = "grid" | "by-feature" | "new" | "queue" | "admin";

export interface UiFilters {
  search: string;
  featureId?: number;
  classification?: TriageClassification;
  status?: WorkflowStatus;
  clientName: string;
  dateFrom: string; // raw 'YYYY-MM-DD' (ICT day) — sent as-is to the API
  dateTo: string; // raw 'YYYY-MM-DD' (ICT day) — sent as-is to the API
}

const DEFAULT_FILTERS: UiFilters = {
  search: "",
  featureId: undefined,
  classification: undefined,
  status: undefined,
  clientName: "",
  dateFrom: "",
  dateTo: "",
};

interface UiState {
  view: ViewKey;
  selectedBugId: number | null;
  filters: UiFilters;
  page: number;
  pageSize: number;
  setView: (view: ViewKey) => void;
  setSelectedBugId: (id: number | null) => void;
  patchFilters: (partial: Partial<UiFilters>) => void;
  resetFilters: () => void;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
  /** Used on logout: return the store to its pristine state. */
  resetUi: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  view: "grid",
  selectedBugId: null,
  filters: { ...DEFAULT_FILTERS },
  page: 1,
  pageSize: 20,
  setView: (view) => set({ view }),
  setSelectedBugId: (selectedBugId) => set({ selectedBugId }),
  patchFilters: (partial) =>
    set((state) => ({ filters: { ...state.filters, ...partial }, page: 1 })),
  resetFilters: () => set({ filters: { ...DEFAULT_FILTERS }, page: 1 }),
  setPage: (page) => set({ page }),
  setPageSize: (pageSize) => set({ pageSize, page: 1 }),
  resetUi: () =>
    set({ view: "grid", selectedBugId: null, filters: { ...DEFAULT_FILTERS }, page: 1, pageSize: 20 }),
}));
