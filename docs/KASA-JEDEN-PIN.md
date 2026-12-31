# Jeden PIN w kasie — plan i granice wdrożenia

Punkt startowy: 66cf4bd. Produkcyjna integracja banku działa z kodem operatora. Ten etap przygotowuje prywatną tożsamość pracownika, wydanie nowych PIN-ów i powiązanie jej z przekaźnikiem bankowym. Bez zmiany danych produkcyjnych.

## Inwentaryzacja

- /sklep używa starego hasła sklepu, następnie PinLogin sprawdza publiczny pinHash. /kasa i /skaner korzystają z tej samej klawiatury, a role i wyboru sklepu pilnuje przeglądarka. Identyfikatory z sessionStorage przydają się do wyboru widoku, ale nie potwierdzają tożsamości.
- /admin czyta publiczną tabelę admins i zarządza sklepami. Panel pracowników edytuje role, PIN i kody kart. Import oraz seed używają tych samych metod backendu. Stare hasła i skróty traktujemy jako ujawnione.
- SupabaseBackend z przeglądarki wykonuje CRUD dla katalogu, promocji, klientów, kuponów, paragonów, zwrotów, zmian, płac i ustawień. Samo przeniesienie tych wywołań do proxy pozostawiłoby możliwość podania cudzych ID i zmiany reguł rozliczeń.
- Skaner korzysta z osobnego połączenia Realtime oraz z lokalnego kanału dla trybu offline. Cron używa wspólnego interfejsu backendu. Bank potrzebuje odczytu staff, stores i receipts przez service_role.

## Kolejność zmian

1. Prywatny rejestr poświadczeń z rolą i sklepem, sesje odwoływane po zmianach i serwerowe limity. Jednorazowy bootstrap wskazanego właściciela. Wydanie PIN-ów bez zmiany ID. Roboczo ok. 1 etapu implementacji i testów.
2. Przenieść zarządzanie sklepem, administratorem, pracownikiem i role do serwera. Uprawnienia administracyjne oddzielić od tożsamości POS. Dodać odczyty per sklep i rola, bez zwracania pól poświadczeń. Przenosić operacje według przeznaczenia, np. sprzedaż wystawia serwer na podstawie katalogu, koszyka i aktywnej zmiany. Limity nadgodzin, premie/kary i uprawnienia zwrotu ponownie sprawdza serwer. Operacje łączące kilka tabel muszą być atomowe. Ok. 2–3 oddzielne etapy wdrożeniowe z testami regresji.
3. Sprawdzić osobno import/eksport, zakładanie sklepu, cron i kanały skanera oraz tryb lokalny bez dostępu do banku. Wymienić stare hasła, odciąć granty anon i authenticated dopiero po próbie wszystkich ścieżek na stagingu. Bank zachowuje wymagany grant SELECT. Ok. 1–2 etapy z testami na danych syntetycznych.

Przekaźnik w trybie jednego PIN-u sprawdza brak publicznych uprawnień do tabel źródłowych przed przekazaniem operacji do banku. Pozostawienie publicznego zapisu do paragonów, zmian lub płac umożliwiałoby wpływ na rozliczenia właściciela także po poprawnym logowaniu pracownika. Do tego czasu tryb jednego PIN-u służy do prób na izolowanych danych.

## Zapisany etap

Prywatny rejestr i sesje działają na izolowanej bazie. Ekran /kasa-dostep jest punktem testowym z odświeżaniem profilu, wylogowaniem i wydawaniem PIN-ów. Przy logowaniu identyfikatory sklepu i pracownika wskazują konto. Jedynym poświadczeniem pracownika jest PIN. To jeszcze nie zastępuje ekranów /sklep, /admin, /kasa i /skaner. Stare ekrany, import, eksport, automat i lokalna kasa działają według dotychczasowych zasad. W trybie jednego PIN-u stary kod bankowy nie jest akceptowany, a przepływy POS nadal wymagają etapu 2. Uprawnienia nagłówka transportowego, dane z przeglądarki i stare karty pracownika nie nadają roli bankowej.

### Izolowana konfiguracja

- KASA_BANK_AUTH_MODE=pin w serwerze i NEXT_PUBLIC_KASA_BANK_AUTH_MODE=pin podczas budowania podglądu. Produkcja pozostaje na istniejącym trybie, dopóki nie przejdzie pełnej migracji POS.
- KASA_ORIGIN jest dokładnym originem HTTPS projektu kasy bez ukośnika na końcu. Lokalna próba używa http://127.0.0.1:4310.
- KASA_SUPABASE_URL i KASA_SUPABASE_SERVICE_KEY wskazują wyłącznie izolowaną bazę podczas testów. Klucz serwisowy wyłącznie po stronie serwera. KASA_PIN_SECRET to niezależny losowy sekret co najmniej 32 znaków. Jego rotacja wymaga wydania nowych PIN-ów.
- KASA_BOOTSTRAP_OWNER_ID wskazuje istniejący identyfikator właściciela, a KASA_BOOTSTRAP_SECRET to losowy sekret co najmniej 32 znaków. Ustaw go przez chroniony mechanizm środowiskowy. W /kasa-dostep użyj sekcji pierwszego uruchomienia, ustaw nowy PIN, usuń sekret startowy z konfiguracji i odtwórz serwer z aktualną konfiguracją. Znacznik w bazie chroni przed ponownym użyciem.
- KASA_BANK_STORE_ID musi odpowiadać BANK_STORE_ID w banku. BANK_APP_URL wskazuje izolowany bank. Oba serwery zachowują dotychczasowy mechanizm wspólnego BANK_API_KEY i identyfikatory operacji. Sprzedawca może przyjąć płatność, menedżer i właściciel mogą również wykonać operacje rozliczeniowe. Podgląd jest odcięty od banku. Dostęp czeka na odebranie efektywnych praw publicznych do tabel źródłowych, także grantów kolumnowych.
- Sesja ma 8 godzin, przechowuje tylko losowy token w HttpOnly SameSite=Strict, a w bazie jedynie jego skrót. Usunięcie pracownika, zmiana roli, przypisania, starego PIN-u lub blokady sklepu unieważnia sesję. Nowy PIN właściciel wydaje po potwierdzeniu tożsamości. Zmiana roli jest osobnym etapem administracyjnym. Zwykłe wydanie PIN-u nie zatwierdza automatycznie zmienionej roli.
- Limit wynosi pięć prób na konto na 15 minut oraz 30 prób globalnie na minutę. Wspólny limit może czasowo blokować także poprawne logowania. Wskaźniki blokady, bootstrapu i prób pozostają po stronie bazy.

### Kopia i odzyskiwanie

Po wgraniu addytywnego kasa-pin.sql, w uzgodnionym oknie blokady zapisów użyj kasa-pin-backup.sql. Zachowaj numer backup_batch. Próba odtworzenia kasa-pin-restore-check.sql po ustawieniu kasa.restore_batch w tej samej sesji kopiuje wiersze do tabel tymczasowych. Sprawdza skrót i identyczność po odtworzeniu, raportuje tylko liczbę tabel. Dane zapisuj i porównuj w bazie. Kopia obejmuje dane źródłowe 15 tabel, w tym publiczne stare skróty. Rozdziel ją od dostępu serwerów i ogranicz dostęp do właściciela bazy. Prywatna warstwa PIN zachowuje istniejące ID, bez wgrywania seeda. Cofnięcie samego etapu polega na wyłączeniu trybu PIN i zachowaniu prywatnych tabel oraz kopii. Po odcięciu starych uprawnień powrót do produkcji wymaga zgodnej wersji serwera. W razie awarii pozostaw bramkę zamkniętą i uzgodnij późniejsze zapisy przed jakąkolwiek podmianą stanu.

### Weryfikacja

Uruchom testy w osobnym katalogu z pakietem @electric-sql/pglite 0.6.4. Skopiuj tam scripts/kasa-pin-test.mjs i uruchom z katalogu repozytorium. Test HTTP wymaga lokalnego builda kasy i uruchomienia serwera Next.js na porcie 4310 oraz testu scripts/kasa-pin-http-test.mjs z tego samego katalogu zależności. Ustaw zmienne według konfiguracji izolowanej oraz KASA_SUPABASE_URL i BANK_APP_URL na http://127.0.0.1:4311, właściciela na o, sklep na s i generowane wartości testowe dla kluczy. Test uruchamia PGlite, imitację HTTP PostgREST i atrapę docelowego banku na porcie 4311. Przed wdrożeniem potrzebna jest próba na izolowanym Supabase z prawdziwym PostgREST oraz pełną sprzedażą, wypłatą, zwrotem, skanerem i odtworzeniem danych kasy.

## Checkpoint następnego etapu

W buildzie z `NEXT_PUBLIC_KASA_BANK_AUTH_MODE=pin` istniejące adresy /sklep, /kasa i /skaner korzystają z tej samej sesji serwerowej. W /sklep logowanie używa identyfikatorów sklepu i pracownika oraz PIN-u. W /kasa działa ewidencja pracy. W /skaner działa kontrola sesji, parowanie i skanowanie pozostają niedostępne. /admin korzysta z oddzielnego dostępu systemowego, nigdy z PIN-u pracownika. Build bez tego przełącznika zachowuje dotychczasowe ekrany.

Na stagingu zastosuj `kasa-pin.sql`, potem `kasa-pin-management.sql` i `kasa-pin-work.sql`. Dla /admin dodaj niezależny losowy `KASA_SYSTEM_ADMIN_SECRET` o co najmniej 32 znakach. Usuwanie ciasteczka wylogowuje przeglądarkę. Rotacja sekretu unieważnia wszystkie podpisane ciasteczka administratora. Do prób wyłącz prawa anon i authenticated wyłącznie na syntetycznych tabelach. Produkcyjny backend legacy wciąż potrzebuje swoich uprawnień.

Gotowe w tym etapie:

- Właściciel ustawia profil sklepu i tworzy lub edytuje pracowników w swoim sklepie. Zmiana roli, PIN-u lub stanu unieważnia sesje. Ewidencja pracownika pozostaje pod tym samym ID. Administrator systemu widzi listę sklepów i może je blokować oraz odblokować. Tworzenie sklepów, import i pozostałe ustawienia administratora pozostają w trybie legacy.
- Otwarcie zmiany, rozpoczęcie i koniec pracy, przerwa oraz powrót. Reguły pracy są wspólne z dotychczasową kasą. Serwer bierze aktora, sklep i czas z sesji i zegara. Baza pod blokadą odrzuca zapis po zmianie odczytanego stanu. Odpowiedź udostępnia tylko status własnej osoby.
- Tryb PIN sprawdza rolę, sklep, publiczne granty i stan pracy przed dostępem do banku. Zapis przez przekaźnik wciąż jest zamknięty. Otwarcie grantów nie jest obejściem, a ich zamknięcie nie włącza przeliczania paragonów ani listy płac.

Minimalna dalsza ścieżka:

1. Zbudować serwerowy odczyt katalogu, klientów, kuponów i historii po sklepie oraz roli. Główny POS ma pobierać te dane pod istniejące widoki. Skonfigurować serwerowe tworzenie sklepów, import, automat i kontrolowane operacje na katalogu.
2. Przyjąć polecenie koszyka z identyfikatorami produktów i ilościami. Serwer liczy kwotę, rabaty, kupony, punkty i resztę z aktualnych danych. Rozliczenie gotówką, anulowanie i zwrot wymagają stałego identyfikatora operacji oraz transakcji obejmującej numer paragonu, wpisy księgowe i punkty. Dla banku przygotować prywatne zlecenie z kwotą policzoną przez serwer, idempotentnym obciążeniem i procedurą wznowienia po błędzie paragonu.
3. Zamknąć zmianę z raportem wyliczonym z zapisanych danych. Przenieść nadgodziny, stawki, kary, premie i zlecenia wypłat. Zlecenia wypłaty powinny zawierać kwoty policzone na serwerze dla potwierdzonego okresu.
4. Dodać kanał skanera związany z sesją sklepu i jednorazowym parowaniem. Sprawdzić wszystkie ścieżki z prawdziwym, izolowanym PostgREST, porównać kopię i przećwiczyć odtworzenie. Dopiero po przejściu tych testów uzgodnić wyłączenie publicznego dostępu na produkcji.

Przebiegi `scripts/kasa-pin-test.mjs` i `scripts/kasa-pin-http-test.mjs` obejmują kopię, konflikty zapisu, role, sesje i blokadę banku. Drugi uruchamia Chromium i wymaga dodatkowo playwright-core oraz @sparticuz/chromium w tymczasowym katalogu zależności, builda PIN i testowego KASA_SYSTEM_ADMIN_SECRET. HTTP nadal imituje PostgREST i bank. Próby nie sprawdzają rozliczenia sprzedaży w trybie PIN.

## Checkpoint sprzedaży i skanera

Po migracjach PIN, management i work zastosuj na stagingu `kasa-pin-sale.sql` i `kasa-pin-scanner.sql`. Tryb PIN na /kasa korzysta z serwerowego katalogu, cen, rabatów zapisanych w sklepie, aktywnych promocji, numeru karty klienta, kuponów i punktów. Nowy ekran sprzedaży zachowuje istniejące okna płatności i wydruku. Nie ma jeszcze całego układu POS i wszystkich opcji legacy. Wspiera gotówkę, symulację terminala, anulowanie otwartego koszyka i zwrot wybranych pozycji z widocznego paragonu. Ostatnie 50 paragonów sprzedawcy obejmuje tylko jego własne paragony. Menedżer i właściciel widzą paragony sklepu przy aktywnych uprawnieniach do sprzedaży.

Płatności i zwroty zapisują paragon, licznik, stan punktów i kuponu oraz rejestr ponowień atomowo w bazie. Obie operacje oraz zamykanie zmiany używają blokady sklepu. Zmiana danych źródłowych kończy się konfliktem. Po niejednoznacznej odpowiedzi ponów polecenie w otwartym oknie. Po zamknięciu strony sprawdź historię przed przyjęciem kolejnej płatności. Kwota z przeglądarki służy do wykrycia zmiany ceny. Serwer oblicza końcową kwotę i odrzuca różnicę.

Na /skaner zaloguj tę samą osobę w drugiej sesji i podaj kod z kasy. Serwer wiąże parę ze sklepem, osobą i sesjami. Parowanie wygasa po 30 minutach. Jedno połączenie przechowuje do 300 skanów. Test obejmuje przesłanie i odczyt kodu oraz powtórkę wiadomości. Fizyczna kamera wymaga osobnej próby. Raport przy zamknięciu zmiany jest liczony z paragonów, zwrotów i kuponów od otwarcia zmiany.

Pozostają płatność przez bank z serwerowym zleceniem i rekoncyliacją zapisu, zamknięcie całej ścieżki płac i raportów, przygotowanie katalogu oraz klientów i promocji do zarządzania przez serwer, rzeczywiste ścieżki cron/import/eksport i pełne odtworzenie układu POS. Nadal obowiązuje blokada danych publicznych oraz blokada zapisu do banku w trybie PIN. Checkpoint nie nadaje się do przełączenia produkcji. Weryfikacja trwa na lokalnym PGlite z imitacją PostgREST oraz w Chromium.

W planowaniu rollbacku uwzględnij również nowy rejestr operacji `kasa_private.pos_operations`. Przed jego ewentualnym odtworzeniem porównaj identyfikatory operacji i późniejsze zapisy. Samo cofnięcie wersji aplikacji nie powinno wycofywać przyjętych płatności ani zwrotów.

Po `kasa-pin-sale.sql` zastosuj też `kasa-pin-pay.sql`. W trybie PIN właściciel i pracujący menedżer widzą zestawienie płac policzone z zatwierdzonych lub oddanych raportów oraz premii i kar. Odpowiedź menedżera obejmuje jego własny wiersz i sprzedawców, bez opisów korekt. Właściciel może zatwierdzić albo odrzucić raport. Oddanie raportu w tym etapie obsługuje notatkę. Edycja godzin i zarządzanie nadgodzinami, stawkami oraz pozycjami płac nadal czekają na migrację. Zlecenia przelewów pozostają zablokowane w trybie PIN.

Migrację `kasa-pin-overtime.sql` uruchom po pay. W trybie PIN działa rezerwacja wspólnej puli przez właściciela lub pracującego menedżera, odwołanie zlecenia i decyzja pracownika o własnym zleceniu. Reguła automatycznego przyjęcia po 24 godzinach jest liczona przy odczycie, jak w istniejącej funkcji kasy. Ponowienie używa tego samego identyfikatora operacji. Zapis po zmianie puli lub stanu pracy wymaga ponownego przeliczenia.

Kolejność dla izolowanej bazy z tabelami źródłowymi: `kasa-pin.sql`, `kasa-pin-management.sql`, `kasa-pin-work.sql`, `kasa-pin-sale.sql`, `kasa-pin-scanner.sql`, `kasa-pin-pay.sql`, `kasa-pin-overtime.sql`. Przeprowadź kopię i odtworzenie przed odcięciem zapisów i testami. Próby produkcyjnego przełączenia pozostają wstrzymane. Najbliższy etap powinien połączyć serwerowy koszyk z bankiem przez trwałe zlecenie. Zapisz identyfikator i kwotę wyliczoną przez serwer przed obciążeniem, utrzymaj stan zlecenia przy utracie odpowiedzi i zapewnij dokończenie paragonu lub uzgodnienie według tego samego identyfikatora. Nie otwieraj przekaźnika na kwoty z przeglądarki. Po tym etapie pozostają zlecenia wypłat, edycja płac, korekty raportów, zarządzanie katalogiem i promocjami, serwerowy automat, import/eksport i przywrócenie pozostałych widoków POS w trybie PIN.

### Katalog i harmonogram

Do kolejności migracji po nadgodzinach dodaj `kasa-pin-catalog.sql` i `kasa-pin-cron.sql`. Dotychczasowy panel produktów korzysta z zawężonych poleceń serwera dla pracującego menedżera i właściciela. Import/eksport obejmuje plik JSON produktów. Import do istniejących kategorii jest atomowy i ograniczony do 200 wierszy na paczkę. Pełny import/eksport sklepu, zarządzanie promocjami i kuponami oraz obsługa klientów pozostają kolejnymi etapami. Użycie wcześniej zapisanych promocji i kuponów podczas zakupu działa już serwerowo.

W trybie PIN cron wymaga oddzielnego `CRON_SECRET` o długości co najmniej 32 znaków. Serwer przejmuje istniejące ustawienia automatu i używa wspólnej logiki naliczania kuponów. Zapis jest warunkowy pod blokadą sklepu, więc równoległa sprzedaż lub drugi przebieg mogą wymagać ponowienia. Odpowiedź pokazuje wyłącznie liczniki. Legacy pozostaje dostępne podczas przełączenia.

Powtarzalny pełny test tej części uruchamia `bash scripts/kasa-pin-local.sh <katalog-z-zależnościami-testowymi>`. Runner wymaga PGlite 0.6.4, playwright-core i @sparticuz/chromium, używa loopback i syntetycznych kluczy, sprawdza odtworzenie, buduje kasę i uruchamia test HTTP/Chromium. Działanie zweryfikowano na syntetycznym Postgresie w PGlite, z imitacją PostgREST i atrapą banku. Produkcyjnych zmiennych nie należy podłączać. Przed wdrożeniem pozostaje konieczny przebieg z prawdziwym izolowanym PostgREST i oboma serwerami po ukończeniu płatności i wypłat.

### Płatności BankSawrk na stagingu

Po aktualizacji `kasa-pin.sql`, `kasa-pin-work.sql`, `kasa-pin-sale.sql` i `kasa-pin-cron.sql` zastosuj `kasa-pin-bank-checkout.sql`. Uruchom wersję banku obsługującą `/api/kasa/checkout` przed kasą w trybie PIN. Połącz oba wdrożenia z bazami stagingowymi. `KASA_BANK_STORE_ID` i `BANK_STORE_ID` muszą wskazywać ten sam sklep, a serwery muszą mieć wspólny losowy `BANK_API_KEY`. `BANK_APP_URL` wskazuje bank stagingowy. W produkcyjnym przełączeniu istniejące identyfikatory sklepów oraz stan banku muszą pozostać spójne.

Paragon i kwota są wyliczane i rezerwowane przez kasę przed wysłaniem poświadczeń płatności do banku. Bramka `kasa_pin_ready()` obowiązuje przy rezerwacji i rozliczeniu. Sprzedawca może zlecić obciążenie za własną rezerwację, gdy jego sesja i stan pracy na to pozwalają. Kierownik i właściciel mogą uzgodnić rezerwację swojego sklepu. Trwały, wspólny identyfikator wiąże paragon z wpisem w banku. Historia paragonów zachowuje dotychczasowy format. PIN, numer karty i kod płatności nie trafiają do dziennika rezerwacji. Tryb PIN udostępnia kartę BankSawrk lub kod banku oraz gotówkę.

Przy utracie odpowiedzi odświeżenie może dokończyć paragon na podstawie statusu banku. Przycisk sprawdzenia płatności służy również do odzyskania oczekującego zlecenia na innym urządzeniu. Anulowanie zamyka zlecenie w banku, jeśli obciążenie jeszcze nie zostało zapisane. Jeżeli bank zdążył obciążyć konto, kasa kończy zapis paragonu. Na czas niepewności sklep ma jedną rezerwację. Kolejne paragony, zwroty, zamknięcie zmiany i automat kuponów czekają na uzgodnienie. Nie odtwarzaj starszej kopii bazy kasy ani banku przy oczekujących płatnościach. Przed zmianą wersji lub uprawnień wstrzymaj zakupy, uzgodnij wszystkie rezerwacje, sprawdź zgodność identyfikatorów i kwot z bankiem oraz wykonaj spójne kopie obu stanów. Po uruchomieniu wykonaj małą płatność, ponów odczyt statusu i potwierdź jeden paragon oraz jedną parę wpisów księgowych.

`scripts/kasa-pin-local.sh` wymaga wcześniej zbudowanego banku. Test uruchamia obie aplikacje na loopback, izolowany PGlite i imitację HTTP PostgREST. Sprawdza rzeczywistą płatność BankSawrk, utratę odpowiedzi po obciążeniu, awarię zapisu paragonu, równoległe uzgodnienie oraz odświeżenie strony kasy.

### Korekty ewidencji i płac

Zaktualizuj `kasa-pin-pay.sql` na stagingu. Raporty w szkicu lub po odrzuceniu przyjmują korektę godzin zwykłych i nadgodzin istniejących wierszy. Zmiana wymaga zgodnej wersji raportu i ponownego oddania go do decyzji właściciela. Właściciel ma edycję stawek obu ról oraz premii, dodatków i kar. Wycofane korekty trafiają do prywatnego archiwum zamiast znikać bez śladu. Menedżer nadal otrzymuje tylko dozwolone sumy płacowe bez listy korekt.

### Zlecenia wypłat BankSawrk

Zastosuj `kasa-pin-payout.sql` i uruchom nową wersję banku. Uzgodnij historyczne wypłaty poza aplikacją przed ustawieniem `kasa_private.payout_cutovers.payroll_after` dla sklepu. Wpisu dokonuje właściciel bazy. Stare zlecenia z etykietą okresu mogą nie wyznaczać konkretnych dni. Granica musi wypadać po wszystkich rozliczonych źródłach. Ewentualne starsze zaległości trzeba uzgodnić oddzielnie. Przy braku potwierdzonej daty pozostaw tabelę pustą. Dostęp do pozostałych funkcji kasy działa niezależnie od tej decyzji.

Kasa oblicza i pokazuje paczkę z raportów i korekt z zachowaniem widoczności płac dla właściciela i pracującego menedżera. Potwierdzenie rezerwuje źródła i zamraża kwoty w bazie. W razie awarii wróć do oczekującej paczki i użyj przycisku wysłania lub uzgodnienia tej samej paczki. Bank wykonuje ją najwyżej raz. Źródła pozycji opłaconych pozostają rozliczone również dla nakładających się zakresów. Źródła pozycji niewypłaconych wracają do bieżących obliczeń. Kwoty sprzed granicy pozostają w historii, a późniejsze korekty dotyczące już rozliczonych godzin wymagają osobnej korekty płac.

## Przełączenie obu aplikacji z zachowaniem danych

1. Na izolowanym Supabase z prawdziwym PostgREST odtwórz schemat i syntetyczne dane ze starymi identyfikatorami, historią i saldami. Zastosuj kolejno `kasa-pin.sql`, `kasa-pin-management.sql`, `kasa-pin-work.sql`, `kasa-pin-sale.sql`, `kasa-pin-scanner.sql`, `kasa-pin-pay.sql`, `kasa-pin-overtime.sql`, `kasa-pin-catalog.sql`, `kasa-pin-cron.sql`, `kasa-pin-bank-checkout.sql` i `kasa-pin-payout.sql`. Bank musi już mieć prywatny `bank_records`. Przećwicz pozostałe kroki i weryfikację na tym środowisku.
2. Przygotuj oba buildy na konkretnej, zweryfikowanej rewizji. Dla kasy ustaw `KASA_BANK_AUTH_MODE=pin` i `NEXT_PUBLIC_KASA_BANK_AUTH_MODE=pin`, `KASA_ORIGIN`, `KASA_SUPABASE_URL`, `KASA_SUPABASE_SERVICE_KEY`, `KASA_PIN_SECRET`, `KASA_SYSTEM_ADMIN_SECRET`, identyfikatory i sekret bootstrapu z sekcji konfiguracji, `BANK_APP_URL`, `KASA_BANK_STORE_ID`, `BANK_API_KEY` i `CRON_SECRET`. Bank zachowuje dotychczasowe sekrety i ustawienia serwerowe, a `BANK_STORE_ID` oraz wspólny klucz muszą odpowiadać kasie. Dla preview ustaw odrębne bazy i adres banku. Nowe i istniejące sekrety obsłuż przez chronioną konfigurację.
3. Z właścicielem ustal okno serwisowe i ścieżkę powrotu do zgodnej wersji PIN. Zatrzymaj zapisy, także cron i operacje bankowe sklepu. Uzgodnij otwarte zmiany, płatności i wypłaty. Wykonaj kopie kasy i banku w bazie. Dla kasy uruchom `kasa-pin-backup.sql`, następnie `SET kasa.restore_batch = '<numer kopii>'` i `kasa-pin-restore-check.sql` w tej samej sesji. Dla banku zastosuj procedurę z [BANK-CUTOVER.md](BANK-CUTOVER.md). Zapisz numery kopii i wyniki kontroli, bez zwracania zawartości wierszy.
4. Gdy ruch nadal jest wstrzymany, przygotuj wskazane wersje obu aplikacji. Uruchom `kasa-pin-cutover.sql` na połączeniu z tym samym `kasa.restore_batch`. Skrypt blokuje tabele na czas sprawdzenia, porównuje ich zawartość z kopią, odmawia przy oczekujących transakcjach i odbiera granty publiczne na tabelach oraz kolumnach. Wymagany wynik to `cutover_ready = true`. Zastosuj przyznane w skrypcie wąskie uprawnienia serwerowe. Wyjaśnij i usuń rozbieżność przed ponowieniem, gdy skrypt przerwie transakcję.
5. Zaloguj właściciela nowym PIN-em zgodnie z procedurą bootstrapu. Użyj chronionego kanału do wydania pracownikom nowych PIN-ów przy tych samych ID. Usuń sekret bootstrapu z konfiguracji po użyciu. Sprawdź, że stary PIN nie otwiera sesji. Wykonaj próbę z autoryzowaną sesją kasjera, menedżera i właściciela oraz odmowę dla innego sklepu i anonimowej roli. Potwierdź jeden paragon i jedno obciążenie po ponownym odczycie. Wypłaty odblokuj po uzgodnieniu granicy historycznej.
6. Jeśli smoke test zawiedzie, wstrzymaj ruch, zachowaj odebrane granty i przełącz aplikację na zgodną, sprawdzoną wersję PIN. Gdy takiej wersji brak, pozostaw przerwę serwisową do naprawy. Kopia służy do porównania i kontrolowanego odzyskania. Przed ewentualnym odzyskaniem produkcji uzgodnij późniejsze operacje w obu aplikacjach pod tymi samymi identyfikatorami, żeby nie cofnąć rozliczonych transakcji. Sam skrypt odtworzenia w tym repo sprawdza dane na tabelach tymczasowych.

Sprawdzono lokalnie oba serwery Next.js, izolowany PostgreSQL w PGlite, imitację transportu PostgREST, rzeczywiste płatności i wypłaty BankSawrk oraz odświeżenie kasy w Chromium. Pełna próba z prawdziwym PostgREST pozostaje etapem stagingowym. Zarządzanie klientami, promocjami i kuponami oraz pełny import/eksport sklepu pozostają w trybie legacy. Właściciel musi uwzględnić te braki przed decyzją o przełączeniu. Publiczne granty pozostają zamknięte po przełączeniu.
