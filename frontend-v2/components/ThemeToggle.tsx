"use client";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

const KEY = "degreebuddy.theme";
const apply = (t: "light" | "dark") => { document.documentElement.dataset.theme = t; };

/** Light / dark switch. First visit follows the system setting; once the student picks, that choice is remembered. */
export default function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => { try { if (localStorage.getItem(KEY)) return; } catch { /* follow system */ } const t = mq.matches ? "dark" : "light"; apply(t); setTheme(t); };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const flip = () => { const t = theme === "dark" ? "light" : "dark"; apply(t); setTheme(t); try { localStorage.setItem(KEY, t); } catch { /* not saved */ } };
  return (
    <button onClick={flip} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title={theme === "dark" ? "Light mode" : "Dark mode"}
      className={`grid size-9 shrink-0 place-items-center rounded-md border-2 border-current/40 hover:bg-white/15 ${className}`}>
      {theme === "dark" ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
    </button>
  );
}
