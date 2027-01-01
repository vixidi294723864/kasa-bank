# HANDOFF_CURRENT.md — KasaSklep / BankSawrk
Stan: 1 stycznia 2027 po przełączeniu produkcji (KROK 1 wykonany) i po commitcie rdzenia aktualizacji (KROK 2, gałąź `iris/update-core`).

## 2027-01-01 — produkcyjne przełączenie trybu PIN (wykonane)

## 2027-01-01 — revert UI kasy do 06ee03e
- Przywrócono stare UI kasy: usunięto src/components/kasa-pin/* i /kasa-dostep, cofnięto wrappery w admin/skaner/sklep/kasa.
- Zostawiono integrację banku: bank-integration.ts, kasa-bank-server.ts, kasa-payout-server.ts, kasa-sale-server.ts (channel pos + receiptId), saldo firmowe w WyplatyPanel.
- Typecheck, build i 139 testów kodu OK. Commit d65b73b, produkcja kasa https://kasasklep.vercel.app (HTTP 200, /kasa-dostep 404). Bank bez zmian.

- Migracje na Kasa2: `kasa-pin.sql`, management, work, sale, scanner, pay, overtime, catalog, cron, bank-checkout, payout, customers, promotions (13), `bank.sql`, `kasa-pin-update.sql`. Bank: `bank-cutover.sql` → kopia `backup_batch 1715`, 1 dokument; `bank-restore-check.sql` → 15 kont, 59 transakcji, 5 powiązań. Kasa: `kasa-pin-backup.sql` → `backup_batch 1713`; `kasa-pin-restore-check.sql` → 15 tabel OK; `kasa-pin-cutover.sql` z `kasa.restore_batch=1713` → `cutover_ready = true`. Dane po migracjach: 1490 produktów, 29 paragonów, 7 klientów, 9 promocji, 8 kuponów, bank 1 dokument.
- Vercel `kasasklep` Production: dodano `KASA_SUPABASE_SERVICE_KEY`, `KASA_SYSTEM_ADMIN_SECRET`, `KASA_BOOTSTRAP_SECRET` (usunięty po użyciu), `KASA_BANK_AUTH_MODE=pin`, `NEXT_PUBLIC_KASA_BANK_AUTH_MODE=pin`. Wdrożono `banksawrk` (alias https://banksawrk.vercel.app) i `kasasklep` (alias https://kasasklep.vercel.app).
- Smoke: / , /kasa, /sklep, /kasa-dostep i bank / → 200; bootstrap właściciela `staff_owner` w `store_demo` → ok; logowanie PIN-em → ok; profil właściciela → ok. Po bootstrapie usunięto `KASA_BOOTSTRAP_SECRET` z konfiguracji i ponownie wdrożono kasę; ponowne logowanie PIN-em nadal ok. Nowy PIN właściciela przekazano Sawrkowi poza repo (zalecana zmiana).
- Nie uruchamiano testów funkcjonalnych (zgodnie z poleceniem).

## 2027-01-01 — rdzeń aktualizacji (gałąź `iris/update-core`, commit `a136447`, wypchnięta, niewdrożona)

- `bank/src/lib/bank.ts`: waluty `PLN/EUR/USD/GBP`, konta walutowe, deterministyczne kursy na dzień bankowy Europe/Warsaw (`fxTable`, `fxQuote`), wymiana (`exchangeCurrency`) z kursem i opłatą z taryfy, historia wymian; wersjonowana taryfa (`saveTariff`, `activeTariff`, domyślnie 0%); wersjonowana oferta (`saveOffer`, `withdrawOffer`, `ensureOffers`) używana przez nowe lokaty/kredyty bez zmiany istniejących; `payByCard` z prowizją z taryfy (0 domyślnie), netto na konto sklepu, prowizja na konto banku, zapis sprzedaży i dzienny raport kartowy (`processCardReports`); `settleKasaCash` dla UP-21 (cutoff 23:59 Europe/Warsaw, idempotencja, status `discrepancy` bez obciążenia).
- `bank/src/lib/server.ts`, `command.ts`: nowe polecenia `openCurrencyAccount`, `exchangeCurrency`, `saveTariff`, `saveOffer`, `withdrawOffer`; widok udostępnia taryfy, ofertę, wymiany, raporty i rozliczenia. `bank/src/app/api/kasa/[action]/route.ts`: `checkout` przekazuje identyfikator paragonu do sprzedaży kartowej; nowa akcja `cash-settlement` (GET/POST) czyta paragony i zwroty kasy i rozlicza zamknięte dni. `bank/src/lib/db.ts`: `loadKasaCash`. `supabase/kasa-pin-update.sql`: grant SELECT na `refunds` dla `service_role` (zastosowany na produkcji).
- UI: `bank/src/components/UpdatePanels.tsx` (Kantor i waluty u klienta; Taryfy/raporty kartowe/rozliczenia gotówki oraz Oferta produktów u menedżera), podpięte w `ClientView`/`ManagerView`; kwoty walutowe przez `fmtCur`.
- Kasa: UP-20 — usunięto fikcyjną płatność kartą z `PaymentModal` (`src/components/pos/SaleModals2.tsx`); karta tylko przez BankSawrk, gotówka bez zmian; historia starych paragonów „card” bez zmian. UP-21 — cron kasy (`kasa-cron-server.ts`) wywołuje bankową akcję `cash-settlement` (`kasa-bank-server.ts`).
- Test: `bank/src/lib/__tests__/core.test.ts` 4/4 (kantor, taryfa+prowizja+raport, oferta, gotówka). Typecheck i build kasy oraz banku przeszły. Testy funkcjonalne/UI nie były uruchamiane.
- Pozostało z aktualizacji: dalsze funkcje UP-03..UP-18; dokończenie szczegółów rdzenia (zwroty prowizji przy zwrotach do uzgodnienia, wybór wersji oferty w formularzu wniosku, egzekwowanie opłat przelew/bankomat/pakiet, magazyn gotówki banku) i wdrożenie aktualizacji po weryfikacji.

**Historyczny stan z 31 grudnia 2026, 22:15 — poniższe akapity opisują etap przed przełączeniem.**

## Punkt startowy
- Repozytorium: `vixidi294723864/kasa-bank`.
- Najnowszy sprawdzony **kod**: branch `iris/kasa-single-pin`, commit [6b7ad9405f60d46a8fd400370980d7d7663e8b9a](https://github.com/vixidi294723864/kasa-bank/commit/6b7ad9405f60d46a8fd400370980d7d7663e8b9a). Niniejszy dokument może być w późniejszym commicie dokumentacyjnym. Sprawdź HEAD, git status i diff; kontynuuj tę gałąź bez resetowania zmian.
- Przeczytaj [docs/KASA-PIN-CHECKPOINT.md](docs/KASA-PIN-CHECKPOINT.md), [docs/KASA-JEDEN-PIN.md](docs/KASA-JEDEN-PIN.md) i [docs/BANK-CUTOVER.md](docs/BANK-CUTOVER.md).
- Witryny produkcyjne: [BankSawrk](https://banksawrk.vercel.app), projekt Vercel `banksawrk`, root `bank/`; [KasaSklep](https://kasasklep.vercel.app), projekt `kasasklep`, root repo. Bank jest na `ce0532859b95d17250fecd286dcea69ca5c9d478`, kasa na `7df210d2e366de1ffb52fe865d39318c2dc09a82`. (Aktualnie: tryb PIN wdrożony na produkcji — patrz sekcja 2027-01-01 powyżej.)
- Wcześniejsze prace już wdrożone: prywatny bank_records w Supabase, wycofane prawa anon/authenticated, minimalne uprawnienia serwera, poprawione logowanie administratora i klienta (wymóg odpowiednio 16 i 12 znaków zniesiony; puste hasło klienta i >256 znaków odrzucane, scrypt i limity zachowane). Duplikaty dwóch klientów połączono po zgodzie właściciela, zachowując wszystkie rachunki, salda oraz historię; pięć powiązań sklepu zweryfikowano, nowe hasła przekazano właścicielowi. Nie powtarzaj merge ani resetu.

## Gotowe w kodzie i zweryfikowane lokalnie
- Jeden czterocyfrowy PIN pracownika, prywatny rejestr, limity prób, sesja HttpOnly 8h, wspólne logowanie /sklep, /kasa, /skaner; oddzielna kontrola /admin; role i sklepy weryfikowane na serwerze. Stare publiczne skróty PIN uznano za ujawnione.
- Serwerowy POS, gotówka, zwroty, punkty i istniejące kupony/promocje. Płatności kartą i kodem BankSawrk z trwałą rezerwacją paragonu, odtwarzaniem po awarii i rozstrzyganiem anulowania; niezależne kwoty z serwera.
- Zmiany, przerwy, nadgodziny, płace i korekty raportów; trwałe paczki wypłat zabezpieczają przed ponownym rozliczeniem źródeł. Panel klientów, katalog, import produktów, skaner, prywatny automat.
- Dwa buildy i typechecki; 139 testów kasy. Lokalny test Chromium z dwoma Next.js, PGlite i imitacją HTTP PostgREST potwierdził role, sesje, gotówkę/zwroty, bankową płatność, utratę odpowiedzi po obciążeniu, awarię zapisu paragonu, ponowienie wypłaty, korekty i kopię/odtworzenie 15 tabel. To **nie jest jeszcze prawdziwy PostgREST ani produkcja**. Test SQL banku sprawdził syntetyczny dokument, historię i salda.

## Dokończenie — kolejność priorytetowa
1. Przenieś administrację promocjami i kuponami, pełny import/eksport sklepu oraz zweryfikuj pozostałe ścieżki legacy (raporty, podatki, administrację sklepami, układ POS). Zachowaj istniejące funkcje i UI; nie przyznawaj ogólnych uprawnień przeglądarce ani nie twórz generycznego uprzywilejowanego proxy. Serwer wyznacza rolę, sklep, kwoty i reguły. Dla każdej operacji finansowej kontrola współbieżności, identyfikator i retry bez duplikatów.
2. Przygotuj bezpieczny test na izolowanej bazie Supabase z syntetycznymi danymi i prawdziwym PostgREST. Nie podłączaj produkcji jako preview i nie uruchamiaj płatnych usług bez zgody. Migracje i kolejność w runbooku: `kasa-pin.sql`, management, work, sale, scanner, pay, overtime, catalog, cron, bank-checkout, payout oraz wszelkie nowe skrypty dla końcowych funkcji. Wykonaj ukierunkowany smoke wszystkich ról, płatności, wypłaty, zwrotu i odtworzenia. Przy ograniczonym budżecie pomiń redundantne szerokie testy, nigdy integralności, bezpieczeństwa i backupu.
3. Konfiguracja kasasklep (Production): już przygotowano KASA_SUPABASE_URL, KASA_BANK_STORE_ID, KASA_BOOTSTRAP_OWNER_ID, KASA_ORIGIN, losowe KASA_PIN_SECRET i CRON_SECRET. Zweryfikuj obecność KASA_SUPABASE_SERVICE_KEY (właściciel ma dodać ten sam tajny klucz Supabase co bank przez dashboard). Wygeneruj niezależne KASA_SYSTEM_ADMIN_SECRET i KASA_BOOTSTRAP_SECRET zgodnie z runbookiem. Pozostaw BANK_APP_URL i odpowiadający obu serwerom BANK_API_KEY. Ustaw KASA_BANK_AUTH_MODE i NEXT_PUBLIC_KASA_BANK_AUTH_MODE na pin wyłącznie w kontrolowanym finalnym przełączeniu. Nie rotuj istniejących sekretów bez konieczności. Nie pobieraj ani nie umieszczaj wartości sekretów w repo, logach lub publicznym bundle.
4. Najpierw przygotuj potencjalne produkcyjne buildy obu aplikacji z dokładnego zweryfikowanego SHA pod ochroną; w Vercel wstrzymaj auto przypisanie domen przed stagingiem. Uzgodnij okno serwisowe i zatrzymaj zapisy/cron; rozlicz wszystkie otwarte płatności. Wykonaj świeże prywatne kopie obu stanów w bazie oraz próbę odtworzenia wg runbooków (`supabase/kasa-pin-backup.sql` i `supabase/kasa-pin-restore-check.sql` z tym samym batch, oraz bank). Nie eksportuj rzeczywistych danych do narzędzi/plików.
5. Uzgodnij granicę wypłat historycznych: bank ma dwie wcześniejsze częściowe paczki, ich etykiety nie dowodzą zakresu dat. Nie wpisuj `kasa_private.payout_cutovers.payroll_after` bez potwierdzenia właściciela; pozostałe funkcje działają niezależnie. Nie księguj wcześniejszych świadczeń automatycznie po raz drugi.
6. Przy zamkniętym ruchu zastosuj finalny `kasa-pin-cutover.sql` z tym samym batch i oczekuj `cutover_ready = true`. Zweryfikuj odebrane efektywne prawa anon/auth także kolumnowe, nowe RPC i serwerowy odczyt. Wdróż zgodny bank, potem kasę, sprawdź produkcyjne aliasy/SHA i przywróć ustawienia automatycznego przypisania domen.
7. Właściciel aktywuje konto jednorazowym bootstrapem i nadaje nowe PIN-y istniejącym pracownikom. Po użyciu usuń sekret bootstrapu i przebuduj. Smoke na rzeczywistej stronie: logowanie właściciela, pracownika i odmowa obcej roli, pojedynczy paragon/płatność i retry bez duplikacji (w symulatorze), stan danych przed/po. Nie obiecuj wyniku, którego nie sprawdzono. Przy awarii zachowaj zamkniętą bramkę, wstrzymaj zapisy; przywracanie danych tylko po uzgodnieniu późniejszych operacji, nigdy na ślepo.
   
## Dalsza aktualizacja (odrębny etap)
Właściciel wstrzymał aktualizację przy 10% limitu. Najpierw domknąć i wdrożyć obecne zadanie; potem tylko po nowej dyspozycji rozpocząć 18 funkcji z [Update_plan.md](https://github.com/vixidi294723864/kasa-bank/blob/iris/update-plan/Update_plan.md), commit `24f24fd9e3721e2ba86612051cdf4089990687df`. Nie zmieniaj uzgodnień: w szczególności UP-20 usuwa fikcyjne płatności kartą z nowych operacji, zachowując historię, UP-21 automatyczne księgowanie gotówki o 23:59 według symulowanego zegara banku, bez powtórzeń, bez prowizji nieuwzględnionych i bez płatnych usług.

## Budżet i praca
Właściciel preferuje Sol do standardowych prac i tańsze modele do prostych, maksimum medium; na obecny etap bez Astry. Nie dokupuj kredytów. Fast tylko jeśli aktualna stawka jest identyczna jak Standard. Zapisywać commit/push małymi spójnymi etapami, raportować ważne postępy około co 30 minut i przed limitem. Nie przełączać produkcji częściowego etapu, który usuwa funkcje kasowe lub osłabia ochronę danych. Wszystkie dane zachować.

## Checkpoint 22:40

Właściciel zlecił mały etap administracji promocjami w trybie PIN. Implementacja nie została rozpoczęta, bo lokalny checkout jest starszy i system plików tylko do odczytu. Przed pracą pobierz aktualny branch, zachowaj zmiany i sprawdź status. Kasa w trybie PIN nadal nie została wdrożona.

## Postęp 2027-01-01 — administracja promocjami i kuponami w trybie PIN (lokalnie, niewdrożone)

Zrobione na gałęzi `iris/kasa-single-pin`; produkcja bez zmian, danych nie ruszano:
- `supabase/kasa-pin-promotions.sql`: `kasa_pin_promotions_read` (właściciel i menedżer, odczyt sklepu z sesji), `kasa_pin_promotion_write` (właściciel lub menedżer dla promocji ręcznych, tylko właściciel dla promocji „auto”), `kasa_pin_coupon_write` (tylko właściciel), `kasa_pin_setting_write` (tylko właściciel, klucze `auto_promo_settings` i `coupon_settings`). Każdy zapis blokuje wiersz sklepu, porównuje stan pracy i wcześniejszą wersję (konflikt), zwraca `conflict` przy oczekującym rozliczeniu bankowym (`checkout_pending`) i pilnuje przynależności produktów, kategorii i klientów do sklepu z sesji. `service_role` ma grant, `anon`/`authenticated` nie.
- `src/app/api/kasa-promotions/route.ts`: wąskie akcje `list`, `promotion-save`, `promotion-delete`, `coupon-save`, `coupons-save`, `coupon-delete`, `setting-save`. Serwer sprawdza rolę (menedżer tylko podczas pracy), waliduje pola i reguły, sklep bierze z sesji, normalizuje ustawienia automatów, zwraca 409 przy konflikcie i 403 przy braku uprawnień.
- `src/components/kasa-pin/PromotionsAdminPanel.tsx` + wejście w `ProtectedSurface` (właściciel zawsze, menedżer podczas pracy): ponowne użycie istniejących paneli `PromotionsPanel`, `AutoPromocjePanel`, `KuponyPanel` przez adapter backendu kierowany do `/api/kasa-promotions`. Klienci i katalog ładowane istniejącymi poleceniami.
- `scripts/kasa-pin-test.mjs`: migracja promocji i regresje SQL (właściciel/menedżer, blokada przy płatności bankowej, konflikt wersji, zakres sklepu). Test PGlite przeszedł. `scripts/kasa-pin-http-test.mjs`: dopisana migracja i nazwy RPC w imitacji PostgREST (testu HTTP/Chromium nie uruchamiano w tej rundzie).
- Weryfikacja: `npm run typecheck` i `npm run build` kasy przeszły. Nie uruchamiano testów funkcjonalnych w przeglądarce ani na prawdziwym PostgREST; UI nie był klikany.

Nadal do zrobienia z listy priorytetowej: pełny import/eksport sklepu oraz weryfikacja pozostałych ścieżek legacy (raporty, podatki, administracja sklepami, układ POS); potem bezpieczny test na izolowanej bazie i przełączenie produkcji zgodnie z runbookiem.


## Dodatkowy checkpoint 22:32 — bezpieczeństwo katalogu
- Commit kodu `85f73bc828a468f01d9db0859c9a01ff030dbd6b`: `kasa_pin_catalog_write` po blokadzie sklepu odrzuca modyfikację cen, produktów, kategorii i rabatów przy oczekującej rezerwacji bankowej. HTTP 409 ma właściwy komunikat. Dodano regresję PGlite: oczekujące rozliczenie własnego sklepu blokuje zapis; oczekujące rozliczenie innego sklepu nie blokuje. Test `scripts/kasa-pin-test.mjs` przeszedł wraz z 15-tabelowym restore i pozostałymi rolami/limitami.
- To mały zakończony fragment, nie pełne zarządzanie promocjami lub kuponami. Produkcja bez zmian; wszystkie wcześniejsze warunki przełączenia pozostają.

## 2027-01-01 — korekta UI i testów (gałąź iris/update-core, w toku)

Zrobione w tej rundzie (bez deploy):
- UP-06: dzwoneczek z licznikiem nieprzeczytanych i badge 99+ w nagłówku banku (BankApp), rozwijana lista z oznaczaniem.
- UP-15: filtry audytu (data, aktor, typ, wynik) w AuditPanel.
- UP-16: definicje każdej metryki w DashboardPanel + „Stan na”.
- UP-03: układ wyciągu pod A4 (print-area, sumy, paginacja CSS) + potwierdzenie pojedynczej transakcji z ID i statusem.
- UP-04: formularz zapisu budżetu i porównanie okresów w SpendPanel.
- UP-11: trasa /bankomat (bank/src/app/bankomat) i dotykowe przyciski w AtmPanel.
- UP-13: przeniesienie gotówki sejf/oddział/bankomat w ShiftsPanel (menedżer).
- Testy kodu: edge-cases.test.ts (9) — powiadomienia dedup, bankomat brak gotówki/saldo, zmiana kasjerska różnica, reklamacja sumy, przesunięcia własne, budżet, companyBalance.
- Checklist: docs/UP-CHECKLIST.md.

Status: typecheck i build banku PASS; testy 18/18. Kasa bez zmian. Wdrożenie wstrzymane.

## 2027-01-01 — korekta kasa↔bank
- UP-18: WyplatyPanel (kasa) czyta saldo firmowe przez bankCompanyBalance przed zleceniem wypłat; pokazuje kwotę i czas bankowy; błąd pokazuje komunikat zamiast 0.
- UP-07/UP-19: kasa-sale-server.ts wysyła channel: "pos" i receiptId w body do banku; bank route przekazuje channel do secureCardPayment i zapisuje receiptId.
- Bank: nowy endpoint GET /api/kasa/company-balance.
