# PLAN.md – plan i stan pracy

> **Aktualizacja bezpieczeństwa na gałęzi** — właściciel wybrał zachowanie i migrację wszystkich danych, również dawnych wpisów demo. Bieżący kod banku korzysta z sesji serwerowej i prywatnej konfiguracji. Wcześniejsze opisy dostępu anon, logowania administratora, kluczy publicznych banku i resetu dotyczą starszego kodu. Obowiązuje [procedura przełączenia](docs/BANK-CUTOVER.md). Zmiany wymagają weryfikacji na stagingu i zgody przed produkcją.


Ostatnia aktualizacja: **2026-12-31** (dopisek 2027-01-01: administracja promocjami i kuponami w trybie PIN na gałęzi `iris/kasa-single-pin`). Repozytorium `vixidi294723864/kasa-bank`. Produkcja: kasa https://kasasklep.vercel.app, bank https://banksawrk.vercel.app.

## Dopisek 2027-01-01 — tryb jednego PIN, gałąź `iris/kasa-single-pin`

Lokalnie, bez wdrożenia i bez zmian w danych: dodano administrację promocjami, automatami i kuponami w trybie jednego PIN. Migracja `supabase/kasa-pin-promotions.sql` (odczyt i cztery wąskie funkcje zapisu z blokadą sklepu, kontrolą roli, sklepu, wersji i oczekującego rozliczenia bankowego), API `src/app/api/kasa-promotions/route.ts` (serwer wyznacza rolę, sklep, kwoty i reguły) oraz panel `src/components/kasa-pin/PromotionsAdminPanel.tsx` używający istniejących paneli promocji, automatów i kuponów. Sprawdzone: `npm run typecheck`, `npm run build` kasy oraz test PGlite `scripts/kasa-pin-test.mjs` (z nowymi regresjami). Pozostało: pełny import/eksport sklepu, pozostałe ścieżki legacy, test na izolowanym PostgREST i przełączenie produkcji wg runbooka. Szczegóły w `HANDOFF_CURRENT.md`.

## Stan bieżący

**Gotowe na gałęzi `iris/bank-ui-completion`, lokalnie zbudowane, niewdrożone.** Commity UI i bezpieczeństwa zapisu: `9d51385`, `2b12627`. Produkcja pozostaje na wcześniejszej wersji banku. Nie wykonano produkcyjnych odczytów ani zapisów w tej weryfikacji.

W gałęzi są widoki klienta, firmy, pracownika i menedżera podłączone do nowego rdzenia bez seeda. Dodano zegar, wybór rachunku i widoczne saldo, administrację klientami/rachunkami/kartami/personelu, wnioski z oceną zdolności, zmianę oprocentowania, wcześniejszą spłatę, faktury i zlecenia. Integracja kasy używa lokalnego proxy i API banku. Konto firmy sklepu synchronizuje się z właścicielem sklepu, pracownicy otrzymują osobiste rachunki.

Zapis JSON używa warunku `updated_at` i zwraca konflikt HTTP 409, gdy inny klient zdążył zapisać zmianę. Pusta inicjalizacja używa insertu ignorującego konflikt. Chroni to zgodne wersje przed wzajemnym nadpisaniem. Nie uwierzytelnia użytkownika, nie ogranicza dostępu do rekordów i nie zabezpiecza przed klientem omijającym warunek ani starszą wersją kodu.

## Weryfikacja lokalna

- Kasa i bank: `npm run typecheck`, `npm run build` — przeszły.
- Kasa: `npm test` — 139/139. Dwie asercje zaktualizowano do obecnego zachowania: status oczekującego przydziału nadgodzin oraz ujemna kwota korekty płac.
- Syntetyczny backend: kompatybilność starego kształtu stanu, powtarzalna synchronizacja pracowników, brak duplikatów, zachowanie sald/historii/rat, odcięcie widoku konta sklepu po odejściu właściciela.
- Chromium banku przy 375 i 1280 px oraz kontrakt API przez proxy kasy. Równoległe obciążenie: 200/409, jedna operacja zaksięgowana; po ponowieniu świadomie wykonano drugą. Odczyt GET bez zapisu, błędny klucz 401, nieznana ścieżka 404 i nieprawidłowy payload 400.
- Kasa: sprzedaż demo, paragon, wywołanie druku, połączenie skanera z telefonem, skan produktu i karty klienta przeszły. Starszy skrypt e2e nie ukończył się po tych krokach, więc raporty, zwroty i panel admina nie są potwierdzone tym przebiegiem.
- W teście kodu EAN-13 dekoder odczytał wygenerowany kod. Testów nie uruchamiano na Supabase Kasa2.
- Niezweryfikowane: fizyczny wydruk/czytnik, produkcyjne Supabase i wdrożenie.

## Konfiguracja i bezpieczne testy lokalne

Bank wymaga jawnych `NEXT_PUBLIC_SUPABASE_URL` i `NEXT_PUBLIC_SUPABASE_ANON_KEY`. W kodzie banku nie ma domyślnego połączenia produkcyjnego. Ustawienie URL i klucza kasy także jawnie wskazuje backend. Nie uruchamiaj banku lokalnie z adresem produkcji jako bazą testową.

Do syntetycznych testów uruchom lokalny mock PostgREST na osobnym porcie i ustaw URL na `http://127.0.0.1:<port>` oraz niesekretny klucz testowy. Mock przechowuje wyłącznie syntetyczny dokument `bank_records`, odpowiedzi testowe `staff/stores/receipts` i wspiera filtrowany PATCH zwracający pustą listę przy konflikcie. Ustaw `BANK_API_KEY` na osobną wartość testową w obu lokalnych aplikacjach oraz `BANK_APP_URL=http://127.0.0.1:<port-banku>` w kasie. Sprawdź logi i ruch, by potwierdzić wyłącznie adresy loopback. Nie ustawiaj produkcyjnych sekretów w sesji testowej. Lokalny klient banku zapisuje do wskazanej bazy, dlatego mock musi działać przed otwarciem aplikacji.

## Bezpieczeństwo i przejście ze starego zapisu

Schemat `supabase/bank.sql` przyznaje `anon` i `authenticated` odczyt, zapis i kasowanie całego `bank_records`. Przeglądarka banku nadal odczytuje i zapisuje cały JSON kluczem anon. Kasa przekazuje `BANK_API_KEY` serwerowym proxy, lecz proxy nie ma sesji użytkownika ani kontroli roli. Allowlista akcji i kontrola źródła przeglądarkowego ograniczają przypadkowe wywołania, ale nie zastępują uwierzytelniania. CAS nie jest kontrolą dostępu. Nie podnoś tej wersji jako bezpiecznej dla prawdziwych danych klientów.

Przed migracją właściciel musi zdecydować o przeznaczeniu istniejącego dokumentu demo i dostępie do danych. Procedura bez utraty danych:
1. Zatwierdzić model użytkowników, ról, właścicieli rachunków oraz los wpisów demo.
2. Wykonać kontrolowaną kopię starego dokumentu i sprawdzić możliwość odtworzenia poza produkcją.
3. Na izolowanej bazie przenieść stan bez usuwania źródła, porównać konta, salda, transakcje, kredyty, karty i powiązania pracowników.
4. Dodać serwerowe uwierzytelnianie, kontrolę właściciela/roli, filtrowane operacje, RLS i klucze serwisowe wyłącznie po stronie serwera. Dodać klucze idempotencji dla płatności, podatków i wypłat.
5. Uzgodnić okno odcięcia wszystkich starych zapisujących klientów, wykonać migrację dopiero po kopii i zatwierdzić ją z właścicielem. Zachować źródło do weryfikacji, bez resetu ani kasowania.
6. Przetestować integrację i odtworzenie na kopii. Dopiero po osobnej decyzji właściciela planować wdrożenie.

## Otwarte pozycje

- Wymagane przed prawdziwymi danymi: auth, kontrola ról/właściciela, RLS, idempotencja oraz bezpieczny plan migracji.
- Architektura: rozbicie jednego JSON na tabele albo utrzymanie CAS z pełną obsługą wersji; decyzja i test obciążeniowy.
- Operacyjne: cykliczne wypłaty z kasy i lokalna historia zleceń.
- Symulator: zdecydować, czy pracownicy sklepu bez konta mają pozostać przypadkiem „brak konta”; ustalić zachowanie kart dla pracowników.
- Symulator: ewentualne reguły wyliczania PIT/ZUS. Nie dopisywać reguł rzeczywistych bez uzgodnienia.
- Kasa: aktualizacja README o zasadach zmian/płac oraz trwałe testy kontraktu integracji.
- Sprzęt: fizyczny czytnik kart. EAN-13 i terminal programowy są gotowe.

**Checkpoint dla Luna:** zaktualizować PROJECT.md, PLAN.md i README o branch-only/local status, jawne env, CAS 409 i ograniczenia, lokalny mock, plan migracji, otwarty anon/proxy auth oraz backlog. Nie sugerować resetu ani produkcyjnego fallbacku.
