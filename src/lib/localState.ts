import type { MasteryStatus } from "../types";

const KEY = "bagu-notes-ui-v1";
const MASTERY_KEY = "bagu-notes-mastery-v1";

export type MasteryFilter = "all" | "unmastered" | "fuzzy";

export type LocalUiState = {
  chapterId: string;
  questionId: string;
  answerOpen: boolean;
  favoriteOnly: boolean;
  masteryFilter: MasteryFilter;
  shuffle: boolean;
};

const defaultUiState: LocalUiState = {
  chapterId: "",
  questionId: "",
  answerOpen: false,
  favoriteOnly: false,
  masteryFilter: "all",
  shuffle: false,
};

export function loadLocalUiState(): LocalUiState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...defaultUiState };
    const parsed = JSON.parse(raw) as Partial<LocalUiState>;
    return {
      ...defaultUiState,
      ...parsed,
      masteryFilter:
        parsed.masteryFilter === "unmastered" || parsed.masteryFilter === "fuzzy"
          ? parsed.masteryFilter
          : "all",
      shuffle: Boolean(parsed.shuffle),
    };
  } catch {
    return { ...defaultUiState };
  }
}

export function saveLocalUiState(state: LocalUiState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

export function loadLocalMasteryMap(): Record<string, MasteryStatus> {
  try {
    const raw = localStorage.getItem(MASTERY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: Record<string, MasteryStatus> = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (value === "unseen" || value === "fuzzy" || value === "mastered") {
        result[id] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveLocalMasteryMap(map: Record<string, MasteryStatus>) {
  try {
    localStorage.setItem(MASTERY_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}
