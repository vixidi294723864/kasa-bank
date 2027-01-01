# KasaSklep – symulator kasy fiskalnej do nauki i zabawy

> **Aktualizacja bezpieczeństwa na gałęzi** — właściciel wybrał zachowanie i migrację wszystkich danych, również dawnych wpisów demo. Bieżący kod banku korzysta z sesji serwerowej i prywatnej konfiguracji. Wcześniejsze opisy dostępu anon, logowania administratora, kluczy publicznych banku i resetu dotyczą starszego kodu. Obowiązuje [procedura przełączenia](docs/BANK-CUTOVER.md). Zmiany wymagają weryfikacji na stagingu i zgody przed produkcją.


Aplikacja webowa dla Sawrka: kasa sklepowa na iPada (przeglądarka), telefon jako skaner kodów kreskowych i komputer do raportów.
Interfejs jest po polsku, przyciski i kafelki są duże, a układ dobrze wygląda na iPadzie w orientacji poziomej.

To **zabawka edukacyjna**. Nie spełnia prawdziwych wymogów fiskalnych i nie łączy się z prawdziwymi płatnościami.

![Kasa](docs/screenshots/kasa.png)

| Koszyk, waga i rabaty | Paragon 58 mm |
|---|---|
| ![Koszyk](docs/screenshots/koszyk.png) | ![Paragon](docs/screenshots/paragon.png) |
| **Raporty właściciela** | **Karty lojalnościowe** |
| ![Raporty](docs/screenshots/raporty.png) | ![Karty](docs/screenshots/karty.png) |

## Co potrafi aplikacja

- **Trzy poziomy logowania:** administrator systemu → sklep (login i hasło) → pracownik kasy (PIN 4-cyfrowy na klawiaturze 0–9).
- **Cztery role:** właściciel, menedżer, sprzedawca i „Podgląd raportów” (czwarty poziom – widzi tylko raporty).
- **Kasa:** kafelki produktów ze zdjęciami, kategorie (w tym „Przeceny” z przecenionymi produktami), dodawanie seryjne (×2, ×3, ×6, ×12), produkty na wagę, automatyczne promocje (na artykuł, w tym „kup N + M” np. 2+1 gratis, 3+3 gratis, 2+2 za 1 grosz, na zakupy, z kartą), kategoria „Rabaty”, rabat niestandardowy dla menedżera, klient przez numer karty, punkty, płatność kartą (symulacja) lub gotówką z resztą, podnoszenie uprawnień kartą menedżera/właściciela na jeden paragon. Na iPadzie w poziomie produkty są po lewej (większa część), a paragon po prawej (ok. 1/3 szerokości); na telefonie w pionie produkty są na górze, a paragon na dole ma stałą wysokość z przewijaną listą pozycji. Podsumowanie paragonu (promocje, rabaty, suma, przyciski) jest kompaktowe – promocje i rabaty są w rozwijanej sekcji „Promocje i rabaty”, żeby lista pozycji zawsze miała miejsce i była przewijana.
- **Paragon** jak z drukarki termicznej 58 mm lub 80 mm, z przyciskiem „Drukuj paragon” (okno drukowania przeglądarki, można zapisać jako PDF).
- **Baza produktów:** 1489 produktów w 16 kategoriach, każde ze zdjęciem, ceną i stawką VAT (23%, 8%, 5%, 0%, zw.). 1052 produkty mają poprawny kod kreskowy EAN-13. 255 produktów jest „na wagę”.
- **Panele:** pracownicy i PIN-y, produkty, kategorie, rabaty, promocje (na artykuł – także „kup N + M” z dowolnym M, na zakupy, z kartą lojalnościową – dodawanie, edycja, wyłączanie, termin wygaśnięcia i limit użyć), **Auto promocje** (automatyczne promocje systemowe), **Kupony** (kupony lojalnościowe z automatycznym przydziałem), klienci programu lojalnościowego, zwroty, raporty z VAT w rozbiciu na stawki, historia paragonów, ustawienia sklepu.
- **Wygasanie i limit użyć promocji:** każda promocja (ręczna i systemowa) może mieć termin wygaśnięcia (bez terminu / po X dniach od teraz / konkretna data i godzina) oraz limit użyć (po X razach na zapłaconym paragonie). Po terminie albo po wyczerpaniu limitu promocja sama przestaje działać (kasa, kafelki, Przeceny). Stare promocje bez tych pól działają bez terminu i bez limitu.
- **Skaner na telefonie** (`/skaner`): telefon łączy się z otwartą kasą 6-cyfrowym kodem i skanuje kody kreskowe kamerą (albo ręcznie). Parowanie jest zapamiętane: po zamknięciu okna „Skaner” i odświeżeniu strony skaner działa dalej, dopóki nie dotkniesz „Odłącz”.
- **Karty do Worda** (.docx): karty lojalnościowe klientów (arkusz lub pojedyncza karta) oraz osobne karty menedżerów i właścicieli z kodami kreskowymi do podnoszenia uprawnień przy kasie.

## Konta demo

| Gdzie | Login | Hasło / PIN |
|---|---|---|
| Administrator systemu (`/admin`) | `admin` | `admin123` |
| Sklep (`/sklep`) | `demo` | `sklep123` |
| Właściciel (PIN) | – | `0000` |
| Menedżer (PIN) | – | `1111` |
| Sprzedawca (PIN) | – | `2222` |
| Podgląd raportów (PIN) | – | `3333` |

Po pierwszym logowaniu zmień hasło administratora (przycisk „Hasło administratora”) i PIN-y pracowników (zakładka „Pracownicy”).

## Uruchomienie lokalne (tryb lokalny, bez żadnych kluczy)

Potrzebujesz Node.js 20 lub nowszego.

```bash
npm install
npm run dev
```

Otwórz `http://localhost:3000`.

Bez zmiennych Supabase aplikacja działa w **trybie lokalnym**: wszystkie dane (sklep demo, produkty, paragony, zwroty, klienci) zapisują się w przeglądarce (IndexedDB). Przy pierwszym uruchomieniu sklep demo tworzy się sam. Dane są przypisane do przeglądarki i urządzenia.

Inne przydatne komendy:

```bash
npm run build      # produkcyjny build
npm start          # uruchomienie po buildzie (port 3000)
npm test           # testy jednostkowe (vitest)
npm run typecheck  # sprawdzenie typów TypeScript
```

## Tryb lokalny czy Supabase?

- **Brak** `NEXT_PUBLIC_SUPABASE_URL` i klucza publicznego (`NEXT_PUBLIC_SUPABASE_ANON_KEY`) → tryb lokalny (IndexedDB).
- **Są ustawione** → aplikacja korzysta z bazy Supabase (dane wspólne dla iPada, telefonu i komputera).

Wybór jest automatyczny. Na stronie głównej widać plakietkę z aktualnym trybem.

## Konfiguracja Supabase (krok po kroku)

1. Wejdź na [supabase.com](https://supabase.com), załóż darmowy projekt (plan Free).
2. W projekcie otwórz **SQL Editor → New query**, wklej całą zawartość `supabase/schema.sql` i kliknij **Run**.
   Powstają tabele, polityki dostępu, konto administratora (`admin` / `admin123`) i sklep demo (`demo` / `sklep123`) z pracownikami, rabatami i klientami.
3. Kolejny nowy query: wklej całą zawartość `supabase/seed.sql` i kliknij **Run**.
   To 16 kategorii i 1489 produktów sklepu demo (plik ma ok. 270 kB – wklejanie może chwilę potrwać).
   Zamiast wklejania możesz też ustawić w `.env.local` klucz tajny (`SUPABASE_SERVICE_ROLE_KEY` = `sb_secret_...` albo `service_role`) i uruchomić `npm run supabase:seed`.
4. W **Project Settings → API Keys** skopiuj:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - klucz **publishable** (`sb_publishable_...`) → `NEXT_PUBLIC_SUPABASE_ANON_KEY` (starsze projekty mają zamiast niego klucz `anon public` – też zadziała).
5. Utwórz plik `.env.local` (wzór jest w `.env.example`):

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://twoj-projekt.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...   # klucz publiczny (publishable)
   SUPABASE_SERVICE_ROLE_KEY=sb_secret_...              # opcjonalnie, tylko do skryptu seedującego, nie do Vercel
   ```

   Zamiast `NEXT_PUBLIC_SUPABASE_ANON_KEY` można też użyć nazwy `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

6. Zrestartuj `npm run dev`.

**Realtime (skaner przez internet):** w Supabase otwórz **Database → Replication → Realtime** i włącz Realtime dla projektu. Skaner i kasa używają kanału broadcast (`kasasklep-scan-<kod>`), więc nie trzeba dodawać żadnych tabel. Jeśli Realtime nie działa, skaner nadal połączy się w obrębie tej samej przeglądarki (BroadcastChannel).

**Ważne o bezpieczeństwie:** aplikacja loguje użytkowników sama (login sklepu + PIN), a klucz publiczny (`sb_publishable_...` albo `anon`) ma dostęp do tabel. To wystarcza do nauki i zabawy w gronie rodziny. Nie wpisuj tam prawdziwych danych osobowych ani nie używaj do prawdziwej sprzedaży. Hasła i PIN-y są zapisane jako skrót SHA-256 z solą (nie jawnym tekstem). Klucz tajny (`sb_secret_...` / `service_role`) nie jest potrzebny aplikacji – używa go tylko skrypt seedujący, lokalnie.

## Wdrożenie na GitHub i Vercel (Sawrk robi to sam)

Projekt nie jest nigdzie wdrożony ani wypchnięty na GitHub.

1. **GitHub:** utwórz puste repozytorium (np. `kasasklep`) i wypchnij kod:

   ```bash
   git remote add origin https://github.com/TWOJ-LOGIN/kasasklep.git
   git push -u origin main
   ```

   (Jeśli pracujesz na gałęzi innej niż `main`, najpierw: `git branch -M main`.)

2. **Vercel:** wejdź na [vercel.com](https://vercel.com), **Add New → Project**, wybierz repozytorium `kasasklep`. Framework wykryje się sam (Next.js), ustawień builda nie trzeba zmieniać.
3. W sekcji **Environment Variables** dodaj (dla Production i Preview):

   | Nazwa | Wartość |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL z Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | klucz publiczny publishable (`sb_publishable_...`) z Supabase |

   Nie dodawaj `SUPABASE_SERVICE_ROLE_KEY` (klucza tajnego `sb_secret_...`) do Vercel – aplikacja go nie używa, jest potrzebny tylko lokalnie do seedowania.

4. Kliknij **Deploy**. Po chwili aplikacja będzie pod adresem `https://kasasklep-....vercel.app`.
5. Wejdź na ten adres, zaloguj się jako administrator i **zmień hasło `admin123`**. Potem zaloguj się do sklepu demo i zmień hasła/PIN-y.
6. Na telefonie otwórz `https://twoj-adres.vercel.app/skaner`. Kamera działa tylko po HTTPS – Vercel daje HTTPS automatycznie.

Bez zmiennych Supabase Vercel też zadziała, ale będzie to tryb lokalny (dane tylko w przeglądarce danego urządzenia).

## Role i uprawnienia

| Uprawnienie | Sprzedawca | Menedżer | Właściciel | Podgląd raportów |
|---|:---:|:---:|:---:|:---:|
| Sprzedaż, kafelki, waga, rabaty z listy sklepu, paragon | ✔ | ✔ | ✔ | – |
| Podgląd własnych paragonów z dzisiejszej zmiany | ✔ | – | – | – |
| Podgląd wszystkich paragonów sklepu | – | ✔ | ✔ | – |
| Dodawanie klienta do paragonu po numerze (widzi tylko saldo) | ✔ | ✔ | ✔ | – |
| Rabat niestandardowy (dowolny procent lub kwota) | – | ✔ | ✔ | – |
| Podniesienie uprawnień kartą menedżera/właściciela na jeden paragon (zwrot po zapłacie, zmiana punktów, rabat niestandardowy, zmiana promocji dla paragonu, przeglądanie listy klientów i dodanie klienta) | ✔ (z kartą menedżera) | ✔ | ✔ | – |
| Zwroty (paragon, karta, punkty lub gotówka) | – | ✔ | ✔ | – |
| Produkty i kategorie (dodawanie, edycja, usuwanie) | – | ✔ | ✔ | – |
| Rabaty sklepu (kategoria „Rabaty”) | – | ✔ | ✔ | – |
| Promocje (na artykuł, na zakupy, z kartą; dodawanie, edycja, wyłączanie) | – | ✔ | ✔ | – |
| Lista klientów programu („Użytkownicy programu”) | – | podgląd | ✔ pełna edycja | – |
| Zmiana salda punktów i zasad programu | – | – | ✔ | – |
| Pracownicy kasy (dodawanie, PIN, rola, usuwanie) | – | – | ✔ | – |
| Raporty sprzedaży, VAT, gotówki, zwrotów | – | – | ✔ | ✔ |
| Karty lojalnościowe klientów oraz karty menedżerów/właścicieli (.docx) | – | – | ✔ | – |
| Ustawienia sklepu (papier 58/80 mm, % punktów, nazwa, adres) | – | – | ✔ | – |

**Czwarty poziom uprawnień** to rola **„Podgląd raportów”**. Taka osoba (np. księgowa, drugi właściciel, który tylko patrzy na wyniki) loguje się PIN-em jak wszyscy, ale widzi wyłącznie zakładkę „Raporty”. Nie ma dostępu do kasy.

## Jak korzystać z kasy

1. `/sklep` → login i hasło sklepu → wybierz swoją kartę (osobę) → wpisz PIN (albo na komputerze wpisz PIN z klawiatury).
2. **Sprzedaż:**
   - Dotknij kafelka = 1 sztuka. Kolejne dotknięcia dodają kolejne sztuki.
   - **Ile sztuk:** wybierz ×2, ×3, ×6 lub ×12, a każde dotknięcie kafelka doda tyle sztuk. Kliknij ×1, żeby wrócić do pojedynczych sztuk.
   - **Na wagę:** produkty z żółtą plakietką „na wagę” mają cenę za kilogram. Po dotknięciu wpisz wagę (np. `0,35`) albo wybierz gotową porcję.
   - **Rabaty:** zakładka „Rabaty” pokazuje rabaty sklepu (lista ustawiona przez menedżera/właściciela). Sprzedawca może dodać tylko rabat z listy. Menedżer i właściciel mogą dodatkowo wpisać rabat niestandardowy (procent lub kwota).
   - **Klient:** przycisk „Dodaj klienta” w koszyku lub „Klient” na dole. Wpisz numer karty (ciąg cyfr). Sprzedawca bez podniesionych uprawnień widzi tylko saldo punktów klienta i nie może go zmieniać. Menedżer i właściciel widzą też listę klientów i mogą szukać po nazwisku (albo numerze) i dodać klienta do paragonu. Po podniesieniu uprawnień kartą menedżera/właściciela (albo jako menedżer/właściciel) przy saldzie pojawia się przycisk „punkty” – można poprawić saldo przed zapłatą; sprzedawca z podniesionymi uprawnieniami może też przeglądać listę klientów, szukać po nazwisku i dodać klienta do paragonu – tylko na ten paragon (po zamknięciu paragonu albo zakończeniu uprawnień dostęp znika).
   - **Logowanie menedżera:** sprzedawca może przyciskiem „Logowanie menedżera” (albo skanując kartę menedżera/właściciela) podnieść uprawnienia na jeden paragon: wtedy może zmienić punkty klienta, dać rabat niestandardowy, wyłączyć/włączyć promocje tylko dla tego paragonu oraz przeglądać listę klientów i dodać klienta (np. wyszukać po nazwisku). Uprawnienia kończą się po zapłacie i zamknięciu paragonu.
   - **Płatność:** „Do płatności” → karta (symulacja terminala) lub gotówka (wpisz kwotę otrzymaną, zobacz resztę) → „Zapłacone”.
   - **Po zapłacie (ekran paragonu):** sprzedawca bez podniesionych uprawnień widzi przycisk „Logowanie menedżera”. Po zeskanowaniu karty (skanerem telefonu, kamerą urządzenia albo po wpisaniu 9-cyfrowego kodu) może od razu, zanim zamknie ekran paragonu: zrobić zwrot pozycji lub całego paragonu (w punktach albo gotówce) oraz zmienić punkty klienta. Po zamknięciu paragonu uprawnienia wygasają.
   - **Punkty:** klient dostaje procent od zapłaconej kwoty (domyślnie 5%, ustawia właściciel w „Ustawieniach”). 1 punkt = 1 zł rabatu. Przy płatności można wpisać, ile punktów klient chce użyć (maksymalnie do salda i wartości rachunku).
   - Po zapłacie pokazuje się paragon. **„Drukuj paragon”** otwiera okno drukowania przeglądarki – wybierz drukarkę termiczną 58 mm (albo 80 mm, jeśli tak ustawiono w „Ustawieniach”) lub „Zapisz jako PDF”. W oknie drukowania ustaw marginesy na „brak”/„domyślne” i skalę 100%.
3. **Zwroty** (menedżer, właściciel):
   - Znajdź paragon po numerze (np. `42` albo `0042/12/2026`) albo po karcie klienta (wpisz numer lub zeskanuj kamerą; pojawi się lista paragonów tego klienta).
   - Zaznacz pozycje: „Zaznacz wszystko do zwrotu” lub wybierz ilość przy każdej pozycji (np. 1 z 2 sztuk; przy produktach na wagę wpisz kilogramy).
   - Sposób zwrotu: **punkty na konto** (domyślnie, 100% wartości wraca jako punkty; tylko paragon z klientem) albo **gotówka z kasy** (pomniejsza stan kasy i sprzedaż w raportach).
   - Częściowe zwroty można robić wielokrotnie. Nie da się zwrócić więcej, niż kupiono.
   - Zasada (zwroty uwzględniają rabaty): kwota zapłacona za pozycję to jej wartość po wszystkich promocjach i rabatach, które jej dotyczyły (promocje artykułowe, w tym „kup N + M”, promocje z kartą, próg kwotowy, rabaty ręczne i niestandardowe). Przy zwrocie części pozycji zwracana jest kwota proporcjonalna do kwoty zapłaconej za tę część (np. 2+1 gratis: zwrot 1 z 3 sztuk to 1/3 zapłaty za te 3 sztuki). Przy zwrocie całego paragonu zwracana jest dokładnie suma zapłacona (minus wcześniejsze zwroty). Suma zwrotów częściowych nigdy nie przekracza kwoty zapłaconej. Podgląd zwrotu pokazuje kwotę po rabatach. Punkty wracają proporcjonalnie do faktycznie zwróconej kwoty (1 zł = 1 punkt). Punkty użyte przy zakupie nie wracają – zwrot trafia w punktach (nowe punkty) albo w gotówce.
4. **Paragony:** sprzedawca widzi swoje paragony z dzisiejszej zmiany, menedżer i właściciel – wszystkie paragony sklepu. Każdy paragon można otworzyć i wydrukować ponownie.

## Skaner na telefonie (`/skaner`)

![Skaner](docs/screenshots/skaner.png)

1. W kasie na iPadzie (zakładka „Sprzedaż”) dotknij przycisku **Skaner**. Kasa pokaże **6-cyfrowy kod**.
2. Na telefonie otwórz stronę `/skaner` (np. `https://twoj-adres.vercel.app/skaner`).
3. Zaloguj się jak w sklepie: login i hasło sklepu, potem PIN pracownika.
4. Wpisz 6-cyfrowy kod z kasy i dotknij **Połącz**. Gdy kasa pokaże „Telefon podłączony”, telefon jest gotowy.
5. Dotknij **Włącz kamerę** i skieruj telefon na kod kreskowy. Możesz też wpisać cyfry kodu ręcznie i dotknąć „Wyślij”.
6. Możesz zamknąć okno „Skaner” w kasie – połączenie zostaje, a przy ikonce skanera świeci się zielona kropka. Po odświeżeniu strony kasy i telefonu parowanie też zostaje zapamiętane.

Co robi zeskanowany kod:

- **Kod produktu z bazy** → produkt trafia do koszyka kasy. Dwa skany to dwie sztuki.
- **Wiele sztuk:** wybierz liczbę na telefonie (×2, ×3, ×6, ×12 – działa raz, na następny skan) albo ustaw „Ile sztuk” w kasie (działa dla każdego skanu, dopóki nie wrócisz do ×1). Pierwszy zeskanowany produkt doda tyle sztuk.
- **Kod karty klienta** (numer identyfikatora) → klient zostaje dodany do rachunku.
- **Kod karty menedżera/właściciela** (9 cyfr, zaczyna się od 8) → gdy przy kasie pracuje sprzedawca, uprawnienia menedżera są podnoszone na ten paragon (przed zapłatą i po zapłacie, dopóki paragon nie zostanie zamknięty).
- Nieznany kod → telefon i kasa pokazują „Nieznany kod”.

Telefon zostaje podłączony, dopóki nie dotkniesz „Odłącz” (w kasie w oknie „Skaner” albo na telefonie). Zamknięcie okna „Skaner” w kasie nie rozłącza skanera.

**Gdzie to działa:**

- **Z Supabase (Realtime):** z dowolnego telefonu z internetem, także gdy iPad i telefon są w różnych sieciach.
- **W trybie lokalnym (bez kluczy):** w obrębie tej samej przeglądarki – otwórz `/skaner` w drugiej karcie tej samej przeglądarki (na komputerze) albo na iPadzie w drugiej karcie. To wygodny sposób na przetestowanie skanera bez Supabase.

**Jak działa 6-cyfrowy kod (prosto):** kasa losuje 6 cyfr i „nasłuchuje” na kanale o tej nazwie (np. `kasasklep-scan-482913`). Telefon, po wpisaniu kodu, woła „tu telefon” na tym samym kanale. Kasa odpowiada „tu kasa, jestem” i od tej pory telefon wysyła do niej zeskanowane kody. Kod jest tylko „adresem” do połączenia – kasa i telefon zapisują go w pamięci przeglądarki (localStorage), żeby parowanie przetrwało zamknięcie okna i odświeżenie strony. Kasowanie parowania następuje po dotknięciu „Odłącz”.

## Promocje i kategoria „Przeceny”

Menedżer i właściciel mają zakładkę **Promocje** (sprzedawca jej nie widzi). Promocje naliczają się automatycznie w koszyku i na paragonie, a produkty nimi objęte trafiają do kategorii **Przeceny** (druga kategoria na liście, zaraz po „Popularne”).

- **Na artykuł:** procent, kwota od sztuki, cena za N sztuk (np. „2 szt. za 5 zł”) albo **„kup N + M”** – osobno liczba sztuk N w pełnej cenie i osobno liczba dodatkowych sztuk M w promocji (np. 2+1, 2+2, 3+3, 2+3, 4+2); dla dodatkowych M sztuk do wyboru: gratis, za 1 grosz, procent taniej, za stałą cenę albo kwota taniej. Procent i kwota od sztuki działają zawsze albo od ilości sztuk (np. „przy 3 sztukach każda 20% taniej”).
  - W „kup N + M” rabat dotyczy dodatkowych M (najtańszych) sztuk, a liczą się pełne grupy po N+M sztuk: 2+1 gratis przy 5 sztukach to 1 grupa (2+1) i 2 sztuki w normalnej cenie; 3+3 gratis przy 7 sztukach to 6 sztuk w grupie (3+3) i 1 sztuka w normalnej cenie. Stare promocje 2+1 działają jak dotąd (M = 1). Promocja nie działa dla produktów na wagę.
- **Na zakupy (próg kwotowy):** od kwoty koszyka rabat procentowy albo kwotowy; zakres: wszystkie artykuły, tylko wybrana kategoria albo wszystkie oprócz wybranej kategorii.
- **Z kartą lojalnościową:** działa zawsze, gdy karta jest zeskanowana; rabat procentowy albo kwotowy na cały koszyk, wybrany produkt albo kategorię.

**Zasady łączenia promocji:**

1. Na pozycji działa najwyżej jedna promocja artykułowa – wygrywa największa. Promocja „kup N + M” liczy pełne grupy po N+M sztuk i jest jedną z promocji artykułowych.
2. Potem (gdy karta jest zeskanowana) promocje z kartą: procenty się sumują (maks. 100%), potem odliczane są kwoty.
3. Na końcu promocje na zakupy (próg): procenty się sumują (maks. 100%), kwoty schodzą po nich. Próg liczy się od wartości artykułów objętych promocją po wcześniejszych promocjach.
4. Rabaty ręczne (kategoria „Rabaty”, rabat niestandardowy) schodzą na końcu, po kolei.
5. Rabat na pozycji nigdy nie przekracza jej wartości.

## Automatyczne promocje (zakładka „Auto promocje”, właściciel)

- Przełącznik włącz/wyłącz. Ustawienia: ile nowych promocji system tworzy dziennie, maksymalny rabat procentowy i maksymalna kwota rabatu, rodzaje promocji do losowania (kup N + M gratis / za 1 grosz / procent taniej / stała cena / kwota taniej, procent od ilości, kwota taniej na sztuce, N sztuk za stałą cenę), zakres N i M, czas trwania w dniach (0 = bez terminu), maksymalna liczba skorzystań, wykluczone kategorie i produkty.
- System losuje produkty z bazy sklepu i tworzy promocje oznaczone w bazie jako systemowe (`promotions.source = 'auto'`, z dniem `auto_day`). Działają one w kasie tak samo jak ręczne (te same zasady łączenia, kafelki, „Przeceny”, można je wyłączyć lub usunąć).
- Automat uzupełnia zaległe dni (do 14) przy otwarciu kasy oraz raz dziennie z harmonogramu Vercel (`/api/cron/automation`, 4:00). Nie powtarza produktów z ostatnich 7 dni. Panel pokazuje statystyki: liczbę promocji systemowych, łączną liczbę użyć, użycia każdej promocji oraz przycisk ręcznego dodania promocji systemowej.
- Promocje systemowe są domyślnie wyłączone – po włączeniu i zapisaniu ustawień automat od razu tworzy dzisiejszą porcję.
- **Uprawnienia:** zakładkę „Auto promocje” widzi właściciel i menedżer. Menedżer ma podgląd tylko do odczytu (ustawienia, statystyki, promocje systemowe, licznik użyć, terminy) – bez przełączników, edycji, dodawania i usuwania. Zmiany może robić tylko właściciel, także w promocjach systemowych widocznych w zakładce „Promocje”. Uprawnienia są pilnowane w warstwie danych (`src/lib/automation-actions.ts`, `src/lib/permissions.ts`).

## Zmiana, praca i płace (zakładki „Zmiana” i „Płace”)

- **Otwieranie i zamykanie zmiany (zakładka „Zmiana”):** menedżer lub właściciel klika „Otwórz zmianę” (zapisuje się data, godzina i kto otworzył). W tym samym czasie może być otwarta tylko jedna zmiana. Kasa działa, dopóki zmiana jest otwarta. Menedżer zamyka zmianę przyciskiem „Zamknij zmianę” – system automatycznie kończy wtedy pracę obecnych osób.
- **Start i koniec pracy:** sprzedawca, menedżer i właściciel mają przycisk „Start pracy” i „Koniec pracy” (dla siebie). Zapisuje się start, koniec i liczba godzin; menedżerowi i właścicielowi godziny liczą się tak samo.
- **Przerwy („Przerwa” / „Wracam”):** system liczy czas przerwy i pokazuje, ile zostało (liczba przerw i minuty). Po wyczerpaniu limitu przycisk jest zablokowany. Czas przerwy nie liczy się do czasu pracy (praca = suma odcinków minus przerwy). Limity i pracę w odcinkach ustawia właściciel w zakładce „Płace” → „Ustawienia pracy i przerw” (domyślnie: 2 przerwy, łącznie 30 min, praca w odcinkach wyłączona).
- **Praca w odcinkach:** gdy właściciel włączy „Pracę w odcinkach”, w jednej zmianie można mieć kilka odcinków (Start/Koniec pracy kilka razy); po zamknięciu zmiany odcinki się sumują. Gdy wyłączona – liczy się jeden odcinek od Startu do Końca pracy.
- **Raport zmiany:** po zamknięciu zmiany menedżer widzi raport: ilu pracowników pracowało, ile godzin każdy (z przerwami), suma godzin, liczba paragonów, zarobek (gotówka/karta), rabaty, zwroty i kupony użyte w czasie zmiany. Menedżer może poprawić godziny i dodać notatkę, a potem klika „Oddaj raport”.
- **Decyzja właściciela:** po oddaniu raport widzi właściciel i ma 3 dni na zatwierdzenie albo odrzucenie (z powodem). Po 3 dniach raport pokazuje się jako „Po terminie” i dalej czeka na decyzję. Odrzucony raport wraca do menedżera (z powodem), który poprawia go i oddaje ponownie.
- **Płace:** właściciel w zakładce „Płace” ustala stawkę godzinową (dla pracowników, menedżerów i siebie) oraz premie i dodatki (dodawanie, edycja przez zmianę kwoty, usuwanie). Wyliczenie: godziny × stawka + premie i dodatki. Widać je przy raporcie zmiany i w zakładce „Płace” – rozliczenie za wybrany miesiąc (domyślnie bieżący), liczone z raportów oddanych i zatwierdzonych.
- **Uprawnienia:** menedżer widzi czas pracy i raporty, a płace pracowników tylko do wglądu (bez edycji stawek). Płace menedżerów i właściciela widzi i edytuje tylko właściciel. Sprzedawca widzi tylko siebie (swoją pracę, godziny i wyliczenie). „Podgląd raportów” nie ma dostępu do „Zmiany” ani „Płac”. Wszystko jest pilnowane też w warstwie danych (`src/lib/work-actions.ts`, `src/lib/permissions.ts`).

## Kupony (zakładka „Kupony”, właściciel)

- Kupon to karta dla konkretnego klienta programu lojalnościowego. Rodzaje: procent taniej, kwota taniej, stała cena za N sztuk, kup N + M gratis, produkt za darmo / za 1 grosz / za 1 zł (na wskazany produkt; przy automatycznym przydziale system losuje produkt).
- Ustawienia: włącz/wyłącz automatyczne przydzielanie, ile kuponów dziennie (losowym klientom z kartą), rodzaje kuponów, maksymalny rabat procentowy i kwotowy, ważność w dniach (1 dzień, 2 dni, dowolna liczba dni albo bez terminu). Właściciel widzi listę kuponów (aktywne, użyte, wygasłe, anulowane), może dodać kupon ręcznie wybranemu klientowi, anulować, przywrócić lub usunąć kupon.
- W kasie: po zeskanowaniu karty klienta (albo dodaniu go przez wyszukiwanie) z aktywnymi kuponami otwiera się okno z kuponami tego klienta. Wybór kuponu dodaje produkt objęty kuponem (jeśli trzeba) i nalicza rabat wspólną logiką promocji (te same zasady łączenia, rabat nie przekracza wartości pozycji). Przycisk „Kupony” w paragonie z liczbą dostępnych pozwala otworzyć okno ponownie. Okno można zamknąć bez użycia. Kupon działa tylko na ten paragon i tylko raz – po zapłacie oznacza się jako użyty; po terminie jest wygasły. Zwroty z rabatami działają tak jak dotąd.
- Kupony i automat są domyślnie wyłączone; po włączeniu i zapisaniu ustawień automat od razu przydziela dzisiejszą porcję. Zaległe dni uzupełnia przy otwarciu kasy oraz z harmonogramu Vercel.
- **Uprawnienia:** zakładkę „Kupony” widzi właściciel i menedżer. Menedżer ma podgląd tylko do odczytu (ustawienia, statystyki, lista kuponów, statusy, terminy) – bez dodawania, anulowania, przywracania i usuwania kuponów. Sprzedawca i „Podgląd raportów” nie mają dostępu do obu zakładek. Uprawnienia są pilnowane w warstwie danych (`src/lib/automation-actions.ts`).

**Jak działa kod kreskowy (prosto):** kod kreskowy to zapis ciągu cyfr w postaci czarnych kresek różnej szerokości. Na kartach lojalnościowych używamy formatu **Code 128**: każda cyfra numeru to inny układ kresek, a na końcu jest znak „stop”. Skaner (kamera + biblioteka ZXing) zamienia kreski z powrotem na ciąg cyfr i wysyła go do kasy. Kasa szuka produktu z takim kodem, a jeśli go nie ma – klienta z takim numerem.

**Karty menedżerów i właścicieli (podnoszenie uprawnień):** każdy menedżer i właściciel ma osobną kartę z kodem kreskowym (9 cyfr, zaczyna się od 8; osobny wygląd – fioletowa dla menedżera, złota dla właściciela). Karty drukuje się w zakładce **Karty lojalnościowe** w sekcji „Karty menedżerów i właścicieli” (pojedynczo albo arkuszem). Kasjer (sprzedawca) może zeskanować taką kartę skanerem telefonu, kamerą urządzenia albo wpisać kod ręcznie:

- **Przy kasie (przed zapłatą):** przycisk „Logowanie menedżera”. Uprawnienia działają tylko na ten koszyk/paragon: zmiana punktów klienta, rabat niestandardowy, włączanie/wyłączanie promocji tylko dla tego paragonu (zmiany nie zapisują się w ustawieniach sklepu), a także przeglądanie listy klientów programu i dodanie klienta do paragonu (szukanie po nazwisku albo numerze).
- **Po zapłacie (ekran paragonu):** zwrot pozycji lub całego paragonu od razu, zanim zamknie się ekran paragonu, oraz zmiana punktów klienta. Okno logowania ma obok wpisania kodu opcje „Skanuj kamerą urządzenia” i „Podłącz skaner (jednorazowo)” – skaner połączony jednorazowo odłącza się po zakończeniu tej czynności, a przy następnym kasowaniu kasjer podłącza go znowu. Jeśli skaner jest już połączony (zielona kropka), można nim skanować karty także po zakupach.
- **Koniec uprawnień:** po zapłacie i zamknięciu paragonu (albo przyciskiem „Zakończ”).

## Karty lojalnościowe do wydruku (Word)

Zakładka **Karty lojalnościowe** (właściciel):

- **Arkusz wszystkich klientów** – pobiera plik `.docx` z kartami wszystkich klientów (siatka 2 kolumny, na stronie A4 mieści się 8 kart z odstępami do wycięcia).
- **Pojedyncza karta** – przycisk przy wybranym kliencie pobiera plik `.docx` z jedną kartą.
- Karta to zaokrąglony prostokąt: u góry nazwa sklepu, w środku kod kreskowy (Code 128 z numeru konta), pod nim numer, imię i nazwisko oraz „1 punkt = 1 zł rabatu”.
- **Karty menedżerów i właścicieli** są niżej na tej samej stronie: osobne karty z 9-cyfrowym kodem (fioletowa dla menedżera, złota dla właściciela), do pobrania pojedynczo albo arkuszem.
- Plik otwórz w Wordzie lub LibreOffice Writer i wydrukuj na A4 (skala 100%).

Karty są obrazkami wstawionymi do dokumentu, więc wyglądają tak samo w każdym programie.

## Raporty (właściciel i „Podgląd raportów”)

Filtry: **Dziś**, **Tydzień** (od poniedziałku), **Miesiąc**, **Wszystko**, **Zakres dat** (od–do).

- Sprzedaż łącznie, liczba paragonów, średni paragon, sprzedaż po zwrotach.
- **VAT w rozbiciu na stawki** (23%, 8%, 5%, 0%, zw.): sprzedaż brutto i netto, VAT od sprzedaży, zwroty brutto, VAT od zwrotów, VAT do zapłaty.
- Płatności kartą i gotówką, stan gotówki w kasie (sprzedaż gotówkowa minus zwroty gotówkowe).
- Zwroty: razem, w punktach, w gotówce.
- Punkty: naliczone, użyte do zapłaty, zwrócone przy zwrotach, łączne saldo klientów.
- Najlepiej sprzedające się produkty (ilość sprzedana minus zwrócona).
- Sprzedaż w czasie (wykres słupkowy: godziny dla „Dziś”, dni dla dłuższych okresów).
- Liczba klientów i nowych klientów w okresie.

## Produkty i zdjęcia

- Katalog źródłowy: `scripts/catalog/*.mjs` (16 kategorii, 318 pozycji bazowych → 1489 produktów po rozwinięciu marek i odmian).
- `scripts/fetch-images.mjs` pobiera zdjęcia z **Wikimedia Commons** (wolne licencje), przycina do 200×200 px i zapisuje jako WebP (~7–11 kB każde). Uruchomienie: `npm run images:fetch` (można wznawiać, gotowe pliki są pomijane).
- `scripts/generate-products.mjs` tworzy `src/data/seed-catalog.json` (nazwy, ceny, VAT, kody EAN-13, przypisanie zdjęć). Uruchomienie: `npm run products:generate`.
- Źródła i licencje wszystkich zdjęć: [`docs/ZDJECIA.md`](docs/ZDJECIA.md).
- Właściciel/menedżer może w panelu „Produkty” dodawać, edytować i usuwać produkty, zmieniać kategorie, dodawać rabaty sklepu i skanować kod kreskowy kamerą. Zdjęcie produktu można wgrać z pliku (jest automatycznie zmniejszane do 200×200).

## Testy

```bash
npm test           # testy jednostkowe (vitest): koszyk, rabaty, VAT, punkty, zwroty, promocje (także N+M), automat promocji i kuponów, backfill zaległych dni, kupon w koszyku, Code 128, EAN-13, SHA-256, raporty, zmiana i praca (czas, przerwy, odcinki, raport, 3 dni, płace, uprawnienia)
npm run typecheck  # TypeScript
```

Dodatkowo jest scenariusz w przeglądarce (Playwright, Chromium): `npm run e2e` przy uruchomionym `npm start`.
Przechodzi przez: logowanie sklepu, PIN, dodawanie kafelków, ×3, produkt na wagę, klienta, rabat, płatność gotówką z punktami, wydruk paragonu, skaner (kod 6-cyfrowy, skan produktu, skan karty, wiele sztuk), pobranie pliku .docx, zwrot w punktach i panel administratora.
Playwright nie jest potrzebny do działania aplikacji – to tylko narzędzie do sprawdzania.

## Struktura projektu

```
src/app/            strony: / (start), /sklep, /kasa, /admin, /skaner
src/components/     interfejs: PinLogin, ui, ReceiptView, CameraModal, pos/* (SaleTab, panele)
src/lib/            logika: types, money, cart, reports, barcode, hash, cards, scan-link, backend (lokalny + Supabase)
src/data/           seed-catalog.json (1489 produktów)
public/images/      zdjęcia produktów (WebP 200×200) + placeholder.svg
supabase/           schema.sql (tabele, polityki, konto admina, sklep demo) i seed.sql (produkty demo)
scripts/            katalog produktów, pobieranie zdjęć, generator danych, seed Supabase, test e2e
docs/               ZDJECIA.md (źródła zdjęć), screenshots/
```

## Czego potrzebuję od Sawrka

1. **Darmowe konto Supabase** i projekt (region np. Frankfurt).
2. Z **Project Settings → API Keys**: `Project URL` oraz klucz publiczny **publishable** (`sb_publishable_...`; w starszych projektach `anon public`). Klucz tajny (`sb_secret_...` / `service_role`) jest opcjonalny i tylko do szybszego seedowania z terminala.
3. Po wgraniu `schema.sql` i `seed.sql` w Supabase: włączenie Realtime (Database → Replication → Realtime).
4. Konto GitHub i Vercel do wdrożenia (instrukcja wyżej) oraz zmianę haseł demo po pierwszym uruchomieniu.

Klucze wklej do `.env.local` lokalnie oraz do Environment Variables w Vercel. Nie wysyłaj ich czatem i nie dodawaj klucza tajnego (`sb_secret_...` / `service_role`) do Vercel.

## Co jest sprawdzone, a czego nie

**Sprawdzone:**

- `npm run build` i `npm run typecheck` przechodzą.
- 29 testów jednostkowych przechodzi.
- Scenariusz w przeglądarce (Chromium, okno 1180×820 jak iPad w poziomie, telefon 390×844) w trybie lokalnym: logowanie, kasa, koszyk, waga, klient, rabat, płatność gotówką z punktami, paragon i wywołanie wydruku, skaner w drugiej karcie (połączenie kodem, skan produktu, karty klienta, wiele sztuk), pobranie pliku Word (sprawdzony strukturalnie: 6 kart, 3 tabele), zwrot w punktach, panel administratora. Konsola bez błędów.
- Wygląd oceniony na zrzutach ekranu z testu (kilka w `docs/screenshots/`).

**Niesprawdzone (nie miałem danych dostępowych ani urządzeń):**

- Tryb Supabase – kod jest napisany, ale nie uruchamiałem go na prawdziwym projekcie (brak kluczy). Pierwsze uruchomienie z Supabase warto zrobić razem i sprawdzić logowanie, paragon i Realtime.
- Skanowanie kamerą na prawdziwym telefonie (w teście nie ma kamery – sprawdzona została część bez kamery: łączenie z kasą i wysyłanie kodów). Pamiętaj: kamera w przeglądarce wymaga HTTPS (Vercel) albo `localhost`.
- Druk na prawdziwej drukarce termicznej 58 mm (sprawdzone tylko wywołanie okna drukowania i obszar wydruku; wygląd na papierze zależy od drukarki i sterownika).
- Długotrwałe używanie z wieloma urządzeniami naraz (Supabase nie ma transakcji przy kasie – przy jednoczesnej sprzedaży na dwóch kasach numer paragonu mógłby się powtórzyć; dla jednej kasy na sklep to bez znaczenia).


## Status BankSawrk

BankSawrk ma nową implementację na gałęzi `iris/bank-ui-completion`. Nie została wdrożona. Produkcja działa na starszej wersji opisanej wcześniej w tym README. Nowa wersja wymaga jawnego `NEXT_PUBLIC_SUPABASE_URL` i `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Do lokalnych testów użyj wyłącznie syntetycznego mocka pod adresem loopback, osobnego klucza testowego, `BANK_API_KEY` testowego oraz `BANK_APP_URL` wskazującego lokalny bank. Brak konfiguracji nie oznacza bezpiecznego trybu demo. Nie wskazuj testów na Kasa2.

Zapis banku korzysta z warunkowego PATCH i zwraca 409 przy konflikcie zgodnych zapisów. Aktualne RLS w `supabase/bank.sql` nadal daje anon pełny dostęp do `bank_records`, a proxy kasy nie sprawdza roli użytkownika. Ta gałąź wymaga auth, RLS, serwerowej kontroli uprawnień i idempotencji przed użyciem z realnymi danymi. Nie resetuj starego JSON. Plan migracji zachowującej źródło i testów kopii opisuje `PLAN.md`.
