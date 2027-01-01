# Plan na pozniej: powiazanie karty lojalnosciowej sklepu z kontem w banku

Zapisane od Sawrka 2027-01-01. Do zrobienia po kasie i po windykacji banku.

## Cel
Klient sklepu, ktory ma karte lojalnosciowa, moze powiazac swoje konto bankowe z ta karta.
Powiazanie zaklada menedzer w sklepie. Wtedy przy zakupach wystarczy zeskanowac karte
lojalnosciowa i klient moze od razu zaplacic powiazanym kontem bankowym. Platnosc schodzi
automatycznie, bez podawania PIN-u do karty i bez terminala.

## Zasady
- Powiazanie robi menedzer (nie kasjer).
- Powiazanie wymaga podania danych karty bankowej i PIN-u karty.
- Bank weryfikuje dane karty i PIN. Jezeli sa dobre, karta zostaje powiazana z karta lojalnosciowa.
- Dane karty nie sa zapisywane w sklepie.
- Przy platnosci karta lojalnosciowa wskazuje powiazane konto bankowe. Bank obciaza to konto
  kwota paragonu i potwierdza platnosc. Klient nie wpisuje wtedy PIN-u.
- Zwrot idzie z powrotem na to samo konto bankowe.
- Brak srodkow albo brak powiazania: kasjer wraca do zwyklej platnosci.
- Menedzer moze powiazanie zdjac.
- PIN karty jest weryfikowany w banku, nie w sklepie. Sklep dostaje tylko wynik weryfikacji.

## Wymagane zmiany
- Bank: akcje API do weryfikacji karty z PIN-em, powiazania karty lojalnosciowej z kontem,
  zdjecia powiazania, obciazenia konta na kwote paragonu i zwrotu. Wszystko z audytem.
- Kasa: panel menedzera do powiazania karty, przy platnosci wybor platnosci powiazanym kontem
  po zeskanowaniu karty lojalnosciowej.
- Testy kodu: weryfikacja karty, brak srodkow, zwrot, zdjecie powiazania.
