# Checkpoint 2.2 — finalizacja sprzedaży w starym POS przez /api/kasa-sale

**Stan: 2 stycznia 2027 (Europe/Warsaw).** Etap 2.2 z `PLAN-KONTYNUACJI-CARDPAY-PODATKI.md`. UI kasy pozostało stare (stan 06ee03e), bez zmian wyglądu i bez usuwania funkcji.

## Zrobione
- `SaleTab.tsx`finalizuje sprzedaż przez `/api/kasa-sale`: gotówka i zwykła płatność kartą/kodem BankSawrk.
  - Gotówka: akcja `sale` (serwer liczy ceny, promocje, rabaty sklepu, rabat niestandardowy, wyłączenie promocji, kupon, punkty, kwotę i numer paragonu).
  - BankSawrk: `checkout-reserve` → `checkout-charge` → `checkout-status` przy błędzie; ta sama operacja i ten sam `idempotency-key` przy ponowieniu.
  - Po udanym zapisie klient nie zapisuje już paragonu, punktów, licznika, promocji ani kuponu przez legacy `Backend` — tylko aktualizuje swój stan z odpowiedzi serwera.
- `kasa-sale-server.ts`: obsługa `applied` (rabaty sklepu i `cus_...`), `promoOff` i zgód menedżera przy finalizacji. Serwer sprawdza zakres i skrót koszyka oraz zużywa zgodę jednorazowo (`kasa_pin_discount_consume`) przed zapisem gotówki lub rezerwacją banku. Zwykły koszyk nie wymaga zgody. Odmowa/konflikt nie tworzy paragonu.
- Ponowienie tej samej operacji zwraca zapisany wynik (`kasa_pin_sale_result` / istniejąca rezerwacja) i nie zapisuje paragonu drugi raz. Awaria odpowiedzi banku lub zapisu po pobraniu środków zostawia `pending`; ponowienie z tym samym `idempotency-key` dociąga wynik bez drugiego obciążenia.
- `SaleModals2.tsx`: płatność BankSawrk wywołuje serwerowy checkout zamiast bezpośredniego `bankPay` w przeglądarce.
- `SaleTab.tsx`: naprawiono nagłówek `x-bank-request` przy zgodzie menedżera (`/api/kasa-discount-approval`), przez co potwierdzanie wyjątków z UI faktycznie przechodzi walidację źródła.
- Nowy klient `src/lib/kasa-sale-client.ts` (wspólne wywołanie `/api/kasa-sale` z błędami HTTP).
- Brak nowej migracji SQL — używane są istniejące funkcje `kasa_pin_sale_*`, `kasa_pin_checkout_*` i `kasa_pin_discount_*`.

## Sprawdzenia
- `npx tsc --noEmit` OK.
- `npx vitest run`: 15 plików, 178 testów OK (w tym 11 nowych syntetycznych `kasa-sale-flow.test.ts`: gotówka, zwykła karta BankSawrk, zgoda rabatu i wyłączenia promocji, ponowienie/awaria odpowiedzi banku, awaria zapisu po pobraniu, odmowa banku, konflikt równoległy).
- `npm run build` OK.

## Wdrożenie
- Commit kodu: `648c5df5a6efd47cb48b0692d8217ced483275b2` na `main`.
- Wdrożono na produkcję kasy (`kasasklep.vercel.app`) z tego SHA: `dpl_CyDrafx9QbTuLD2JYXMW4QSUp2Mn`, READY, promowany po smoke.
- Smoke: `/`, `/sklep`, `/kasa` → 200; `/api/kasa-db` czyta publiczne sklepy i pracowników; `/api/kasa-sale` bez sesji → 401.

## Nie sprawdzono / pozostało
- Brak ręcznego logowania PIN-em i ręcznej sprzedaży na produkcji (brak testów funkcjonalnych po stronie człowieka).
- Płatność powiązanym kontem lojalnościowym (`confirmLoyalty`) nadal najpierw obciąża bank przez `bankChargeLoyalty`, a dopiero potem zapisuje paragon przez serwer; nie jest objęta rezerwacją checkout.
- Zgoda jest zużywana tuż przed zapisem gotówki lub rezerwacją banku; w rzadkim konflikcie po zużyciu (np. równoległy zapis) trzeba potwierdzić wyjątek ponownie.
- Zwroty po zapłacie w starym POS nadal korzystają z legacy `Backend` (poza zakresem 2.2).
- Fikcyjny przycisk karty pozostał (do usunięcia w 2.3 po CardPay).
- Znany przypadek historycznej płatności z 2040-06-24 nadal wymaga osobnego uzgodnienia.
