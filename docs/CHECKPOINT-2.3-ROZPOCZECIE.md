# Checkpoint po 2.2 — start 2.3 przerwany limitem czasu

**Stan: 2 stycznia 2027, 01:56 (Europe/Warsaw).** Twardy limit 02:10 nie pozwolił bezpiecznie ukończyć, przetestować i wdrożyć etapu 2.3. Nie rozpoczęto zmian w kodzie; `main` i produkcja kasy pozostają na sprawdzonym stanie.

## Stan
- `main`: `82dc51f` (dokumentacja) po kodzie `648c5df` (2.2).
- Produkcja kasy: `dpl_CyDrafx9QbTuLD2JYXMW4QSUp2Mn`, READY, SHA `648c5df5a6efd47cb48b0692d8217ced483275b2`.
- Testy przed przerwaniem: 178/178, typecheck OK, build OK (z etapu 2.2).
- Nie wypychano lokalnego szkicu `1391122`.

## Ustalenia do 2.3 (CardPay)
- Bank ma `payByLoyalty` i akcję `/api/bank/loyalty-charge`, ale `/api/kasa/checkout` obsługuje obecnie tylko `method: "card" | "code"`. CardPay przez trwałą rezerwację wymaga dodania metody `cardpay` (albo osobnej akcji) w bankowym checkout oraz w `bankCheckout` kasy.
- Serwer kasy musi powiązać CardPay z wybranym klientem z rezerwacji (numer karty lojalnościowej) i nie może pozwolić na obciążenie powiązanego rachunku innego klienta.
- Trzeba rozstrzygnąć oznaczenie paragonu CardPay tak, aby historyczne `payment: "card"` nie było mapowane na CardPay (2.4). Obecny `kasa_pin_checkout_reserve` wymusza `payment = 'card'`.
- Fikcyjny przycisk karty pozostał w `SaleModals2.tsx`; usunąć dopiero po wdrożeniu i sprawdzeniu bezpiecznych płatności BankSawrk + CardPay.

## Dalsza kolejność
1. Dokończyć 2.3 (CardPay z potwierdzonym powiązaniem, rezerwacja i idempotencja, testy syntetyczne; decyzja o przycisku fikcyjnej karty).
2. 2.4: zwrot „Na kartę” na pierwotny rachunek z dziennika płatności, kwota z paragonu, częściowe zwroty, blokada retry, wąska migracja `refunds_method_check` (nie uruchamiać ponownie `kasa-pin-discount-approval.sql`).
3. Sekcja 3: podatek dochodowy od gotówki 12% od netto przy rozliczeniu, PIT od CardPay/karty w Podatkach ręcznie, panel „Obecna ilość gotówki w kasie” + „Rozlicz teraz”, automatyczne 23:59 wg zegara banku, trwałe identyfikatory źródeł, brak podwójnego rozliczenia.
