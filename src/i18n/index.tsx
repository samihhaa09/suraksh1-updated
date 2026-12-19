import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import { en } from "./locales/en";
import { hi } from "./locales/hi";
import { kn } from "./locales/kn";
import { mr } from "./locales/mr";
import { ta } from "./locales/ta";
import { te } from "./locales/te";
import {
  LANGUAGES,
  type LanguageCode,
  type LanguageMeta,
  type Translations,
} from "./types";

const STORAGE_KEY = "suraksh_language";

const TRANSLATIONS: Record<LanguageCode, Translations> = {
  en,
  hi,
  kn,
  ta,
  te,
  mr,
};

function isLanguageCode(value: unknown): value is LanguageCode {
  return (
    value === "en" ||
    value === "hi" ||
    value === "kn" ||
    value === "ta" ||
    value === "te" ||
    value === "mr"
  );
}

function getInitialLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLanguageCode(saved)) return saved;
  } catch {
    // Ignore storage read errors
  }
  return "en";
}

interface LanguageContextValue {
  language: LanguageCode;
  meta: LanguageMeta;
  t: Translations;
  setLanguage: (code: LanguageCode) => void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(getInitialLanguage);

  const setLanguage = useCallback((code: LanguageCode) => {
    setLanguageState(code);
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const meta = useMemo(
    () => LANGUAGES.find((l) => l.code === language) ?? LANGUAGES[0],
    [language]
  );

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = meta.locale;
    }
  }, [meta.locale]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      meta,
      t: TRANSLATIONS[language],
      setLanguage,
    }),
    [language, meta, setLanguage]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      language: "en",
      meta: LANGUAGES[0],
      t: en,
      setLanguage: () => {},
    };
  }
  return ctx;
}

export { LANGUAGES };
export type { LanguageCode, LanguageMeta, Translations };

interface LanguageSwitcherProps {
  variant?: "header" | "card";
}

export function LanguageSwitcher({ variant = "header" }: LanguageSwitcherProps) {
  const { language, meta, setLanguage, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (variant === "card") {
    return (
      <section className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F4EDE2] dark:bg-[#2E1426] text-[#3A112F] dark:text-[#E8C68E]">
            <Globe className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]">
              {t.common.selectLanguage}
            </h2>
            <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
              {t.common.chooseLanguageHint}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {LANGUAGES.map((item) => {
            const active = item.code === language;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => setLanguage(item.code)}
                aria-pressed={active}
                className={`flex min-h-[52px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                  active
                    ? "border-[#3A112F] dark:border-[#E8C68E] bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20]"
                    : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB] hover:border-[#3A112F] dark:hover:border-[#E8C68E]"
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold leading-tight">
                    {item.nativeName}
                  </p>
                  <p
                    className={`truncate text-[11px] leading-tight mt-0.5 ${
                      active
                        ? "text-white/80 dark:text-[#280A20]/75"
                        : "text-[#6B5663] dark:text-[#CDB9C4]"
                    }`}
                  >
                    {item.englishName}
                  </p>
                </div>
                {active && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t.common.selectLanguage}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#21121B] dark:text-[#FAF3EB] hover:border-[#3A112F] dark:hover:border-[#E8C68E] transition-colors whitespace-nowrap shrink-0"
      >
        <Globe className="h-3.5 w-3.5 text-[#3A112F] dark:text-[#E8C68E]" aria-hidden="true" />
        <span className="sm:hidden">{meta.shortCode}</span>
        <span className="hidden sm:inline">{meta.nativeName}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#6B5663] dark:text-[#CDB9C4] transition-transform ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={t.common.selectLanguage}
          className="absolute right-0 mt-2 w-44 rounded-2xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-1.5 shadow-xl z-50"
        >
          {LANGUAGES.map((item) => {
            const active = item.code === language;
            return (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  setLanguage(item.code);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                  active
                    ? "bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20] font-semibold"
                    : "text-[#21121B] dark:text-[#FAF3EB] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426]"
                }`}
              >
                <span className="flex flex-col leading-tight">
                  <span className="text-sm font-semibold">{item.nativeName}</span>
                  <span
                    className={`text-[10px] ${
                      active
                        ? "text-white/80 dark:text-[#280A20]/75"
                        : "text-[#6B5663] dark:text-[#CDB9C4]"
                    }`}
                  >
                    {item.englishName}
                  </span>
                </span>
                {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
