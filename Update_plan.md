# Update_plan.md — BankSawrk: aktualizacja rozszerzająca
**Ustalenia:** 31.12.2026 • **Status:** plan uzgodniony z właścicielem, nie implementacja.  
**Zależność:** najpierw zakończyć bieżące prace nad bezpieczeństwem, kontrolą dostępu i migracją bez utraty danych. Nie mieszać tej aktualizacji z produkcyjnym przełączeniem. Zachować konta, salda, historię, powiązania, ustawienia i funkcjonalność KasaSklep. BankSawrk jest symulatorem edukacyjnym, nie prawdziwym bankiem; żadnych prawdziwych płatności, kart, połączeń z bankami ani płatnych API.

## 1. Uzgodniony zakres (16 funkcji)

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
- Istniejąca sprzedaż gotówkowa i lojalnościowa bez zmian. Zakres bankowych płatności kartą; inne metody nie obciążają prowizją, chyba że zostanie osobno uzgodnione. Użytkownik może przejrzeć raport okresowy.

## 2. Kolejność wdrażania i modelowanie kosztów
1. **Baza i bezpieczeństwo:** ukończyć bieżącą migrację; potwierdzić kontrolę ról i własności, zabezpieczenie kluczy, idempotencję, kopię/odtworzenie i testy na izolowanej bazie. Bez produkcyjnego resetu. Wspólny bezpieczny zegar, pieniądze w najmniejszych jednostkach, atomowe księgowania, unikalne ID, kontrola współbieżności, inwarianty rozliczeń. Sol 6.2 medium z krótką kontrolą Astra 6.3 medium w trudnych fragmentach.
2. **Rdzeń finansowy:** UP-02, UP-10, UP-17, UP-19. Wersjonowane kursy/taryfy/produkty, księgowanie prowizji, raport dzienny. Astra medium dla trudnych obliczeń i przeglądu, Sol medium dla implementacji pomocniczej i testów.
3. **Klient i samoobsługa:** UP-03, UP-04, UP-05, UP-06, UP-07. Astra medium dla spójnego responsywnego UI, Sol medium/low dla logiki, PDF i testów.
4. **Operacje oddziału:** UP-11, UP-13, UP-14, UP-09, UP-15. Zachować granice uprawnień, księgowanie kasowe i śledzenie operacji. Astra medium dla trudnej logiki i UI; Sol medium do regresji.
5. **Raportowanie i kasa:** UP-16, UP-18 i końcowy test UP-19. Sol medium, przy trudnych uzgodnieniach Astra medium.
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
