"use client";

// Skanowanie kodów kreskowych kamerą (ZXing). Używane w skanerze na telefonie i przy wpisywaniu kodu produktu.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

interface Controls {
  stop: () => void;
}

export function useZxingScanner(
  videoRef: RefObject<HTMLVideoElement | null>,
  onCode: (code: string) => void,
): { running: boolean; error: string; start: () => Promise<void>; stop: () => void } {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const controlsRef = useRef<Controls | null>(null);
  const lastRef = useRef<{ code: string; at: number } | null>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;

  const stop = useCallback(() => {
    try {
      controlsRef.current?.stop();
    } catch {
      // ignorujemy
    }
    controlsRef.current = null;
    setRunning(false);
  }, []);

  const start = useCallback(async () => {
    if (controlsRef.current) return;
    setError("");
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Kamera nie jest dostępna w tej przeglądarce. Wpisz kod ręcznie.");
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
        video,
        (result) => {
          if (!result) return;
          const text = result.getText().trim();
          if (!text) return;
          const now = Date.now();
          if (lastRef.current && lastRef.current.code === text && now - lastRef.current.at < 1600) return;
          lastRef.current = { code: text, at: now };
          if (typeof navigator !== "undefined" && "vibrate" in navigator) {
            try {
              navigator.vibrate?.(40);
            } catch {
              // ignorujemy
            }
          }
          onCodeRef.current(text);
        },
      );
      controlsRef.current = controls;
      setRunning(true);
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        setError("Brak zgody na kamerę. Zezwól na kamerę w przeglądarce albo wpisz kod ręcznie.");
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setError("Nie znaleziono kamery. Wpisz kod ręcznie.");
      } else {
        setError("Nie udało się uruchomić kamery. Wpisz kod ręcznie.");
      }
      setRunning(false);
    }
  }, [videoRef]);

  useEffect(() => stop, [stop]);

  return { running, error, start, stop };
}
