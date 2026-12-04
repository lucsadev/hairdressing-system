import { create } from 'zustand'

export interface TurnosSettings {
  dragEnabled: boolean
  resizeEnabled: boolean
  allowPast: boolean
}

const STORAGE_KEY = 'krear_settings'

// Defaults preserve current app behavior:
// - appointments/blocked slots are draggable and resizable
// - creating appointments in the past is blocked
const DEFAULT_TURNOS: TurnosSettings = {
  dragEnabled: true,
  resizeEnabled: true,
  allowPast: false,
}

function loadTurnos(): TurnosSettings {
  if (typeof window === 'undefined') return DEFAULT_TURNOS
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_TURNOS
    const parsed = JSON.parse(raw)
    return { ...DEFAULT_TURNOS, ...(parsed?.turnos ?? {}) }
  } catch {
    return DEFAULT_TURNOS
  }
}

function persistTurnos(turnos: TurnosSettings) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ turnos }))
  } catch {
    // localStorage unavailable (private mode, quota) — settings stay in-memory
  }
}

interface SettingsState {
  turnos: TurnosSettings
  // Loads persisted values after mount — localStorage is unavailable during SSR,
  // so the store starts with defaults to avoid hydration mismatches.
  hydrateTurnos: () => void
  setTurnosSetting: (key: keyof TurnosSettings, value: boolean) => void
}

export const useSettingsStore = create<SettingsState>((set) => ({
  turnos: DEFAULT_TURNOS,
  hydrateTurnos: () => set({ turnos: loadTurnos() }),
  setTurnosSetting: (key, value) => {
    set((state) => {
      const turnos = { ...state.turnos, [key]: value }
      persistTurnos(turnos)
      return { turnos }
    })
  },
}))
