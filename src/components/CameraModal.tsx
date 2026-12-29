"use client";

// Okno skanowania kodu kreskowego kamerą (do pól formularzy: kod produktu, karta klienta).
import { Camera } from "lucide-react";
import { useEffect, useRef } from "react";
import { Alert, Btn, Modal } from "@/components/ui";
import { useZxingScanner } from "@/lib/use-zxing";

export function CameraModal({
  open,
  onClose,
  onDetected,
  title = "Zeskanuj kod kreskowy",
  subtitle = "Skieruj kamerę na kod kreskowy.",
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
  subtitle?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { running, error, start, stop } = useZxingScanner(videoRef, onDetected);

  useEffect(() => {
    if (!open) stop();
  }, [open, stop]);

  if (!open) return null;
  return (
    <Modal open onClose={onClose} title={title} subtitle={subtitle} size="md">
      <div className="flex flex-col items-center gap-4">
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-slate-900">
          <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
          {!running ? (
            <div className="absolute inset-0 grid place-items-center">
              <Btn onClick={start}>
                <Camera className="h-5 w-5" /> Włącz kamerę
              </Btn>
            </div>
          ) : (
            <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.25)]" />
          )}
        </div>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Btn variant="secondary" onClick={onClose}>
          Zamknij
        </Btn>
      </div>
    </Modal>
  );
}
