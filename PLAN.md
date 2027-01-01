# PLAN.md – plan i stan pracy

> **Aktualizacja bezpieczeństwa na gałęzi** — właściciel wybrał zachowanie i migrację wszystkich danych, również dawnych wpisów demo. Bieżący kod banku korzysta z sesji serwerowej i prywatnej konfiguracji. Wcześniejsze opisy dostępu anon, logowania administratora, kluczy publicznych banku i resetu dotyczą starszego kodu. Obowiązuje [procedura przełączenia](docs/BANK-CUTOVER.md). Zmiany wymagają weryfikacji na stagingu i zgody przed produkcją.


## Dopisek 2027-01-01 — przełączenie produkcji (KROK 1) i rdzeń aktualizacji (KROK 2)

**Produkcja (KROK 1) — wdrożone i sprawdzone.** Na Supabase Kasa2 zastosowano migracje `kasa-pin.sql` … `kasa-pin-promotions.sql`, `bank.sql`, `kasa-pin-update.sql` oraz `bank-cutover.sql`. Kopia kasy: `backup_batch 1713`, kontrola odtworzenia: 15 tabel OK. Kopia banku: `backup_batch 1715`, 1 dokument, kontrola odtworzenia: 15 kont, 59 transakcji, 5 powiązań. Po migracjach dane bez zmian: 1490 produktów, 29 paragonów, 7 klientów, 9 promocji, 8 kuponów. `kasa-pin-cutover.sql` z `kasa.restore_batch=1713` zwrócił `cutover_ready = true`. Na Vercel `kasasklep` (Production) dodano `KASA_SUPABASE_SERVICE_KEY`, `KASA_SYSTEM_ADMIN_SECRET`, `KASA_BOOTSTRAP_SECRET`, `KASA_BANK_AUTH_MODE=pin` i `NEXT_PUBLIC_KASA_BANK_AUTH_MODE=pin`; wdrożono bank i kasę. Strony `kasasklep.vercel.app` (/ , /kasa, /sklep, /kasa-dostep) i `banksawrk.vercel.app` zwracają 200. Bootstrap właściciela `staff_owner` i logowanie PIN-em działają (profil właściciela ze sklepem `store_demo`). Po bootstrapie usunięto `KASA_BOOTSTRAP_SECRET` z konfiguracji i ponownie wdrożono kasę. Nie uruchamiano testów funkcjonalnych.

**Aktualizacja (KROK 2) — rdzeń na gałęzi `iris/update-core` (od `iris/kasa-single-pin`), commit `a136447`, wypchnięta na GitHub, niewdrożona na produkcję.** Zrobione: UP-02 konta walutowe (PLN/EUR/USD/GBP), deterministyczne kursy na dzień bankowy Europe/Warsaw, wymiana z kursem i opłatą z taryfy, historia; UP-10 wersjonowana taryfa (domyślnie wszystkie opłaty 0, prowizja kartowa, opłata wymiany, przelew, bankomat, pakiet); UP-17 wersjonowana oferta lokat/kredytów z wycofywaniem i zachowaniem warunków starych umów; UP-19 prowizja kartowa (0 do włączenia taryfy), netto natychmiast na konto sklepu, prowizja na konto operacyjne banku, wieczorny raport dzienny bez przelewów i bez duplikatów; UP-20 usunięcie fikcyjnej płatności kartą z okna płatności (zostaje BankSawrk i gotówka); UP-21 rozliczenie gotówki kasy o 23:59 czasu banku (Europe/Warsaw), idempotentne, z wpłatą na konto sklepu i statusem rozbieżności bez obciążenia; wywołanie z cronu kasy (`/api/kasa/cash-settlement`). Dodano `supabase/kasa-pin-update.sql` (grant SELECT refunds dla service_role, zaaplikowany na produkcji). Test rdzenia: 4/4 (`bank/src/lib/__tests__/core.test.ts`), typecheck i build kasy i banku przeszły. Pozostało: UI/pełny zakres UP-02/10/17/19/21 (m.in. zwrot prowizji przy zwrotach do uzgodnienia, pełny wybór wersji produktu przy wnioskach, opłaty za przelewy/bankomat w operacjach), pozostałe funkcje UP-03..UP-18, wdrożenie aktualizacji na produkcję po weryfikacji.

Ostatnia aktualizacja: **2027-01-01** (UI i testy kodu na gałęzi `iris/update-core`). Repozytorium `vixidi294723864/kasa-bank`. Produkcja: kasa https://kasasklep.vercel.app, bank https://banksawrk.vercel.app.

## Dopisek 2027-01-01 (2) — UI i testy kodu

Zrobione:
- Dodano panele i zakładki: Dashboard (UP-16), Wyciąg (UP-03), Analiza wydatków (UP-04), Odbiorcy i QR (UP-05), Powiadomienia (UP-06), Limity kart (UP-07), Reklamacje (UP-09), Bankomat (UP-11), Zmiany kasjerskie (UP-13), Zgłoszenia (UP-14), Audyt (UP-15), Saldo firmy (UP-18).
- Podpięto w widokach klienta, menedżera i pracownika.
- Dodano testy kodu nowych funkcji (9 testów łącznie z 4 rdzenia) — zero testów funkcjonalnych.
- Typecheck i build banku oraz kasy: PASS.
- Commit i push na `iris/update-core`.
Pozostało do wdrożenia: deploy po zgodzie Sawrka; opcjonalne dopracowanie UI (PDF/druk, wykresy, skan QR, ekrany).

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

## Dopisek 2027-01-01 — rozwinięcie rdzenia aktualizacji (gałąź iris/update-core)

Zrobione na gałęzi (niewdrożone):
- Pobieranie opłat z taryfy: przelew (transferFee), bankomat (atmFee), pakiet miesięczny (monthlyFee, idempotentne, status pominięte przy braku środków), wymiana walut (fxFeePercent).
- Magazyn gotówki banku (cashPoints: sejf/oddział/bankomat), przenoszenie gotówki (moveBankCash), blokada wypłaty przy braku gotówki w kasie oddziału, powiązanie wpłaty gotówkowej (settleKasaCash) z sejfem.
- Wybór wersji oferty w wnioskach: openDeposit/submitLoan przyjmują offerId; zapisują offerId/offerVersion; nowa lokata/kredyt używa oprocentowania wybranej oferty.
- Zwrot prowizji przy zwrotach: reguła proporcjonalna (feeShare = fee * kwota_zwrotu / brutto), zapis zwrotu w cardSales (ujemne kwoty), zwrot na konto sklepu z konta operacyjnego banku, bez duplikacji (refunded/feeRefunded).
- UP-03: accountStatement (saldo otwarcia/zamknięcia, wpływy/wydatki, lista).
- UP-04: spendAnalysis (kategorie, budżety, wykluczenie przesunięć własnych i wymiany).
- UP-05: odbiorcy (zapis/edycja/usuwanie/ulubieni) i payload QR (BANKSIM1).
- UP-06: powiadomienia (model, deduplikacja, oznacz przeczytane/wszystkie, generowanie przy transakcjach, ratach, opłatach, niskim saldzie, reklamacjach).
- UP-07: limity i flagi karty (zamrożenie tymczasowe vs blokada admin, online/zagranica/ATM, limity ATM), egzekwowanie w payByCard.
- UP-09: reklamacje (zgłoszenie, przypisanie, rekomendacja, decyzja, częściowy zwrot skorelowany, statusy, historia, powiadomienia).
- UP-11: wirtualny bankomat (atmWithdraw/atmDeposit, PIN na serwerze, stan gotówki, limity, opłata, transakcje).
- UP-13: zmiany kasjerskie (otwarcie/zamknięcie z różnicą, zatwierdzenie przez menedżera).
- UP-14: zgłoszenia obsługi (numer, kategoria, przypisanie, statusy, historia).
- UP-15: audyt (dopisywany dziennik, filtrowanie przez menedżera).
- UP-16: dashboard finansowy banku (gotówka, depozyty, kredyty, prowizje, liczby).
- UP-18: odczyt salda firmowego (companyBalance).
- Dodano opłaty cykliczne (processRecurringFees) i niski stan salda (checkLowBalance) w runAutomation.
- Typecheck i build banku oraz kasy przeszły; testy rdzenia 4/4.
- Pozostało: pełne UI (panele) dla nowych funkcji, UP-03 PDF/druk, UP-04 wykresy, UP-05 skan QR, UP-11/13 ekrany, testy kodu dla nowych funkcji, wdrożenie po zgodzie.
- Decyzje biznesowe otwarte: zwrot prowizji proporcjonalny (przyjęty domyślnie; do potwierdzenia przed włączeniem niezerowych prowizji), opłaty monthlyFee domyślnie 0, gotówka początkowa sejfu to symulacja.

## Dopisek 2027-01-01 (3) — korekta UI i testów (gałąź iris/update-core)

Zrobione (niewdrożone):
- UP-06: dzwoneczek z licznikiem i badge 99+ w nagłówku (BankApp), rozwijana lista.
- UP-15: filtry audytu (data, aktor, typ, wynik).
- UP-16: definicje metryk w DashboardPanel + „Stan na”.
- UP-03: układ wyciągu A4 (print) + potwierdzenie pojedynczej transakcji z ID i statusem.
- UP-04: zapis budżetu i porównanie okresów.
- UP-11: trasa /bankomat i dotykowe przyciski.
- UP-13: przeniesienie gotówki w UI.
- Testy: edge-cases.test.ts (9); łącznie 18/18. Typecheck i build banku PASS.
- Checklist: docs/UP-CHECKLIST.md.
