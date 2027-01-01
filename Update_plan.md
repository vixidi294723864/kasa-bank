# Update_plan.md — BankSawrk: aktualizacja rozszerzająca
**Ustalenia:** 31.12.2026 • **Status:** implementacja rdzenia, funkcji serwerowych i UI na gałęzi `iris/update-core` (niewdrożone).  
**Zależność:** najpierw zakończyć bieżące prace nad bezpieczeństwem, kontrolą dostępu i migracją bez utraty danych. Nie mieszać tej aktualizacji z produkcyjnym przełączeniem. Zachować konta, salda, historię, powiązania, ustawienia i funkcjonalność KasaSklep. BankSawrk jest symulatorem edukacyjnym, nie prawdziwym bankiem; żadnych prawdziwych płatności, kart, połączeń z bankami ani płatnych API.

## 1. Uzgodniony zakres (18 funkcji)

### Bankowość klienta
**UP-02: Konta walutowe i kantor**
- PLN jako waluta bazowa; EUR, USD, GBP jako dodatkowe rachunki. Każdy rachunek ma jednoznaczną walutę, saldo i historię. Istniejące rachunki pozostają w PLN.
- Kursy są symulowane i zmieniają się automatycznie zgodnie z zegarem banku, nie z zegarem urządzenia. Deterministyczna tabela kursów dla dnia/godziny, dostępna dla wszystkich sesji, bez zewnętrznego API; cofnięcie czasu nie może przeliczać historycznych operacji.
- Przed wymianą pokaż kurs, kwotę źródłową, opłatę/spread (jeśli ustawiony w taryfie) i dokładną kwotę docelową. Zachowuj przypisany kurs i obie kwoty w historii. Wymiana nie może stworzyć ujemnego salda ani podwójnego księgowania.
- Kryterium: wymiana PLN → EUR i EUR → PLN, różne kwoty i dni, zaokrąglenia do najmniejszej jednostki waluty, brak środków, ponowienie żądania i spójna historia. Bez rzeczywistych notowań.

**UP-03: Wyciąg PDF i potwierdzenia**
- Wyciąg z wybranego rachunku za zakres dat lub miesiąc bankowy: saldo otwarcia/zamknięcia, lista księgowań, waluta, sumy wpływów i wydatków; potwierdzenie pojedynczej transakcji z identyfikatorem i statusem.
- Polski układ A4, czytelny numer strony oraz format dat/kwot. Przycisk pobrania PDF lub drukowania bez płatnej usługi. Dokument zawiera oznaczenie „Symulacja edukacyjna — dokument niefinansowy”.
- Dane ograniczone do właściciela rachunku lub uprawnionego pracownika w ramach obsługi; nigdy nie dołączać PIN-ów, haseł ani pełnych danych kart. Potwierdzenia generować z zapisanych danych, nie z bieżących kursów.

**UP-04: Analiza wydatków**
- Wykresy miesięczne, kategorie wydatków i wpływów, porównanie okresów i budżet na kategorię. Możliwość zmiany kategorii własnych transakcji bez zmiany księgowania.
- Domyślne kategorie m.in. zakupy, transport, rachunki, rozrywka, przelewy, inne. Nie liczyć przesunięć między własnymi rachunkami jako konsumpcji. Zwroty korygują właściwą kategorię. Rachunki w różnych walutach raportować oddzielnie lub przeliczać według jawnie wskazanego kursu.
- Kryterium: sumy wykresów są zgodne z historią, filtry i budżet nie zmieniają salda.

**UP-05: Odbiorcy i QR**
- Zapisani i ulubieni odbiorcy, szablon przelewu, szybkie wypełnienie formularza i QR z danymi przelewu w ramach symulatora.
- QR może zawierać numer rachunku, walutę, opcjonalną kwotę oraz tytuł, nie zawiera sekretów ani uprawnienia do wykonania przelewu. Skan tylko przygotowuje podgląd, użytkownik świadomie potwierdza.
- Zapobieganie pełnej kwocie z błędnego formatu, walucie niezgodnej, odbiorcy nieistniejącemu i samoczynnemu wykonaniu. Odbiorcy prywatni dla właściciela; nic nie jest wysyłane do prawdziwego banku.

**UP-06: Centrum powiadomień na stronie**
- Dzwoneczek w nagłówku i licznik nieprzeczytanych; wyraźnie wyróżniony nowy wpis. Po kliknięciu lista, oznacz jako przeczytane/oznacz wszystkie, link do odpowiedniej operacji. Zachowanie stanu po odświeżeniu i na drugim urządzeniu.
- Zdarzenia: transakcja, rata, lokata, płatność lub zwrot, reklamacja, niski stan salda, opłata, ważna decyzja banku. Generować raz na zdarzenie, wg czasu bankowego. Bez push systemowego, SMS, e-mail lub płatnych usług.

**UP-07: Zarządzanie kartami (wybrany podzbiór)**
- Osobno limity pojedynczej i dziennej płatności kartą oraz wypłaty w bankomacie. Przełączniki płatności internetowych i zagranicznych; czasowe zamrożenie i odblokowanie.
- Ustawienia są egzekwowane na serwerze przy każdej operacji; terminal/sklep/ATM przekazują typ transakcji. Jeśli typ nie jest znany, nie udawać, że ograniczenie jest egzekwowane.
- Nie implementować teraz kart jednorazowych. Istniejące karty i limity zachować, nowe pola z bezpiecznym domyślnym zachowaniem kompatybilnym z dotychczasową logiką. Limit dzienny zależy od czasu bankowego.

### Pracownik i menedżer banku
**UP-09: Reklamacje**
- Klient wybiera własną transakcję, kategorię przyczyny (np. niezgodność, zwrot nieotrzymany) i opis. Pracownik obsługuje sprawę, menedżer zatwierdza/odrzuca decyzję lub zwrot. Statusy: złożona, w analizie, oczekuje na decyzję, rozpatrzona pozytywnie/negatywnie; uzasadnienie, terminy i historia.
- Po zaakceptowaniu zwrotu użyj jednej skorelowanej operacji księgowej z odniesieniem do pierwotnej transakcji; nie przekracza wartości możliwej do zwrotu i nie dubluje już zrealizowanego zwrotu. Powiadomienia i audyt. Bez automatycznego zwrotu bez akceptacji.

**UP-10: Taryfy i opłaty**
- Menedżer konfiguruje pakiety kont, opłaty cykliczne, opłaty za kartę, przelewy i bankomat oraz prowizje. Jawne wartości/warunki, data obowiązywania i wersjonowanie. Domyślne opłaty 0 do świadomego włączenia.
- Pokaż koszt przed operacją; opłaty cykliczne realizuje zegar banku dokładnie raz za okres; nigdy nie zmieniać historii po zmianie taryfy. Brak salda: bez niezatwierdzonego debetu; odnotuj niepobraną opłatę i widoczny status.
- Wszystkie wartości to reguły symulatora, nie aktualne taryfy prawdziwych banków.

**UP-11: Wirtualny bankomat**
- Osobny responsywny widok, np. /bankomat, przystosowany do ekranu dotykowego. Wybór karty testowej przez numer lub kod kreskowy, weryfikacja PIN-u na serwerze, wypłata/wpłata w PLN z podglądem kosztu i potwierdzeniem. Bez prawdziwych kart i infrastruktury płatniczej.
- Stan gotówki bankomatu, limity, blokada karty, odrzucenie braku gotówki/środków. Pracownik zarządza zasileniem z sejfu, menedżer widzi rozliczenie.
- Fizyczny czytnik i hardware nie są wymagane. Wypłata zmniejsza jednocześnie stan bankomatu i saldo klienta, wpłata odwrotnie; weryfikacja powtórek i atomowości.

**UP-13: Kasa oddziałowa i sejf**
- Każdy kasjer banku ma rozliczaną kasę/zmianę. Otwarcie: saldo gotówki początkowej; wpłaty/wypłaty klientów, transfer do/z sejfu lub ATM; zamknięcie: wpis kwoty rzeczywistej, różnica i uzasadnienie.
- Menedżer widzi raporty, zatwierdza wyjątkowe operacje gotówkowe i różnice. Blokada wypłaty, jeśli fizyczny stan kasy niewystarczający. Wszystkie przeniesienia są atomowe, audytowane i nie zwiększają gotówki całego banku.
- Zachować rozdzielenie gotówki oddziału, sejfu, rachunku operacyjnego banku i osobnych rachunków klientów/sklepu.

**UP-14: Obsługa klienta i kolejka spraw**
- Bilety/zgłoszenia z numerem, klientem, kategorią, przypisaniem do pracownika, statusem i historią. W widoku pracownika kolejka; widok klienta tylko jego własne sprawy; menedżer widzi wszystkie.
- Sprawy m.in. otwarcie rachunku, karta, kredyt, reklamacja i zmiana danych. Nie zastępują istniejących przepływów: linkują do właściwego procesu. Rozdziel utworzenie sprawy od decyzji lub polecenia księgowania.

**UP-15: Audyt działań**
- Serwerowy, dopisywany dziennik: identyfikator, czas bankowy (oraz techniczny, jeżeli potrzebny), aktor/rola, działanie, cel, rezultat, powód odrzucenia, identyfikator transakcji/sprawy. Bez PIN-ów/hasła/kluczy, bez pełnych danych kart.
- Uprawniony menedżer filtrowanie i podgląd, pracownik nie może edytować ani usuwać historii przez aplikację. Użytkownik ma tylko bezpieczny zakres własnych zdarzeń. Audyt operacji istotnej i jej rezultat zapisywane spójnie z operacją; log dostępu do raportów.

**UP-16: Dashboard finansowy banku**
- Widok menedżera: gotówka w oddziałach/sejfach/ATM, saldo operacyjne, kredyty (kapitał, należne/zapłacone/zaległe raty), depozyty klientów i lokaty, odsetki, przychody prowizyjne, koszty, wynik za okres, liczby kont i spraw.
- Wyraźne rozróżnienie aktywów i zobowiązań, przepływów i wyniku finansowego. Nie sumować bezpośrednio różnych walut; każda metryka ma metodę i zakres dat. Przychód nie jest równy obrotowi; transfer wewnętrzny i depozyt klienta nie są zyskiem banku.
- Wykresy i eksport podsumowania; weryfikacja sum względem księgowań, bez rzeczywistych danych finansowych.

**UP-17: Edytowalna oferta produktów**
- Menedżer tworzy/wyłącza i wersjonuje pakiety kont, lokaty, kredyty, limity, warunki promocyjne i taryfy. Zmiany oferty wpływają na nowe produkty i wnioski; aktywne lokaty/kredyty zachowują ustalone warunki, chyba że świadomie uruchomiono odrębny proces zmiany.
- Formularze z walidacją okresu, waluty, oprocentowania i kwot, datami obowiązywania, symulacją rat/odsetek przed akceptacją. Wnioski, ocena zdolności i historia już istnieją; nie duplikować ich, rozszerzyć o wybór wersji produktu. Nie tworzyć prawdziwych ocen kredytowych.

### Integracja z KasaSklep
**UP-18: Saldo firmy w wypłatach**
- Wyświetlić dostępne saldo konta firmowego sklepu w panelu wypłat przed zleceniem wypłaty oraz odświeżyć po zakończeniu.
- Użytkownik wybrał wyłącznie saldo: nie dodawać automatycznego harmonogramu wypłat ani nie zmieniać istniejącego procesu, ról, zasad płac, kar/bonusów lub nadgodzin. Użyć już istniejącego bezpiecznego kontraktu API albo dodać wąski odczyt salda, bez dostępu do całego stanu banku.
- Kwota/stan i czas bankowy, jasny komunikat przy błędzie połączenia; nie interpretować błędu jako saldo 0 i nie wysyłać automatycznie ponownego zlecenia.

**UP-19: Rozliczanie sprzedaży kartą**
- Decyzja właściciela: sklep otrzymuje środki natychmiast po zakupie, wieczorem tylko raport rozliczeniowy. Nie wprowadzać opóźnionego rozrachunku, dodatkowych blokad ani podwójnego księgowania.
- Przy płatności zapisać brutto, opłatę/prowizję z zatwierdzonej wersji taryfy, netto dla sklepu oraz identyfikator paragonu. Obciążenie klienta = brutto; konto sklepu otrzymuje netto, część prowizyjna trafia do rachunku operacyjnego banku w jednej spójnej operacji. Do włączenia taryfy prowizja 0.
- Raport generowany raz na zakończenie dnia według zegara banku, rozpiska sprzedaż/prowizja/netto, liczba operacji i zwrotów; raport jest tylko zestawieniem, nie wykonuje ponownie przelewów. Przy ponowieniach brak duplikatów. Uzgodnić obsługę zwrotu prowizji w regułach taryfy przed implementacją.
- Obsługa sprzedaży gotówkowej i lojalnościowej pozostaje dostępna; rozliczenie gotówki według UP-21. Zakres bankowych płatności kartą; inne metody nie obciążają prowizją, chyba że zostanie osobno uzgodnione. Użytkownik może przejrzeć raport okresowy.

**UP-20: Tylko zintegrowane płatności kartą**
- Decyzja właściciela 31.12.2026: usunąć możliwość nowej symulowanej płatności kartą z KasaSklep. Karta i kod bankowy są obsługiwane wyłącznie przez istniejący bezpieczny kontrakt BankSawrk; gotówka pozostaje dostępna. Zachować historię dawnych paragonów i typy rozpoznawane przez raporty.
- Nie oznaczać paragonu jako zapłaconego bez potwierdzenia banku; przy braku połączenia jasno informować i nie udawać autoryzacji.

**UP-21: Automatyczna wpłata gotówki sklepu**
- Decyzja właściciela 31.12.2026: o **23:59 według symulowanego zegara banku (Europe/Warsaw)** środki gotówkowe z KasaSklep trafiają na konto firmowe właściwego sklepu automatycznie, nie dopiero przy ręcznym zamykaniu dnia.
- Wpłata obejmuje faktyczne nierozliczone wpływy gotówkowe ze sprzedaży pomniejszone o zwroty, z uwzględnieniem rzeczywistej ewidencji gotówki; nie obejmuje salda początkowego/szufladowego zapasu, form bezgotówkowych ani już rozliczonych wpływów. Jeden transfer na sklep i dzień, bankowy raport oraz historia kasy powiązane jednym identyfikatorem. W razie rozbieżności lub niewystarczającej ewidencyjnej gotówki operacja wstrzymana i czytelna do uzgodnienia.

## 2. Kolejność wdrażania i modelowanie kosztów
1. **Baza i bezpieczeństwo:** ukończyć bieżącą migrację; potwierdzić kontrolę ról i własności, zabezpieczenie kluczy, idempotencję, kopię/odtworzenie i testy na izolowanej bazie. Bez produkcyjnego resetu. Wspólny bezpieczny zegar, pieniądze w najmniejszych jednostkach, atomowe księgowania, unikalne ID, kontrola współbieżności, inwarianty rozliczeń. Sol 6.2 medium z krótką kontrolą Astra 6.3 medium w trudnych fragmentach.
2. **Rdzeń finansowy:** UP-02, UP-10, UP-17, UP-19, UP-20 i UP-21. Wersjonowane kursy/taryfy/produkty, księgowanie prowizji, raport dzienny. Astra medium dla trudnych obliczeń i przeglądu, Sol medium dla implementacji pomocniczej i testów.
3. **Klient i samoobsługa:** UP-03, UP-04, UP-05, UP-06, UP-07. Astra medium dla spójnego responsywnego UI, Sol medium/low dla logiki, PDF i testów.
4. **Operacje oddziału:** UP-11, UP-13, UP-14, UP-09, UP-15. Zachować granice uprawnień, księgowanie kasowe i śledzenie operacji. Astra medium dla trudnej logiki i UI; Sol medium do regresji.
5. **Raportowanie i kasa:** UP-16, UP-18 i końcowy test UP-19/20/21. Sol medium, przy trudnych uzgodnieniach Astra medium.
6. **Dokumentacja i wydanie:** Luna 6 low dla README, PROJECT.md, PLAN.md, instrukcji i checklist. Sol do końcowego typecheck/build/test obu aplikacji i testów przeglądarkowych. Fast jedynie gdy jego stawka jest faktycznie identyczna ze Standard dla planu użytkownika; w pozostałym przypadku Standard. Nie przekraczać medium również dla innych modeli.

## 3. Wspólne wymagania techniczne i definition of done
- Next.js/React/TypeScript/Tailwind, polskie UI, istniejący biało-czerwony motyw banku i zielony motyw kasy. Układ responsywny (telefon/tablet/desktop), czytelne stany, obsługa klawiaturą i dotykiem; zachować istniejące preferencje wyglądu, zapewnić czytelny ciemny tryb tylko jeśli pasuje do ustalonego designu.
- Dane na serwerze z kontrolą typu, właściciela i roli; brak prywatnych danych lub kluczy w publicznym bundle, URL, logach i repo. Księgowania i ich ślad audytowy powiązane jednym ID. Powtórzenie nie zmienia salda po raz drugi. Operacje równoczesne nie nadpisują historii. Migracje addytywne, nie usuwają istniejących kont/rekordów.
- Przed zmianami produkcyjnymi stosować izolowaną bazę z syntetycznymi danymi, bez użycia prawdziwych danych klientów. Sprawdzić backup/restore, migrację z poprzedniego kształtu, liczności, zgodność sald/historii i kontrakt bank-kasa. Używać małych commitów i osobnej gałęzi, sprawdzać diff oraz zdalne SHA.
- Testy jednostkowe: waluta, zaokrąglenia, dzienne limity, prowizje, cykliczne opłaty, idempotencja, stany reklamacji, gotówka, generowanie powiadomień, raporty. Testy integracji: zakup, raport wieczorny, zwrot, wymiana, bankomat, zamknięcie zmiany, zmiana taryfy, role i odmowa dostępu. Testy E2E: najważniejsze przepływy wszystkich ról, 375/768/1280 px, brak błędów konsoli, migracja i dwa równoczesne zapisy.
- Żaden test nie może wykonywać prawdziwej płatności ani ingerować w działającą bazę. Przed produkcyjnym wdrożeniem sprawdzić, czy preview nie wskazuje na istniejącą bazę Kasa2. Push i wdrożenie według ustalonego procesu, sprawdzenie rollback/restore i raport z aktualnego stanu po wydaniu.
- Co około 30 minut raportować postęp, checkpointy przed limitami, oszczędzać kredyty, utrwalać sprawdzone wyniki. Nie używać płatnych API i nie włączać płatnych usług.

## 4. Poza zakresem
Nie implementować teraz skarbonek, pełnego opóźnionego księgowania kart, kart jednorazowych, debetu/karty kredytowej, automatycznych wypłat pracowników, dodatkowego panelu właściciela sklepu ani fizycznego czytnika. Nie dodawać powiadomień systemowych, SMS, e-mail lub integracji z realnymi instytucjami. Są to osobne decyzje przyszłych aktualizacji.


## 5. Szczegółowa specyfikacja wykonawcza — zachowania, stany i przypadki brzegowe

Poniższe wartości są proponowanymi domyślnymi regułami symulatora, nie dodatkowymi uzgodnionymi opłatami ani usługami. Rozwiązanie powinno zachować ustalenia właściciela z sekcji 1. Jeżeli wybór zmienia już istniejące salda, model działania albo wymagania, przed implementacją uzgodnić konkretną zmianę.

### Wspólny silnik czasu i księgowań
- Jeden serwerowy czas symulacji: odczyt znacznika czasu, tempo zegara, zmiana daty. Wyznacza dzienny limit, okres taryfy, raport dzienny, ważność kodów, zdarzenia powiadomień. Strefa bankowego kalendarza Europe/Warsaw. Po przeskoczeniu kilku dni rozliczać każdy należny okres raz; bez pętli generującej te same opłaty w każdym renderze. Nie cofać skutków operacji po cofnięciu daty: ostrzeżenie i rozdzielenie okresu rozliczonego od symulowanej daty.
- Wszystkie wartości zapisywać jako dokładne kwoty w najmniejszych jednostkach (PLN/EUR/USD/GBP: 2 miejsca dziesiętne); dla kursów używać reprezentacji dziesiętnej lub wymiernej z jasno przetestowanym zaokrągleniem. Nie obliczać pieniędzy na surowych float bez kontrolowanego zaokrąglania. Kwota wejściowa dodatnia i skończona, brak opłat ujemnych, weryfikacja waluty, salda oraz uprawnienia. Historyczna transakcja nie może zostać przeliczona wg nowych kursów/opłat.
- Każde zlecenie zapisu ma unikalne ID, typ, żądaną kwotę, aktora, rachunki źródłowy/docelowy, czas, powiązanie ze źródłem (umowa, paragon, sprawa), status; idempotencja na poziomie serwera. Przetwarzanie: walidacja → weryfikacja uprawnień → atomowa zmiana sald i zapis księgowań/zdarzeń → wynik. Ponowienie tego samego ID i payloadu zwraca wynik poprzedni; to samo ID z inną treścią odrzucać. Błąd nie powoduje częściowego zapisu.
- Dla zleceń cyklicznych i raportów klucz deterministyczny z identyfikatora obiektu oraz okresu (np. konto + typ opłaty + miesiąc). Wymiana kursu, taryfy, zasada promocji lub wersja oferty nie zmienia wpisów historycznych. Przy konflikcie współbieżności klient odświeża stan i może świadomie ponowić tę samą operację, nigdy nie zapisuje lokalnej kopii jako całej bazy.
- Stany wspólnych żądań: przyjęte, zrealizowane, odrzucone (z powodem), oczekujące na zatwierdzenie tylko w odpowiednich procesach, anulowane przed zaksięgowaniem. Księgowań nie usuwamy ani nie poprawiamy przez edycję kwot; korekty to odrębne wpisy kompensujące.

### UP-02 — szczegółowy przebieg kantoru
1. W menu klienta „Konta” → „Dodaj konto walutowe”, wybór EUR/USD/GBP, wygenerowanie numeru wewnętrznego, saldo 0. Klient nie może utworzyć rachunku innej osoby. Domyślnie jeden rachunek klienta danej waluty, dodatkowe rachunki tylko jeśli świadomie wspierane.
2. Kursy zmieniają się automatycznie przy przejściu dnia bankowego. Estetyczny widok tabeli z czasem aktualizacji i historią; deterministyczny kurs z ziarna symulacji oraz daty bankowej, ruch ograniczony do sensownego przedziału. Kurs kupna/sprzedaży/spread jawny; zamiast arbitralnego mechanizmu „realnego rynku” przyjęta jest symulacja bez API, a stabilność kursu w tym samym dniu jest wymagana.
3. Formularz: z rachunku / na rachunek, kwota sprzedawana, kwota otrzymywana, kurs, prowizja, saldo po wymianie. Potwierdzenie odnosi się do wersji kursu; jeśli kurs zmienił się pomiędzy podglądem i zatwierdzeniem, przed ponownym potwierdzeniem wyświetlić nowy podgląd. Wymiana tylko między rachunkami danego klienta i przez symulowany rachunek banku w odpowiedniej walucie.
4. Historia: dwie powiązane strony wymiany z identyfikatorem, kwotą, walutą, kursem i opłatą. Odrzucić nadwyżkę, rachunek tej samej waluty, zamknięty rachunek lub niedozwoloną walutę. Wykonać deterministyczny test tego samego dnia przy dwóch sesjach i test po zmianie zegara.

### UP-03 — wyciągi/druk
- „Historia” → zakres dat/rachunek → „Wyciąg PDF”; ustawienia wydruku A4 albo generowanie PDF lokalną bezpłatną biblioteką. Filtr włącznie od początku dnia do końca dnia bankowego, saldo otwarcia to saldo przed pierwszym zdarzeniem zakresu, zamknięcia po ostatnim zdarzeniu. Przy braku operacji oba salda takie same. Chronologiczna lista, sumy transakcji po walucie, paginacja bez uciętych wierszy.
- „Szczegóły transakcji” → „Pobierz potwierdzenie”, status, kwota, data, strony symulowanego przelewu, tytuł, ID, ewentualna prowizja. Przelew odrzucony nie dostaje potwierdzenia wykonania. Nie dołączać niepotrzebnych danych. PDF ma działać na telefonie i desktopie, bez zapisywania do serwera publicznych plików z danymi.

### UP-04 — kategorie, budżety i wykresy
- Widok „Finanse”: domyślny miesiąc bankowy, selektor rachunku/waluty/okresu. Wydatki wg kategorii w wykresie kołowym lub słupkowym i lista kwot; trend dzienny; porównanie dwóch okresów. Kategorie zdefiniowane przez system oraz prywatne kategorie klienta. Edytowana kategoria transakcji jest metadanym, nie edycją zapisu finansowego.
- Budżet miesięczny per kategoria i waluta: kwota planu, faktyczne wydatki, pozostało/przekroczono. Powiadomienie przy przekroczeniu budżetu; brak kilkunastu alertów o tym samym zdarzeniu. Przelewy między własnymi rachunkami i wymiana walut rozdzielone od wydatków; zwrot może obniżyć sumę kategorii w widoku, z widoczną metodą przypisania okresu.
- W przypadku braku danych pokaż stan pusty, a nie fikcyjny wykres. Raport nie musi korzystać z płatnych bibliotek czy usług.

### UP-05 — szablony/QR
- „Przelew” → „Zapisani odbiorcy” → wybór, edycja nazwy, oznaczenie gwiazdką i usuwanie z listy (nie z historii). Przy tworzeniu szablonu oznaczyć, czy zapisuje również kwotę/tytuł. Nie tworzyć dwóch identycznych wpisów bez wyraźnej decyzji.
- QR zawiera format wersjonowany z numerem rachunku, walutą i opcjonalnie kwotą/tytułem z limitem długości. Odczyt aparatem lub z obrazu/importu, walidacja formatu; wyświetlić pełny podgląd i potwierdzenie. QR nie zawiera PIN-u, tokenu sesji ani prywatnych danych logowania; skan nie jest autoryzacją. Brak kamery → ręczne wpisanie danych.

### UP-06 — powiadomienia
- Model: ID zdarzenia + ID odbiorcy, tytuł, skrót, rodzaj/severity, referencja do obiektu, data bankowa, przeczytane. Licznik liczony z faktycznie zapisanych nieprzeczytanych wpisów użytkownika. Powiadomienie jest wyłącznie w aplikacji, serwerowy odczyt synchronizuje się po odświeżeniu albo lekkim pollingiem/realtime z kontrolą własności.
- Dzwoneczek w stałym nagłówku; liczba jako badge (99+ po przekroczeniu 99), przy nowej pozycji wyróżnienie kolorem oraz tekst „Nowe”. Panel rozwijany na desktopie, pełny widok na telefonie. Kliknięcie może przenieść do odpowiedniej transakcji/sprawy, jeśli nadal jest dostępna; oznacza pojedynczy wpis jako przeczytany. „Oznacz wszystkie” dotyczy tylko mojego konta. Odczyt listy nie zmienia salda ani nie wykonuje operacji.

### UP-07 — limity karty
- Karta posiada niezależne limity (PLN lub w walucie rachunku, jasno oznaczone), flagi POS/online/zagranica/ATM oraz stan aktywna, zamrożona, zablokowana. W interfejsie osoby uprawnionej osobne przełączniki i czytelna pozostała dostępna kwota. Odróżnić tymczasowe zamrożenie od blokady administracyjnej.
- Zatwierdzanie płatności i operacji ATM: sprawdzenie stanu, PIN-u zgodnie z mechaniką, rodzaju, limitu pojedynczego/dziennego, dostępnego salda, stanu gotówki. Odrzucony request nie zużywa limitu ani nie zmienia salda. Nie odblokowywać karty administracyjnie zablokowanej przez sam klientowski przełącznik.
- Przy braku wiarygodnego oznaczenia kanału w starym terminalu dodać jawny typ POS dla wywołań kasy, ATM dla bankomatu. Pozostałe kanały jako przyszła rozszerzalna mechanika symulatora, nie prawdziwa autoryzacja zakupów internetowych.

### UP-09 i UP-14 — obsługa oraz decyzje
- Reklamacje: złożenie → w analizie (przypisanie pracownika) → oczekuje na decyzję (rekomendacja) → zaakceptowana/odrzucona; jeśli zaakceptowana i wymaga zwrotu, osobny status wykonania zwrotu. Powody i notatki z różnych poziomów widoczności. Klient zgłasza tylko własną transakcję, pracownik nie przyznaje sam środków, menedżer nie może zatwierdzić drugi raz. Dopuszczalny częściowy zwrot z kontrolą łącznej zwróconej kwoty. Historia finansowa i audyt zachowują oba wpisy.
- Kolejka obsługi: nowa → przypisana → w toku → oczekuje na klienta/menedżera → rozwiązana/anulowana. Każda zmiana stanu tworzy zdarzenie z czasem bankowym i wykonawcą, klient widzi własny status, a pracownik może przejęć sprawę tylko w granicach roli. Menedżer filtruje nieprzypisane, opóźnione, otwarte i zakończone. Nieobecny pracownik nie blokuje zgłoszenia na stałe; menedżer może przypisać ponownie. Zgłoszenie bez finansowego zlecenia nie daje dostępu do rachunku klienta.

### UP-10 i UP-17 — oferta, taryfy, okresy
- Model oferty: ID, typ produktu, nazwa, opis, waluta, stan szkic/aktywna/wycofana, data od, wersja. Taryfa: typ opłaty, sposób (stała/procent, ewentualnie granica), waluta, częstotliwość, próg i okres obowiązywania. Wartości zawsze walidowane i jasne w podglądzie. Procent z kontrolowanym zakresem oraz to samo zaokrąglenie na UI i serwerze.
- Menedżer zapisuje szkic, przegląda symulowany przykład, aktywuje. Historia wersji dostępna. Wyłączenie ukrywa produkt z nowych wniosków, nie usuwa aktywnych umów i wartości historycznych. Wniosek lub umowa zapisuje wersję produktu i ustalone oprocentowanie; nowa wersja nie przelicza już zawartej umowy.
- Opłaty cykliczne domyślnie na koniec okresu bankowego z idempotencją. Opłaty za operację natychmiast wraz z operacją. Brak środków: informacja o niepobraniu opłaty, bez wymuszenia debetu. Żadna opłata dodatnia nie zostanie automatycznie aktywowana bez ustawienia menedżera.

### UP-11 i UP-13 — ruch gotówki
- Urządzenia/oddziały: identyfikator, nazwa, stan aktywny/nieczynny, stan gotówki w PLN. Osobna kasa kasjera, sejf i każde ATM. Saldo bankowe klienta to zobowiązanie banku, gotówka w oddziale to fizyczna gotówka w symulacji; nie mieszać tych pól.
- ATM po zweryfikowaniu karty pokazuje akcje, kwotę i potwierdzenie. Wypłata: rachunek klienta obciążony kwotą (+ ewentualna jawna opłata), gotówka urządzenia pomniejszona o kwotę gotówki; wpłata odwrotnie. Odmowa jeśli urządzenie nieczynne, limit przekroczony, karta nieaktywna, brak gotówki lub salda, zły PIN. Po zakończeniu czyścić sesję ATM. Nie pokazywać klientowi całego stanu urządzenia czy danych innych kart.
- Kasjer otwiera zmianę z zadeklarowaną/ewidencyjną gotówką, operacje przypisane do jego aktywnej kasy. Zasilenie ATM lub kasy: ubytek jednego zasobu, przyrost drugiego. Zamknięcie: obliczone saldo, zadeklarowany stan, różnica, notatka, decyzja menedżera; różnica nie jest automatycznie korygowana bez uzgodnienia. Nie umożliwiać ukrycia niedoboru przez usunięcie operacji.
- Przeprowadzić test dwóch wypłat przekraczających łączny zapas: najwyżej jedna zgodna z dostępnością, żadna część operacji przegranej nie zostaje zaksięgowana.

### UP-15 — audyt i poufność
- Rejestrować utworzenie i zmianę konta/karty/limitu/produktu/taryfy, logowanie i odmowę (bez sekretów), działania gotówkowe, wnioski, decyzje, reklamacje, przelewy, zmiany zegara, eksporty oraz zmianę przypisania ról. Czas bankowy i realny techniczny, identyfikator sesji/aktora i sprawy, stare/nowe niesensytywne wartości, wynik. Tylko dopisywanie przez serwer; użytkownik ani pracownik nie ma API do modyfikacji logów.
- Panel menedżera: filtr dat, aktora, typu i wyniku, szczegóły zdarzenia z odnośnikiem do sprawy, bez dostępu do prywatnych sekretów. Ostrzeżenie w przypadku błędnej autoryzacji lub nietypowego zdarzenia, bez obiecywania rzeczywistych zabezpieczeń instytucji finansowej.

### UP-16 — uzgodnienie liczb
- Panel menedżera wyświetla „Stan na” z czasem bankowym oraz zakres okresu, przełączane rachunki/oddziały, tabelę i wykresy. Dla każdej wartości podać definicję: depozyty klientów = ich należne salda, lokaty = kapitał z naliczonymi odsetkami zgodnie z modelem, saldo kredytów = pozostały kapitał, odsetki przychodowe i kosztowe oddzielnie. Prowizje/opłaty netto po korektach, nie cała wartość transakcji; wynik za okres = rzeczywiście ujęte przychody minus koszty, osobno przepływy gotówkowe.
- Raport nie zmienia księgi; można odtworzyć wynik z historii oraz porównać identyczne czasy na różnych sesjach. Przeliczenia walutowe tylko według jawnie wskazanej migawki kursów, bez podwójnego sumowania.
- Eksport raportu i szczegóły ograniczone do roli; brak danych klientów niepotrzebnych do zestawienia.

### UP-18 i UP-19 — przepływ z kasą
- Widok wypłat właściciela/menedżera: obecnie dostępne saldo firmowe w PLN, czas aktualizacji i suma wybranych wypłat. Jeśli suma przekracza saldo, pokaż ostrzeżenie i zachowaj obowiązujące zasady częściowej/nieudanej wypłaty; nie zmieniać algorytmu płac ani nie dodawać harmonogramu.
- Płatność bankową kartą z kasy: przed potwierdzeniem bank wylicza opłatę sprzedawcy z taryfy; kasie zwraca wynik, ID transakcji i kwoty. Klient płaci tę samą cenę brutto paragonu, sklep otrzymuje netto natychmiast. Prowizja 0 do świadomego włączenia. Zakup z identycznym ID paragonu/zlecenia nie księguje ponownie; błąd lub odrzucenie nie powoduje zapłaconego paragonu.
- Wieczorny raport na koniec dnia bankowego: per sklep dzień + numer raportu, lista powiązanych paragonów i zwrotów z banku, brutto, prowizja, netto, status zestawienia. Brak sprzedaży daje raport zerowy albo jawny „brak operacji”. Raport nie przelewa pieniędzy ponownie; ponowienie generatora nie duplikuje zestawienia. Zwroty wyświetlać z osobną pozycją, bez podwójnej korekty. Reguła zwrotu prowizji: proponowana proporcjonalna korekta zgodnie z oryginalną taryfą, do uzgodnienia przed włączeniem faktycznych niezerowych prowizji.

### UP-20 — rezygnacja z symulowanej karty
- Zidentyfikować wszystkie ścieżki UI, skróty klawiaturowe, API, offline/fallback i konfigurację, które mogą tworzyć nową fikcyjną płatność kartą bez odpowiedzi BankSawrk. Usunąć je z aktywnych ścieżek; egzekwować zakaz również po stronie serwera. Zachować odczyt, zwrot zgodnie z historycznym sposobem płatności i raportowanie istniejących zapisów „karta symulowana”, bez fałszywego obciążenia banku za stary paragon.
- Przepływ nowej płatności kartą/kodem: wybór zintegrowanej metody → potwierdzenie autoryzacji bankowej → zapis paragonu z jednym identyfikatorem i kwotą → potwierdzenie. Przy odmowie, timeout lub awarii: wyświetlić właściwy status, zachować koszyk, nie zasymulować sukcesu. Ponowienie tej samej operacji zachowuje idempotencję; jeżeli bank już zaksięgował, uzgodnić paragon zamiast ponownie obciążać rachunek.
- Przeprowadzić regresje gotówki, płatności kartą/kodem, przerwanego połączenia, ponowienia, zwrotów i historii; żaden klient nie może wymusić fikcyjnej płatności przez zmianę payloadu.

### UP-21 — rozliczenie gotówki na rachunek sklepu
- Cutoff dzienny to 23:59 bankowej daty w Europe/Warsaw. Zegar symulowany, nie zegar urządzenia, stanowi jedyne źródło okresu. Serwer generuje rozliczenie w chwili osiągnięcia cutoffu; po wstrzymaniu aplikacji lub skoku zegara przetwarza należne zakończone dni dokładnie raz przy najbliższym dostępnym wybudzeniu/wywołaniu (czas skutku 23:59 danego dnia). Nie obiecywać działania dokładnie co sekundę bez dostępnego harmonogramu; korzystać z obecnej infrastruktury i nie aktywować płatnych usług. Przy cofaniu zegara nie powtarzać już skutecznych rozliczeń.
- Ewidencja per sklep/dzień i paragon: gotówkowe wpłaty faktycznie zapisane do kasy, korekty reszty (liczyć wartość brutto paragonu, nie nominał wręczonej gotówki), zwroty gotówkowe, wcześniejsze rozliczenia i istotne przemieszczenia gotówki. Nie liczyć kart, kodów, fikcyjnych historycznych kart, kredytu, punktów ani otwarciowego zapasu. Zwrot dotyczący już rozliczonego okresu to kolejna jawna korekta w okresie faktycznego zwrotu; nie przeliczać wstecz zamkniętego transferu. Zabezpieczyć brak ujemnej wpłaty i nie wymuszać automatycznego debetu sklepu; przenieść wymagającą uzgodnienia korektę do jawnego rejestru.
- Wyliczenie wyłącznie na podstawie wiarygodnych danych i kontroli uprawnień, w groszach. Zapis rozliczenia: sklep, dzień, zakres operacji, suma wpływów/zwrotów/korekt, netto, kwota wpłaty, status przygotowane/zaksięgowane/oczekuje na uzgodnienie/błąd, identyfikator deterministyczny (sklep + dzień + typ), identyfikator transakcji bankowej. W jednym atomowym księgowaniu lub bezpiecznym protokole z idempotencją pomniejszyć ewidencyjną gotówkę sklepu o wpłaconą kwotę i zwiększyć saldo konta firmowego; w modelu fizycznej gotówki banku powiązać wpłatę z jego zasobem, nie kreować gotówki z niczego. Kasa i bank mają uzgadniać wynik po przerwaniu połączenia. Nie dawać publicznym klientom API do wymuszania dowolnego zasilenia.
- Właściciel/menedżer widzi w kasie zestawienie wpływów, zwrotów, wpłaty i daty, informację o błędzie/rozbieżności i możliwość bezpiecznego ponowienia lub uzgodnienia bez duplikacji. W historii banku osobna pozycja „Wpłata gotówkowa – rozliczenie kasy [data]”. Raport kartowy UP-19 pozostaje osobny i nie przelewa pieniędzy ponownie.
- Testy: sprzedaż 100 zł gotówką + 40 zł kartą i zwrot 20 zł gotówką = 80 zł wpłaty (40 zł kartą już wcześniej zaksięgowane); kilka kas i sklepów, zero wpływów, niewystarczający stan gotówki, zwrot późniejszy, odrzucony zapis, ponowienie po utracie odpowiedzi, równoczesne wybudzenia, przekroczenie 23:59, skok wielu dni, cofnięcie czasu, nowa sprzedaż w kolejnym dniu, niezmienność rachunków historycznych. Przy każdej próbie porównać bilans gotówki i banku, identyfikatory transakcji i brak podwójnego księgowania.

## 6. Przekazywanie pracy kolejnym modelom
Każdy etap zaczyna od najnowszego zdalnego commit SHA, sprawdza istniejący kod i aktualny stan testów. Tworzy krótką checklistę konkretnych plików, modeli danych i testów; implementuje jedną spójną grupę funkcji, commit/push i odnotowuje dokładnie ukończone/otwarte elementy. W szczególności nie rozpoczyna rozszerzeń przed ukończeniem migrowania bez utraty danych z bieżącego zadania. Nie wykonuje niezależnych równoczesnych commitów w jednej gałęzi. Nie uruchamia zbędnych pełnych testów dla samych zmian dokumentacji. W razie ograniczenia budżetu, najpierw typecheck/build i ukierunkowane testy kodu; minimalne testy bezpieczeństwa, poprawności księgowej i zachowania danych pozostają obowiązkowe przed wdrożeniem.

## 2027-01-01 — revert UI kasy do 06ee03e
- Przywrócono stare UI kasy, zostawiono integrację banku. Commit d65b73b. Produkcja kasa zaktualizowana.
