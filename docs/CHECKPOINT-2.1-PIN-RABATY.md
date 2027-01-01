# Checkpoint 2.1 — karta menedżera i PIN do wyjątkowych rabatów

**Stan: 2 stycznia 2027, 00:42 (Europe/Warsaw).** Etap 2.1 z `PLAN-KONTYNUACJI-CARDPAY-PODATKI.md` — mały, spójny krok na main.

## Zrobione
- Zachowano dotychczasowe karty menedżera, skanowanie i podnoszenie uprawnień na paragon.
- Rabat niestandardowy oraz wyłączenie promocji na paragon wymagają teraz zgody: karta menedżera/właściciela **tego sklepu** + prywatny czterocyfrowy PIN. Sam kod karty nie wystarcza.
- Serwer ustala kasjera i sklep z sesji PIN (`/api/kasa-discount-approval`), sprawdza rolę owner/manager osoby zatwierdzającej, sklep, ważność zmiany pracy i PIN (HMAC jak przy logowaniu). Limit prób PIN-u w `kasa_private.pin_attempts`. Odpowiedź nie zawiera PIN-u, skrótu ani kodu karty.
- Zgoda jest związana z konkretnym zakresem (rabat: typ i wartość; wyłączenie: konkretne identyfikatory promocji) i skrótem koszyka (produkty, ilości, klient, rabaty, wyłączone promocje). Wygasa po 2 minutach i jest jednorazowa (`kasa_private.discount_approvals`). Zmiana koszyka/rabatu daje `mismatch` (409), ponowne użycie `denied` (403).
- Zwykła sprzedaż bez rabatu niestandardowego i bez wyłączania promocji nie wymaga dodatkowego PIN-u ani zgody.
- Testy syntetyczne: `src/lib/__tests__/discount-approval.test.ts` i `src/app/api/kasa-discount-approval/route.test.ts` (poprawna karta+PIN, błędny PIN, inny sklep/rola, zmiana koszyka/rabatu, replay, standardowy koszyk).

## Wymaga wdrożenia / uwagi
- **Migracja SQL `supabase/kasa-pin-discount-approval.sql` nie została zastosowana na produkcji** — przed wdrożeniem kodu kasy na Vercel trzeba ją uruchomić w Supabase. Bez niej endpoint zwróci błąd i wyjątkowe rabaty nie będą działały.
- Nie wdrażano na Vercel w tym etapie (limit czasu). Produkcja pozostaje na `9c7bb7c` / `a6b7fe8`.
- Zapis paragonu w starym POS nadal idzie przez legacy backend; zgoda jest sprawdzana i zużywana przez `/api/kasa-discount-approval` przed zapisem, ale pełne egzekwowanie po stronie serwera przy finalizacji sprzedaży należy do etapu 2.2 (podłączenie aktywnego POS do `/api/kasa-sale`).
- Nie sprawdzono ręcznie UI ani logowania na produkcji (brak testów funkcjonalnych po stronie człowieka).

## Sprawdzenia
- `tsc --noEmit` OK.
- Testy: 11 nowych testów zdanych; pełny zestaw uruchomiony przy commicie.
- `next build` — wynik w commicie/wdrożeniu.
