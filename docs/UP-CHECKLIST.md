# UP-CHECKLIST.md — zgodność z Update_plan.md (gałąź iris/update-core)

Statusy: DONE = zgodne ze specyfikacją w całości (serwer + UI + testy kodu), PARTIAL = istnieje, ale brakuje elementów ze specyfikacji, TODO = niezrobione.

## Bankowość klienta

### UP-02 Konta walutowe i kantor — PARTIAL
- [x] PLN/EUR/USD/GBP, konto z walutą, saldo, historia
- [x] Deterministyczne kursy na dzień bankowy (fxTable, fxQuote)
- [x] Wymiana z kursem, opłatą, kwotą docelową, historia dwóch stron
- [x] Odrzucenie ujemnego salda, rachunku tej samej waluty, przestarzałego kursu
- [ ] Tabela kursów z czasem aktualizacji i historią (UI: podstawowa tabela)
- [ ] Potwierdzenie odnosi się do wersji kursu (UI: pokazuje kurs; brak blokady ponownego potwierdzenia)
- [ ] Test deterministyczny dwóch sesji (test kodu: brak)

### UP-03 Wyciąg PDF i potwierdzenia — PARTIAL
- [x] accountStatement: saldo otwarcia/zamknięcia, wpływy/wydatki, lista
- [x] UI tabelka + window.print
- [x] Polski układ A4 z paginacją (print-area, nagłówek, sumy)
- [x] Potwierdzenie pojedynczej transakcji z ID i statusem (wybór transakcji → potwierdzenie)
- [ ] Sumy wg waluty (pojedyncza waluta rachunku)
- [ ] Oznaczenie „Symulacja edukacyjna — dokument niefinansowy” (jest w UI)
- [ ] Brak publicznych plików z danymi (lokalny druk — ok)

### UP-04 Analiza wydatków — PARTIAL
- [x] spendAnalysis: kategorie, budżety, wykluczenie przesunięć własnych i wymiany
- [x] UI wykresy słupkowe, zmiana kategorii, budżety (podgląd)
- [x] Porównanie okresów (drugi miesiąc)
- [x] Budżety per kategoria i waluta z wprowadzaniem (formularz zapisu)
- [ ] Powiadomienie o przekroczeniu budżetu bez powtarzania alertów (serwer: brak)
- [ ] Stan pusty zamiast fikcyjnego wykresu (częściowo)

### UP-05 Odbiorcy i QR — PARTIAL
- [x] saveRecipient/delete/toggleFavorite, qrPayload BANKSIM1
- [x] UI zapis, ulubiony, usunięcie, podgląd QR
- [ ] Szablon przelewu (szybkie wypełnienie formularza)
- [ ] Skan QR z obrazu/importu + walidacja (brak)
- [ ] Brak kamery → ręczne wpisanie (brak)

### UP-06 Centrum powiadomień — PARTIAL
- [x] Model notify, deduplikacja, mark read/all, generowanie przy zdarzeniach
- [x] UI panel z listą, oznaczanie
- [x] Dzwoneczek z licznikiem nieprzeczytanych w nagłówku (BankApp)
- [x] Badge 99+ (BankApp)
- [ ] Wyróżnienie nowej pozycji kolorem + „Nowe” (jest w panelu, brak w nagłówku)
- [ ] Link do odpowiedniej operacji (brak)
- [ ] Stan zachowany po odświeżeniu/na drugim urządzeniu (serwer: tak)

### UP-07 Zarządzanie kartami — PARTIAL
- [x] Limity POS i ATM, flagi online/zagraniczne/ATM, frozen vs active
- [x] Egzekwowanie w payByCard (POS, online, foreign heuristic, frozen, limity POS)
- [x] Egzekwowanie w atmWithdraw (ATM, atmEnabled, limity ATM, PIN)
- [ ] Typ kanału przekazywany jawnie z kasy (kasa nie wysyła channel; domyślnie pos)
- [ ] Limit dzienny zależy od czasu bankowego (tak, dayKey)
- [ ] Odrzucony request nie zużywa limitu (tak)

## Pracownik i menedżer banku

### UP-09 Reklamacje — PARTIAL
- [x] Statusy submitted/in_review/awaiting_decision/accepted/rejected/refunded (typ ma refunded)
- [x] assign/recommend/decide, częściowy zwrot z kontrolą sumy (refundCardCommission oddzielny; decideComplaint ma refundAmount)
- [x] Powiadomienia i audyt (częściowo)
- [ ] Osobny status wykonania zwrotu (refund execution status) — brak w typie Complaint (refundedTotal i refundTxId, ale status „refunded” jest końcowy)
- [ ] Historia z różnych poziomów widoczności (UI: podstawowa)
- [ ] Pracownik nie przyznaje sam środków (serwer: decide wymaga manager)

### UP-10 Taryfy i opłaty — PARTIAL
- [x] Wersjonowana taryfa, opłaty przelew/bankomat/pakiet/wymiana, domyślnie 0
- [x] Opłata cykliczna idempotentna (processRecurringFees w runAutomation)
- [x] Brak środków → status skipped, bez debetu
- [ ] Pokaż koszt przed operacją (UI: pokazuje w wyciągu? transfer nie pokazuje opłaty przed)
- [ ] Data obowiązywania jawnie w UI (jest wersja)

### UP-11 Wirtualny bankomat — PARTIAL
- [x] atmWithdraw/atmDeposit, PIN na serwerze, stan gotówki, limity, opłata
- [x] UI panel w banku (AtmPanel)
- [x] Osobny widok /bankomat (route bank/src/app/bankomat) + dotykowe przyciski
- [ ] Wybór karty przez numer lub kod kreskowy (pole numeru; skaner brak)
- [ ] Pracownik zarządza zasileniem z sejfu (moveBankCash istnieje; UI podstawowe)
- [ ] Menedżer widzi rozliczenie

### UP-13 Kasa oddziałowa i sejf — PARTIAL
- [x] openTellerShift/closeTellerShift/approveTellerShift, moveBankCash
- [x] UI otwarcie/zamknięcie/różnica/zatwierdzenie
- [x] Transfer do/z sejfu lub ATM w UI (ShiftsPanel, menedżer)
- [ ] Blokada wypłaty przy braku gotówki w kasie (tellerCash sprawdza cashPoints branch)
- [ ] Zamknięcie z kwotą rzeczywistą i uzasadnieniem (note jest)

### UP-14 Obsługa klienta i kolejka — PARTIAL
- [x] ServiceTicket z numerem, kategorią, przypisaniem, statusem, historią
- [x] UI tworzenie, przypisanie, zmiana statusu
- [ ] Kolejka z filtrami (nowe/przypisane/w toku/oczekuje/rozwiązane) w UI
- [ ] Menedżer widzi wszystkie, pracownik tylko przypisane

### UP-15 Audyt — PARTIAL
- [x] AuditEntry dopisywany przez serwer (auditLog w widoku)
- [x] UI lista 100 wpisów
- [x] Filtry dat, aktora, typu, wyniku w UI (AuditPanel)
- [ ] Max 5000 wpisów (slice 200 w widoku; serwer push bez limitu)
- [ ] Audyt operacji istotnej spójny z operacją (częściowo)

### UP-16 Dashboard — PARTIAL
- [x] bankDashboard z gotówką, depozytami, kredytami, prowizjami, ticketami, reklamacjami
- [x] UI kafelki + „Stan na”
- [x] Definicje każdej metryki w UI (DashboardPanel)
- [ ] Zakres dat / przełączane rachunki/oddziały
- [ ] Wykresy i eksport
- [ ] Nie sumować różnych walut (już w groszach PLN)

## Integracja z KasaSklep

### UP-18 Saldo firmy w wypłatach — PARTIAL
- [x] companyBalance (bank) + UI panel
- [ ] Saldo w panelu wypłat kasy przed zleceniem i po (kasa UI)
- [ ] Komunikat błędu zamiast salda 0 (brak obsługi błędu w UI)
- [ ] Odświeżenie po zakończeniu

## Testy kodu
- [x] core.test.ts: 4 testy
- [x] new-features.test.ts: 5 testów
- [x] Testy przypadków brzegowych sekcji 5 (powiadomienia dedup, reklamacje sumy, gotówka ATM, zmiana kasjerska, przesunięcia własne, budżet) — edge-cases.test.ts (9)

## Uwagi
- Zasady: bez deploy, commity/push po każdej funkcji, dokumentacja aktualizowana.
- Praca funkcja po funkcji; statusy aktualizowane w tym pliku.
