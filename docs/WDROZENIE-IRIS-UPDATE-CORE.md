# Wdrożenie gałęzi iris/update-core (bez wdrożenia)

## Sekrety i zmienne (bank)
- BANK_SESSION_SECRET (min. 32 znaki) — sesje.
- BANK_ADMIN_PASSWORD — hasło administratora banku.
- BANK_STORE_ID — musi odpowiadać KASA_BANK_STORE_ID w kasie.
- BANK_API_KEY — wspólny z kasą.
- BANK_APP_URL — adres banku (staging/produkcja).
- Konfiguracja Supabase kasy (KASA_SUPABASE_URL, KASA_SUPABASE_SERVICE_KEY) — bez zmian.

## Migracje / dane
- Bank: `ensureBankExtras` tworzy nowe kolekcje przy pierwszym odczycie (powiadomienia, odbiorcy, budżety, reklamacje, bilety, audyt, zmiany, punkty gotówki). Brak ręcznych migracji SQL w banku.
- Kasa: bez nowych migracji dla tej gałęzi (UI + testy). Istniejące migracje PIN pozostają bez zmian.
- Gotówka początkowa punktów (sejf/oddział/bankomat) to symulacja — sprawdzić po wdrożeniu.

## Cron / automatyzacja
- `runAutomation` wywoływany przy przesunięciu zegara / ręcznie; opłaty miesięczne idempotentne po miesiącu (klucz fee_<konto>_<miesiąc>).
- Sprawdzić, czy cron kasy wywołuje bankowe endpointy zgodnie z istniejącą konfiguracją.

## Sprawdzenia po wdrożeniu
- Typecheck i build banku oraz kasy: PASS (lokalnie).
- Testy rdzenia: 9/9.
- Smoke: logowanie klienta/menedżera/pracownika, wyciąg, analiza, powiadomienia, reklamacja, bankomat, dashboard, audyt.
- Nie wdrażać bez zgody Sawrka.
"