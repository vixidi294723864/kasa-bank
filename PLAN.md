# PLAN.md – plan i stan pracy

Ostatnia aktualizacja: **2026-12-31**. Repo: `kasa-bank` (GitHub: `vixidi294723864/kasa-bank`, konto `github_resow-artabe`). Adresy: kasa https://kasasklep.vercel.app, bank https://banksawrk.vercel.app.

## Zrobione

| Data | Commit | Co zrobiono |
| --- | --- | --- |
| 2026-12-29 | `905cc3a`, `9d9d67c`, `2eab485`, `dc73789`, `abdf8c4` | Kasa: karty lojalnościowe, sprzedaż, rabaty, zwroty, promocje i auto promocje, kupony, klienci, raporty, skaner; klawiatura bez autoFocus, blokada kasy przed startem i po pracy, limity dzienne, nadgodziny, wypłaty; funkcja zmiany, pracy i płac; strażnicy w warstwie danych. |
| 2026-12-30 | `63e2ff5` | Blokada całego panelu dla niepracującego menedżera, wspólna tygodniowa pula nadgodzin w godzinach, akceptacja/odrzucenie/autoakceptacja nadgodzin po 24 h, statusy w zmianie/raporcie/wypłatach. |
| 2026-12-31 | `b146744` | Poprawka kar: „kara” zapisuje się jako kara (nie premia), jest odejmowana od wypłaty; typ wybrany w formularzu zostaje po dodaniu. |
| 2026-12-31 | `5bdc08b` | Nowa aplikacja **bank/** (BankSawrk) + osobny projekt Vercel `banksawrk` + tabela `bank_records` (`supabase/bank.sql`) + dane demo. Bank: logowanie 3 ról, konta, karty z kodem kreskowym, przelewy, płatność kodem, lokaty, kredyty (wnioski, decyzje, harmonogram, auto raty, wcześniejsza spłata, statystyki), gotówka, wynagrodzenia pracowników banku, podatki. W kasie przygotowane (wtedy niepołączone) punkty: przycisk bankowy w płatności, zakładka „Podatki”, przycisk „Zleć wypłaty”. |
| 2026-12-31 | (ten commit) | **Integracja kasa–bank**: API banku `/api/kasa/{ping,pay,payouts,taxes}` z kluczem `BANK_API_KEY` (Vercel env obu projektów), przekaźnik kasy `/api/bank/[...path]`. Płatność w kasie przez BankSawrk (karta: numer/kod kreskowy + PIN od 50 zł; kod 6 cyfr + PIN), prawdziwe salda i historia „Zakup w sklepie”. Wypłaty: „Zleć wypłaty” tworzy zlecenie w banku (przelew z konta firmowego sklepu na konta pracowników; brak konta = status „brak konta”), status w kasie i u menedżera banku. Podatki w kasie: VAT z paragonów + PIT/ZUS demo, „Zapłać” i „Zapłać wszystkie” – przelew na konto Urzędu Skarbowego, status w banku. Dokumentacja: `PROJECT.md`, `PLAN.md`. |

Sprawdzone: `npm run typecheck` i `npm run build` w kasie i w banku (OK), deploy obu aplikacji (200), test wywołań API banku z kasy: `ping` OK, płatność kartą 6 zł (numer) OK, zły PIN przy 60 zł odrzucony, płatność kodem bez kodu odrzucona, płatność kodem/kartą po kodzie kreskowym OK (saldo Anny −5 zł, sklep +5 zł, tytuł „Zakup w sklepie”), zlecenie wypłat: Kasia wypłacona, Ola „brak konta”, podatek VAT 2026-12 zapłacony (test 1 zł). UI nie był klikany w przeglądarce.

## W toku / uwagi techniczne

- Bank trzyma cały stan w jednym wierszu JSON (`bank_records.id = 'demo'`), zapis „ostatni wygrywa”. Przy dwóch urządzeniach naraz jedna zmiana może nadpisać drugą. Do rozważenia: rozbicie na osobne tabele `bank_accounts`, `bank_cards`, `bank_transactions`, ... albo blokada wersją (`version` + warunek przy zapisie).
- API banku i przekaźnik kasy nie mają rate-limitu ani logowania innych niż wspólny klucz `BANK_API_KEY` (wersja do nauki).
- Po teście integracji w danych demo: VAT za 2026-12 jest zapłacony (1 zł) z notatką „test integracji”, Anna ma kilka płatności testowych, Kasia dostała 1 zł wypłaty. Można zresetować, wpisując od nowa dokument demo (usunąć wiersz `bank_records.id='demo'` – aplikacja utworzy seed przy pierwszym wejściu).

## Do zrobienia

1. Fizyczny terminal kart: obecnie karta w kasie to numer/kod kreskowy + PIN (bez czytnika i bez 3D Secure). Ewentualnie dodać „terminal bankowy” w banku (pracownik pobiera płatność kartą) i wspólny mechanizm.
2. Rozbicie `bank_records` na tabele (patrz wyżej) + wersjonowanie zapisu.
3. Automatyczne zlecanie wypłat z kasy (cykliczne, np. cron) i historia zleceń w kasię trzymana lokalnie (teraz status czytany z banku).
4. Karty pracowników sklepu w banku: dodać brakujące konta dla Oli Wyrwij i Piotra Zielińskiego (albo świadomie zostawić jako test „brak konta”).
5. Podatki: PIT/ZUS są kwotami demo; można liczyć realniej z danych kasy. VAT w kasie liczony z paragonów (23% wliczone w cenę).
6. Uzupełnić README kasy (sekcja „Zmiana, praca i płace” jest starsza niż obecne zasady).
7. Testy jednostkowe integracji (teraz zero testów funkcjonalnych na życzenie Sawrka).

## Jak uruchomić lokalnie

Wymagania: Node 20+ (użyto Node 24), npm. Zależności nie są w repo (`node_modules` instalowane z lockfile).

Kasa (katalog główny):
```
npm ci
# .env.local: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY (patrz .env.example)
# opcjonalnie do integracji: BANK_APP_URL=https://banksawrk.vercel.app, BANK_API_KEY=<ten sam klucz co w banku>
npm run dev      # http://localhost:3000
npm run typecheck
npm run build
```
Bank (folder `bank/`):
```
cd bank
npm ci
# NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY mają wartości domyślne w bank/src/lib/db.ts
# BANK_API_KEY=<wspólny klucz> – tylko do API /api/kasa/* (bez niego API zwraca 401)
npm run dev      # http://localhost:3000 (osobny port, np. npm run dev -- -p 3001)
npm run typecheck
npm run build
```

## Jak wdrożyć

- Kasa: z katalogu głównego `npx vercel deploy --prod --yes` (projekt `kasasklep`). Zmienne Vercel: `BANK_APP_URL`, `BANK_API_KEY` (produkcja).
- Bank: z folderu `bank/` `npx vercel deploy --prod --yes` (projekt `banksawrk`). Zmienna Vercel: `BANK_API_KEY` (ta sama wartość co w kasie).
- Zmiana `BANK_API_KEY`: `printf '%s' "$KEY" | npx vercel env add BANK_API_KEY production` w obu folderach i ponowny deploy obu aplikacji.
- Migracja SQL: `supabase/bank.sql` (tabela `bank_records`) wykonana przez Management API Supabase; token Management API tylko w rękach właściciela, nigdy w repo.

## Czego nie ruszać

- Tabel kasy w Supabase (`stores`, `staff`, `products`, `receipts`, `shifts`, `pay_rates`, `pay_bonuses`, ...) – bank tylko czyta `receipts`. Nowe tabele banku zawsze z prefiksem `bank_`.
- Kluczy, tokenów, `.env*` – nie commitować (`.gitignore` obejmuje `.env*.local`, `bank/.vercel`, `node_modules`, `.next`).
- Wyglądu kasy (zielony motyw, układ) i wyglądu banku (biało-czerwony) – bez zmiany szaty przy poprawkach.
- Blokady panelu menedżera, wspólnej puli nadgodzin i zasad wypłat (kara = minus) – opisane w `PROJECT.md`.
- Integracji bankowych w banku (konta, przelewy, lokaty, kredyty) – działa; zmiany w `bank/src/lib/bank.ts` wymagają zgodności z zapisanym dokumentem `bank_records` (nowe pola dodawać w `ensureBankExtras`, nie usuwać starych).

## Ulepszenia od Sawrka (kolejka na następne rundy)

1. Usunięcie danych demo i pełne podpięcie pod bazę (bank i kasa bez seeda; wszystko trwałe w Supabase).
2. Logowanie na konto firmowe (osobne logowanie właściciela sklepu / firmy).
3. Saldo stale widoczne w prawym górnym rogu (po każdej stronie banku).
4. Symulacja płynącego czasu (przesuwanie daty w banku: odsetki lokat, raty kredytów, kody).
5. Rozdzielenie konta firmowego sklepu (zarządza właściciel sklepu) od konta firmowego banku (rachunek operacyjny banku).
6. Menedżer ma wszystkie uprawnienia pracownika banku + swoje + zakładanie i zarządzanie kontami bankowymi.
7. Rozbudowane wnioski kredytowe (zarobki, stan cywilny, wiek, zatrudnienie itp.) z licznikiem % spłacalności widocznym dla menedżera.
8. Pracownik wpisuje własne oprocentowanie kredytu; menedżer zatwierdza albo zwiększa/zmniejsza.
9. Wcześniejsza spłata: całości, części kapitału albo wybranej raty, bez odsetek.
10. Więcej funkcji bankowych.

## Stan na 2026-12-31 15:20 (STOP – niedokończona przebudowa banku)

**Zrobione i wypchnięte:** poprzednia wersja banku i integracja kasa–bank działają na produkcji (https://banksawrk.vercel.app, https://kasasklep.vercel.app). Commity: `5bdc08b`, `8301e69`, `394e223`.

**W toku (tylko w repo, NIEWDROŻONE – produkcja nadal na poprzedniej wersji):** przebudowa banku wg listy Sawrka. Gotowe w kodzie:
- `bank/src/lib/bank.ts`: nowy rdzeń – bez danych demo; zegar banku (`bankNow`, `setClockSpeed`, `advanceClock`); konta z typami (client/store/bank/tax), statusami, subkontami i limitem dziennym; karty wirtualne, limity kart; faktury, zlecenia przelewów, zlecenia stałe; rozszerzone wnioski kredytowe (dochód, zobowiązania, stan cywilny, wiek, osoby na utrzymaniu, zatrudnienie, staż, majątek, wnioskowane oprocentowanie) + ocena zdolności (`assessLoan`: DTI, % spłacalności, ryzyko, ocena A–D, rekomendacja); menedżer zatwierdza/zmienia oprocentowanie; wcześniejsza spłata całości, części kapitału albo wybranych rat bez odsetek z przeliczeniem harmonogramu; zarządzanie klientami/kontami/kartami/pracownikami banku; `syncKasaStaff` (automatyczne konta bankowe dla pracowników sklepu z kasy, właściciel sklepu widzi konto firmowe sklepu, osobne konto firmowe banku); `payKasaPayouts`, `payKasaTax`.
- `bank/src/lib/initial.ts`: stan startowy – tylko konto administratora (login `admin`, hasło `bank123`).
- `bank/src/lib/db.ts`: `loadKasaStaff` (czyta `staff` i `stores` z Supabase).
- `bank/src/app/api/kasa/[action]/route.ts`: API używa zegara banku i synchronizuje pracowników sklepu.
- `bank/src/components/ctx.ts`: nowy kontekst (konta klienta, aktywne konto, data banku).

**Czego brakuje, żeby to wdrożyć na produkcję:** przepisać UI banku pod nowy rdzeń (`BankApp.tsx`, `ClientView.tsx`, `TellerView.tsx`, `ManagerView.tsx` są jeszcze stare – typy się nie zgadzają, typecheck/build banku NIE przechodził po tej przebudowie), wtedy typecheck, build, deploy banku (i kasę bez zmian), reset `bank_records` do stanu startowego (`admin`/`bank123`, bez demo). Stare `bank/src/lib/seed.ts` zostaje nieużywane.

**Jak odpalic:** jak wyżej w sekcji „Jak uruchomić lokalnie” (kasa: `npm ci && npm run dev`; bank: `cd bank && npm ci && npm run dev`). Po dokończeniu: `BANK_API_KEY` w Vercel dla obu projektów (już ustawiony), deploy `npx vercel deploy --prod --yes` w banku i w katalogu głównym.
