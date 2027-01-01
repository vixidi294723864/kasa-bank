# KasaSklep + BankSawrk – projekt

> **Aktualizacja bezpieczeństwa na gałęzi** — właściciel wybrał zachowanie i migrację wszystkich danych, również dawnych wpisów demo. Bieżący kod banku korzysta z sesji serwerowej i prywatnej konfiguracji. Wcześniejsze opisy dostępu anon, logowania administratora, kluczy publicznych banku i resetu dotyczą starszego kodu. Obowiązuje [procedura przełączenia](docs/BANK-CUTOVER.md). Zmiany wymagają weryfikacji na stagingu i zgody przed produkcją.


Dwie aplikacje do nauki i zabawy, w jednym repozytorium, na jednej bazie Supabase (projekt **Kasa2**):

| Aplikacja | Adres produkcji | Folder | Vercel (projekt) |
| --- | --- | --- | --- |
| KasaSklep – symulator kasy sklepowej | https://kasasklep.vercel.app (skaner: `/skaner`) | katalog główny repo (`src/`) | `kasasklep` |
| BankSawrk – symulator banku | https://banksawrk.vercel.app | `bank/` | `banksawrk` |

Kasa i bank są połączone: kasa płaci kartą/kodem przez bank, zleca wypłaty pracowników i płaci podatki z konta firmowego sklepu (szczegóły niżej).

## Technologia

- Next.js 16.5 (App Router, Turbopack), React 19, TypeScript (strict), Tailwind CSS 4.
- Ikony: `lucide-react`. Kasa dodatkowo: `@supabase/supabase-js`, `@zxing/browser` (skaner), `docx` (raporty), `vitest` + `playwright` (testy, deweloperskie).
- Bank nie ma własnych bibliotek poza Next/React/Tailwind/lucide – z Supabase łączy się przez `fetch` (PostgREST).
- Baza: Supabase **Kasa2**, URL `https://abusaimjedrkcxfcocuq.supabase.co`. Klucz publikowalny (publiczny, w kodzie): `sb_publishable_3u-nqrSyp5anOkjbMcKD4g_f6MQ_nK4` (w `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
- Token Management API Supabase (do migracji SQL) **nigdy nie trafia do repo** – używany tylko ręcznie.
- Stan banku jest jednym dokumentem JSON w tabeli `bank_records` (id `demo`). Kasa trzyma dane w swoich tabelach (patrz niżej).

## Struktura folderów

```
/                         aplikacja kasa (Next.js)
  src/app/                strony: / (wybór), /kasa (panel POS), /sklep, /skaner, /admin, /api/bank/[...path] (przekaźnik do banku), /api/cron/automation
  src/components/pos/     panel kasy: PosApp, SaleTab, SaleModals2 (płatność), panele w panels/ (Historia, Zwroty, Produkty, Promocje, AutoPromocje, Kupony, Klienci, Pracownicy, Zmiana, Place, Wyplaty, Raporty, Karty, Podatki, Ustawienia)
  src/lib/                logika kasy: types, backend (Supabase / lokalny), work (praca, płace, nadgodziny), work-actions, promotions, coupons, cart, reports, permissions, seed, bank-integration, ...
  src/lib/__tests__/      testy vitest (deweloperskie; nie uruchamiane w szybkich rundach)
  supabase/schema.sql     schemat i dane kasy (tabele, RLS, GRANT)
  supabase/bank.sql       tabela banku: bank_records + RLS + GRANT
  supabase/seed.sql       dane demo kasy
  scripts/                skrypty pomocnicze (seed Supabase, generowanie produktów, zdjęcia, e2e)
  docs/ZDJECIA.md         źródła zdjęć produktów
  bank/                   osobna aplikacja bank (Next.js 16 + TS + Tailwind 4), własny package.json i deploy
    src/app/              / (cały bank), /api/kasa/[action] (API dla kasy: ping, pay, payouts, taxes)
    src/components/       BankApp (logowanie, nagłówek), ClientView, TellerView, ManagerView, ui, parts (kod kreskowy)
    src/lib/              bank.ts (typy + cała logika), seed.ts (dane demo), db.ts (Supabase REST), format.ts
  PROJECT.md              ten plik
  PLAN.md                 plan pracy i stan projektu
```

## Baza danych (Supabase Kasa2)

Tabele kasy (bez zmian): `admins`, `stores` (`store_demo`), `staff`, `categories`, `products`, `discounts`, `promotions`, `customers`, `coupons`, `app_settings`, `receipts`, `refunds`, `shifts`, `pay_rates`, `pay_bonuses`.
- Ustawienia pracy, pula nadgodzin, zlecenia nadgodzin i część konfiguracji są w `app_settings` (JSON).
- `receipts`: paragony (m.in. `total`, `payment`, `created_at`) – bank czyta je tylko do wyliczenia VAT.
- Wszystkie tabele mają RLS z polityką `kasasklep_anon_all` i GRANT dla `anon, authenticated` (klucz publikowalny).

Tabele banku (prefiks `bank_`): `bank_records` (`id text primary key`, `data jsonb`, `updated_at`). Jeden wiersz `demo` = cały stan banku (klienci, pracownicy, konta, karty, transakcje, kody, lokaty, kredyty, podatki, wypłaty, powiązania z pracownikami sklepu, zlecenia wypłat z kasy).

## BankSawrk – implementacja i status

Produkcja `https://banksawrk.vercel.app` pozostała na wcześniejszej wersji opisanej w tabeli danych demo poniżej. Nowy interfejs jest wyłącznie na `iris/bank-ui-completion` i nie został wdrożony. Nowa wersja nie tworzy już seeda demo przy pustym stanie, ma logowanie administratora, klienta, firmy, pracownika i menedżera; ekran startowy administratora ma login `admin`, hasło `bank123`. Przed jakimkolwiek udostępnieniem należy ustalić politykę konta administratora i dostępów.

Nowe widoki udostępniają zarządzanie klientami, rachunkami i kartami, zlecenia, faktury, ocenę wniosków, zmianę stopy przez menedżera, trzy tryby wcześniejszej spłaty i symulowany zegar. Właściciel sklepu ma widok osobistego rachunku i rachunku sklepu. Rachunek operacyjny banku jest osobny. Lista pozostałych mechanik powyżej opisuje możliwości starej wersji produkcyjnej i rdzenia. Nowy UI i pełna zgodność każdego przepływu zostały sprawdzone tylko lokalnie w syntetycznym środowisku. Szczegóły w PLAN.md.

Konfiguracja banku wymaga jawnych `NEXT_PUBLIC_SUPABASE_URL` oraz `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Brak wartości nie uruchamia automatycznie połączenia z produkcją. Przy testach lokalnych ustawiaj URL do mocka na loopback, klucz testowy i `BANK_API_KEY` testowy. Kasa używa `BANK_APP_URL` oraz `BANK_API_KEY` po stronie serwera. Nie przekazuj sekretu do przeglądarki ani repozytorium.

Zapis banku nadal przechowuje jeden dokument JSON `bank_records.id='demo'`. Nowy zapis stosuje warunkowy PATCH po `updated_at`; konflikt zwraca HTTP 409 i UI ładuje nowszy stan. To ogranicza nadpisywanie przez równoczesne zgodne wersje aplikacji, lecz nie weryfikuje tożsamości ani uprawnień.

**Ograniczenie dostępu:** aktualny `supabase/bank.sql` nadal przyznaje rolom `anon` i `authenticated` pełny CRUD do całej tabeli bankowej. UI przeglądarkowy używa klucza anon. Proxy kasy ma wspólny klucz techniczny, ale nie sprawdza sesji ani roli osoby wywołującej. Nie używaj tej konfiguracji do prawdziwych klientów. Wdrożenie z prawdziwymi danymi wymaga auth, kontroli roli i właściciela, RLS, serwerowego dostępu do danych i idempotencji. Bezpieczny plan przejścia starego stanu jest w PLAN.md. Nie resetuj ani nie usuwaj dokumentu w celu migracji.

## Kasa – mechaniki

Role (logowanie PIN-em na `/kasa`, wybór sklepu): **właściciel** (PIN demo 0000) – wszystko; **menedżer** (1111) – panel zależny od pracy na zmianie; **sprzedawca/kasjer** (2222) – sprzedaż, zmiana, własne paragony, kasa zablokowana bez otwartej zmiany; **podgląd** (3333) – tylko raporty.
- **Blokada panelu**: menedżer bez aktywnej pracy (brak „Start pracy”, przerwa, po „Koniec pracy”, brak zmiany) ma zablokowany cały panel z komunikatem i przyciskiem przejścia do „Zmiana”. Kasjer ma blokadę tylko kasy. Właściciel zawsze może wszystko.
- **Karty lojalnościowe klientów**: karta z kodem kreskowym, punkty (1 pkt = 1 zł), rabat punktami przy zakupie, naliczanie punktów (% w ustawieniach), skaner kodów na telefonie (`/skaner`).
- **Promocje**: ręczne (na artykuł, na zakupy koszyka, z kartą lojalnościową) i **auto promocje** (automatyczne, z terminem i limitem użyć, także systemowe; ustawienia + statystyki + cron `/api/cron/automation`). Menedżer widzi auto promocje i kupony tylko do podglądu; edycja tylko właściciel.
- **Kupony** lojalnościowe: przydział, użycie przy kasie, terminy.
- **Sprzedaż**: koszyk, rabaty, płatność kartą (symulacja terminala) lub gotówką (reszta), płatność przez BankSawrk (karta bankowa albo kod 6-cyfrowy), paragon (podgląd, wydruk), historia paragonów.
- **Zwroty**: zwrot pozycji z paragonu na kartę klienta (punkty) albo gotówką z kasy.
- **Klienci**: program lojalnościowy (karty, punkty, saldo).
- **Pracownicy**: lista, role, PIN-y, karty pracowników.
- **Zmiana, praca i płace**: otwieranie/zamykanie zmiany, start/koniec pracy, przerwy (limity liczby i czasu przerw), dzienny limit godzin, rozliczenie czasu, nadgodziny z mnożnikiem, **wspólna tygodniowa pula nadgodzin** (domyślnie 10 h, tydzień od poniedziałku, godziny zamiast minut), zlecanie nadgodzin przez menedżera (tylko gdy pracuje) lub właściciela, statusy zleceń (oczekujące, zaakceptowane, zaakceptowane automatycznie po 24 h, odrzucone), akceptacja/odrzucenie przez pracownika, rezerwacja puli przez oczekujące.
- **Płace** (właściciel): stawki ról (kasjer, menedżer), premie, dodatki i kary finansowe. **Premia i dodatek są dodawane do wypłaty, kara jest odejmowana** (kary zapisane jako `kind: "penalty"` kwotą dodatnią, liczone jako minus). Stawki indywidualne, historia.
- **Wypłaty**: tabela osób (stawka, godziny zwykłe, nadgodziny, suma premii/dodatków/kar netto, wypłata), okresy (od początku, miesiąc, poprzedni miesiąc, tydzień, dzień, zakres dat), wspólna pula nadgodzin tygodnia, **zlecanie wypłat do BankSawrk** (przycisk „Zleć wypłaty”, statusy zleceń z banku).
- **Raporty**: sprzedaż, gotówka w kasie, podatki, raport zmiany, eksport (docx), statystyki automatów.
- **Ustawienia sklepu** (właściciel): dane sklepu, szerokość papieru, itd.
- **Podatki** (właściciel, menedżer): VAT z paragonów (23% wliczone w cenę) + PIT i ZUS (kwoty demo), statystyki, „Zapłać” i „Zapłać wszystkie” – przelew z konta firmowego sklepu na konto Urzędu Skarbowego w banku; status widoczny w banku.
- **Płatność przez BankSawrk** w oknie płatności: karta bankowa (16-cyfrowy numer albo 13-cyfrowy kod kreskowy karty) lub 6-cyfrowy kod z banku, PIN (karta: od 50 zł; kod: zawsze). Bank sprawdza kartę/kod, saldo, limity dzienne i pojedynczej płatności. Po potwierdzeniu kwota schodzi z konta klienta na konto firmowe sklepu z tytułem „Zakup w sklepie”; kasa kończy paragon jak przy karcie.

## Bank – mechaniki

Role: **klient** (e-mail + hasło albo PIN demo), **pracownik banku** (PIN), **menedżer** (PIN). Konto pracownika/menedżera nie ma pieniędzy – służy do obsługi banku i wypłat wynagrodzeń pracowników banku.
- **Konta**: osobiste albo firmowe; numer 26 cyfr, saldo, historia. Konto firmowe sklepu jest jedno (`…0505`) i różni się od kont klientów. Jest też rachunek operacyjny banku i konto Urzędu Skarbowego.
- **Karty**: numer 16 cyfr, unikalny 13-cyfrowy kod kreskowy (EAN-13) do wydruku, PIN 4 cyfry, limity (pojedyncza płatność, dzienna), aktywna/zablokowana (klient lub pracownik).
- **Przelewy**: natychmiastowe między kontami w banku, numer konta odbiorcy, kwota, tytuł, historia po obu stronach.
- **Płatność kodem ala BLIK**: 6-cyfrowy kod jednorazowy, ważny 10 minut, generowany przez klienta w banku na kwotę, potwierdzenie PIN-em klienta (terminal pracownika albo okno płatności kasy).
- **Lokaty**: kwota (min. 100 zł), oprocentowanie z tabeli (3/6/12/24 mies. = 4/5/6,5/7%), odsetki naliczane dziennie, zamknięcie po terminie z pełnymi odsetkami, zerwanie: kapitał + połowa naliczonych odsetek.
- **Kredyty, pożyczki, kredyt hipoteczny**: wniosek składa pracownik banku w imieniu klienta (klient, konto, rodzaj, kwota, miesiące, cel; oprocentowanie 9,5/8/6,5%), decyzja menedżera (zatwierdź albo odrzuć z uzasadnieniem), wypłata na konto, harmonogram rat annuitetowych, automatyczne obciążanie rat z konta w dniu terminu (brak środków = rata zaległa), wcześniejsza spłata (pozostały kapitał, bez przyszłych odsetek). Statystyki menedżera: liczba wniosków, wartość zatwierdzonych, zaległe raty, lokaty.
- **Wpłaty i wypłaty gotówkowe** w placówce: pracownik rejestruje na koncie klienta. Wypłaty wynagrodzeń pracowników banku: menedżer zleca przelew z rachunku operacyjnego banku na konto osobiste pracownika.
- **Podatki**: zakładka menedżera – VAT z paragonów kasy („Odczytaj paragony kasy i policz VAT”), PIT, ZUS; płatność z konta firmowego sklepu; podatki zapłacone z kasy widoczne na tej liście.
- **Zlecenia wypłat z kasy**: menedżer widzi zlecenia wysłane z kasy (status: wykonane / częściowo wykonane / nieudane, lista pracowników: wypłacono / brak konta w banku).

## Integracja kasa ↔ bank

- Bank udostępnia API: `/api/kasa/{ping|pay|payouts|taxes}` (GET/POST). Autoryzacja: klucz w nagłówku `x-bank-key` = zmienna środowiskowa `BANK_API_KEY` **ustawiona w Vercel dla obu projektów** (nie w repo).
- Kasa nie woła banku z przeglądarki: przeglądarka woła `/api/bank/<akcja>` w kasie, a trasa `src/app/api/bank/[...path]/route.ts` dokłada klucz (`BANK_API_KEY`) i przekazuje żądanie do `BANK_APP_URL` (domyślnie `https://banksawrk.vercel.app`).
- Akcje: `pay` (metoda `card` – numer lub kod kreskowy + PIN; `code` – kod 6 cyfr + PIN), `payouts` (lista pracowników sklepu z kwotami netto; bank przelewa z konta firmowego sklepu na konto osobiste pracownika z powiązania `kasaLinks`, brak konta = status `no_account`), `taxes` (płatność VAT/PIT/ZUS z konta firmowego sklepu na konto Urzędu Skarbowego; GET zwraca listę podatków i saldo sklepu).
- Powiązanie „pracownik sklepu → konto w banku”: `bank.ts` → `ensureBankExtras` (tworzy konta i klientów dla Kasi Wiśniewskiej `staff_seller` i Marka Nowaka `staff_manager`; Ola Wyrwij i Piotr Zieliński celowo nie mają konta, żeby testować „brak konta”). Konta pracowników sklepu mają numery `…1111` (Kasia) i `…1212` (Marek); PIN-y klientów 4567 / 5678, hasło `sklep123`.
- Konto firmowe sklepu: `12 1020 0001 0000 0000 0000 0505`. Konto Urzędu Skarbowego: `12 1020 0001 0000 0000 0000 1010`.

## Stan starej wersji produkcyjnej i dane demo

Kasa (`/kasa`, sklep demo): PIN-y – właściciel 0000 (Anna Kowalska), menedżer 1111 (Marek Nowak; drugi menedżer Ola Wyrwij), sprzedawca 2222 (Kasia Wiśniewska), podgląd 3333 (Piotr Zieliński). Produkty, promocje, kupony, klienci i pracownicy z seeda kasy.

Bank (`https://banksawrk.vercel.app`):
- Klienci (e-mail / hasło / PIN): Anna Nowak `anna@bank.pl` / `anna123` / 1234; Jan Kowalski `jan@bank.pl` / `jan123` / 2345; Maria Wiśniewska `maria@bank.pl` / `maria123` / 3456 (konto osobiste i firmowe „Firma Maria Usługi”); pracownicy sklepu: Kasia Wiśniewska `kasia@sklep.pl` / `sklep123` / 4567, Marek Nowak `marek@sklep.pl` / `sklep123` / 5678. PIN klienta potwierdza płatność kodem.
- Pracownicy banku (PIN): Marek Kasjer 1001, Ola Bankowa 1002, menedżer Ewa Kierownik 2002.
- Karty (PIN karty): Anna `5160 0000 1111 2222` / 4321, kod kreskowy `5901000000012`; Jan `5160 0000 3333 4444` / 5432, kod `5901000000029`; Maria `5160 0000 5555 6666` / 6543, kod `5901000000036`. Limity: Anna 1000 zł/transakcja, 3000 zł/dzień; Jan 500/2000; Maria 5000/10000.
- Konta: sklep `…0505`, Anna `…0101`, Jan `…0202`, Maria `…0303`, firma Marii `…0404`, bank (operacyjny) `…0606`, pracownicy banku `…0707` (Marek), `…0808` (Ola), `…0909` (Ewa), Kasia `…1111`, Marek Nowak `…1212`, Urząd Skarbowy `…1010`.
- Stan: kilka transakcji, lokata Jana 5000 zł / 12 mies. / 6,5% (otwarta 2 mies. temu), kredyt Anny 10 000 zł / 24 mies. / 8% (pierwsza rata zapłacona), wniosek hipoteczny Marii 300 000 zł oczekujący na decyzję, podatki VAT (liczony z paragonów), PIT i ZUS na bieżący miesiąc.

> **Uwaga (2026-12-31 15:20):** trwa przebudowa banku (bez demo, zegar banku, ocena zdolności, wcześniejsza spłata, konta firmowe, konta pracowników sklepu). Nowy rdzeń jest w repo, ale UI banku nie jest jeszcze przepisane i nowa wersja nie jest wdrożona – produkcja działa na wersji opisanej powyżej. Szczegóły: PLAN.md, sekcja „Stan na 2026-12-31 15:20”.
