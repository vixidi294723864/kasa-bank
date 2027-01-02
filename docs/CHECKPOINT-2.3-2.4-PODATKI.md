# Checkpoint 2.3–2.4 i podatki (2 stycznia 2027)

## Zrobione
### 2.3 CardPay
- Bank `/api/kasa/checkout` obsługuje `method: "cardpay"` z `loyaltyCardNumber`; używa istniejącego powiązania i `payByLoyalty`, zapisuje w dzienniku `method`, `receiptId`, `originalAccountId`, `loyaltyCardNumber`.
- Kasa: rezerwacja CardPay wymaga wybranego klienta, zgodności numeru karty z klientem i potwierdzonego powiązania w banku; więź rezerwacji jest podpisana HMAC i sprawdzana przy obciążeniu.
- UI: przycisk `CardPay` tylko gdy serwer banku potwierdzi powiązanie; płatność idzie przez rezerwację i idempotentny checkout. Usunięto fikcyjny przycisk symulowanej karty dla nowych sprzedaży. Historyczne `payment: "card"` nie jest mapowane na CardPay (rozpoznawane po dzienniku banku).
### 2.4 Zwrot „Na kartę”
- Bank: `cardpay-info` i `cardpay-refund`; zwrot tylko na `originalAccountId` z dziennika, częściowy do kwoty zapłaty, idempotencja i blokada przekroczenia.
- Kasa: `cardpay-info` / `cardpay-refund` w `/api/kasa-sale`; kwota liczona z pozycji paragonu i wcześniejszych zwrotów; zapis dopiero po potwierdzeniu banku; retry z tym samym `operation` nie przelewa drugi raz.
- UI zwrotów: trzecia opcja „Na kartę (CardPay)” tylko dla potwierdzonych paragonów CardPay; historia pokazuje CardPay.
### 3. Podatki i gotówka
- `settleKasaCash`: trwałe `receiptIds`/`refundIds`, wiele rozliczeń w dniu, ręczne `manual: true`, automatyczne dopiero po 23:59 czasu banku, ochrona przed ponownym rozliczeniem źródeł, 12% od netto, podatek przekazany na rachunek podatkowy, w historii brutto/VAT/podatek/netto. Dawne rozliczenia bez ID źródeł traktowane jako zamknięte dni.
- `/api/kasa/cash-settlement` (GET/POST): `cashOnHand`, `settled`, rozliczenie ręczne; GET przez proxy dozwolone dla ról właściciel/menedżer własnego sklepu.
- Panel Podatki: „Obecna ilość gotówki w kasie” + „Rozlicz teraz”, historia rozliczeń, PIT gotówki nie do ręcznej płatności, PIT karty/CardPay ręczny (z uwzględnieniem zwrotów), zapłacony okres nie jest nadpisywany.

## Migracja SQL do zastosowania w Supabase Kasa2
```sql
begin;
alter table public.refunds drop constraint if exists refunds_method_check;
alter table public.refunds
  add constraint refunds_method_check check (method in ('points', 'cash', 'cardpay'));
commit;
```
Plik: `supabase/refunds-cardpay-method.sql`. Nie stosować ponownie `supabase/kasa-pin-discount-approval.sql`.

## Testy
- Kasa: 15 plików / 179 testów OK, typecheck OK, build OK.
- Bank: 9 plików / 50 testów OK, typecheck OK, build OK.

## Wdrożenie
- Kod: `3562bad96487481e8f43a021c13948beb652359e` na `main`.
- Kasa: `dpl_FD2g1fStgPmPNBGcdk49g4s9dFfk`, READY, promowany; `kasasklep.vercel.app` na tym wdrożeniu. Smoke: `/`, `/sklep`, `/kasa` = 200; `/api/kasa-sale` bez sesji = 403.
- Bank: `dpl_6D7MXbQY1M1ZaxCRJ56K5KBi85Nd`, READY, promowany; `banksawrk.vercel.app` na tym wdrożeniu. Smoke: `/`, `/bankomat` = 200; `/api/kasa/ping` bez klucza = 401.
- `vercel inspect` nie zwrócił metadanych `githubCommitSha` w JSON, ale oba wdrożenia zbudowano z lokalnego `HEAD` = `3562bad`; poprzednie `--meta githubCommitSha` przyjęte.

## Ograniczenia
- Nie sprawdzono ręcznie UI ani płatności na produkcji (zakaz testów funkcjonalnych/produkcyjnych).
- **Najpierw zastosuj migrację SQL przed pierwszym zwrotem CardPay.** Bez niej bank wykona przelew zwrotny, a zapis zwrotu w `refunds` zostanie odrzucony przez constraint `refunds_method_check`. Płatności CardPay, zwroty cash/punkty i rozliczenie gotówki nie wymagają tej migracji.
- Nie sprawdzono ręcznie nowego panelu gotówki ani przycisków CardPay/zwrotu w przeglądarce.
