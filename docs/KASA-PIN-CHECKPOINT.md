# Jeden PIN — przekazanie dalszych prac

## Gotowe

- Jeden PIN na `/sklep`, sesja serwerowa w `/kasa` i `/skaner`, osobny `/admin`. Wydawanie PIN-ów, role, zakres sklepu, blokada i unieważnienie sesji.
- Serwerowy POS z gotówką, zwrotami, punktami i użyciem istniejących promocji oraz kuponów. BankSawrk ma trwałą rezerwację paragonu, uzgodnienie po awarii i anulowanie rozstrzygane razem z obciążeniem. Tryb PIN korzysta z karty lub kodu bankowego.
- Zmiany, przerwy, nadgodziny, raporty z korektą, stawki i korekty płac. Wypłaty używają trwałych paczek z blokadą ponownego rozliczenia źródeł. Aktywacja wypłat wymaga uzgodnienia daty granicznej z właścicielem i wpisu w prywatnej tabeli `payout_cutovers`.
- Katalog i import produktów, panel klientów, prywatny automat, skrypty kopii i kontrolowanego przełączenia bez kasowania źródłowych danych. Produkcja zachowała dotychczasową wersję.

## Kolejność dalszej pracy

1. Przenieś administrację promocjami i kuponami, pełny import/eksport sklepu i pozostałe ścieżki legacy potrzebne właścicielowi. Zweryfikuj parytet paneli raportów, podatków i administracji sklepami. Stosuj wąskie polecenia POS i blokadę sklepu przy oczekującej płatności. Szczegóły w [KASA-JEDEN-PIN.md](KASA-JEDEN-PIN.md).
2. Przećwicz skoordynowane wdrożenie na izolowanym Supabase z prawdziwym PostgREST. Użyj kolejności migracji oraz nazw zmiennych z sekcji „Przełączenie obu aplikacji z zachowaniem danych” w runbooku. Podgląd ma używać oddzielnych baz.
3. Po akceptacji właściciela wstrzymaj zapisy i cron, uzgodnij płatności i wypłaty, zrób kopie obu stanów. Dla kasy zastosuj `supabase/kasa-pin-backup.sql`, `supabase/kasa-pin-restore-check.sql`, a następnie `supabase/kasa-pin-cutover.sql` dla tego samego `kasa.restore_batch`. Kopię banku i próbę odtwarzania opisuje [BANK-CUTOVER.md](BANK-CUTOVER.md). Uruchom zgodne wersje, wydaj nowe PIN-y przy istniejących ID i wykonaj smoke test. Przy awarii utrzymaj zamkniętą bramkę i wstrzymaj zapisy do uzgodnienia, bez ponownego otwierania grantów publicznych.

## Ostatnia weryfikacja

`npm test` dało 139 zaliczonych testów. Obie aplikacje przeszły typecheck i build. Po zbudowaniu banku `bash scripts/kasa-pin-local.sh <katalog_zależności>` uruchamia dwa serwery Next.js, PGlite z imitacją PostgREST i Chromium. Próba objęła role i sesje, prywatne granty, sprzedaż, zwrot, skaner, utratę odpowiedzi po obciążeniu, awarię zapisu paragonu, ponowienie wypłaty, korekty raportów, klientów oraz kopię i próbę odtworzenia 15 tabel. `scripts/bank-cutover-test.mjs` potwierdził odtworzenie syntetycznego dokumentu banku z saldem, historią i powiązaniem. Gotowość produkcyjna pozostaje niepotwierdzona do zakończenia powyższych kroków.
