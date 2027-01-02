"use client";

// Główny ekran sprzedaży: kafelki produktów, kategorie (Popularne, Przeceny, …), koszyk i płatność.
// Na iPadzie w poziomie (lg): produkty po lewej (większa część), paragon po prawej (ok. 1/3).
// Na telefonie w pionie: produkty na górze, paragon na dole o stałej wysokości z przewijaną listą pozycji.
import {
  ArrowRight,
  BadgePercent,
  ChevronDown,
  KeyRound,
  Minus,
  Plus,
  Scale,
  ScanBarcode,
  Search,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Ticket,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CameraModal } from "@/components/CameraModal";
import { Alert, Badge, Btn, Field, Input, Modal, cx, EmptyState } from "@/components/ui";
import { approvalsCoverCart, cartDigest, normalizeScope, requiredScopes, scopeKey, type CartSnapshot, type DiscountScope } from "@/lib/discount-approval";
import {
  addToCart,
  appliedFromDiscount,
  computeReceiptRefund,
  computeTotals,
  discountLabel,
  pointsForAmount,
  removeLine,
  roundQty,
  setLineQty,
  toReceiptItems,
  type CartLine,
} from "@/lib/cart";
import { newId, sixDigitCode } from "@/lib/ids";
import { KasaSaleError, postKasaSale } from "@/lib/kasa-sale-client";
import { fmtPln, fmtPoints, round2 } from "@/lib/money";
import { normalizeScanned } from "@/lib/barcode";
import { openScanLink, type ScanLink } from "@/lib/scan-link";
import { scannerPairing } from "@/lib/scan-session";
import { activeCouponsFor, couponIsActive, couponToPromotion } from "@/lib/coupons";
import { isPromoUsable, productsWithPromo, tilePromo } from "@/lib/promotions";
import { isManagerRole, managerCardCode } from "@/lib/staff-card";
import { normalizeWorkSettings, workGate } from "@/lib/work";
import { loadOvertimeGrants, loadWorkSettings } from "@/lib/work-actions";
import type { OvertimeGrant, Shift, WorkSettings } from "@/lib/types";
import {
  ROLE_LABEL,
  type AppliedDiscount,
  type Coupon,
  type Customer,
  type Product,
  type Promotion,
  type Receipt,
  type Refund,
  type RefundItem,
  type Staff,
} from "@/lib/types";
import { canManageProducts, type PosCtx } from "./ctx";
import { CouponModal } from "./CouponModal";
import { CustomerModal, DiscountModal, WeightModal } from "./SaleModals";
import { PaymentModal, ReceiptModal, ScannerModal, type BankPaymentInput, type PaymentResult, type ScanAck } from "./SaleModals2";
import { ManagerLoginModal, PointsModal, ReceiptActionsPanel } from "./SaleManager";

const QTY_OPTIONS = [1, 2, 3, 6, 12];

export function SaleTab({ pos }: { pos: PosCtx }) {
  const { backend, store, setStore, staff, staffList, products, categories, discounts, promotions, customers, setCustomers, coupons, setCoupons, setPromotions, setReceipts, setRefunds, toast } = pos;
  const isManagerial = canManageProducts(staff);
  const needsElevation = staff.role === "seller";

  const [lines, setLines] = useState<CartLine[]>([]);
  const [applied, setApplied] = useState<AppliedDiscount[]>([]);
  const [customerId, setCustomerId] = useState<string | null>(null);
  // Kupon wybrany na ten paragon (jeden kupon na paragon).
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [showCoupons, setShowCoupons] = useState(false);
  // Zegar do wygasania promocji i kuponów w trakcie pracy kasy.
  const [nowMs, setNowMs] = useState(() => Date.now());
  // Stan zmiany i pracy – brama kasy: kto może teraz korzystać z kasy.
  const [workShift, setWorkShift] = useState<Shift | null>(null);
  const [workSettings, setWorkSettings] = useState<WorkSettings>(() => normalizeWorkSettings(null));
  const [overtimeGrants, setOvertimeGrants] = useState<OvertimeGrant[]>([]);
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState<string>("popularne");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(60);

  const [weightProduct, setWeightProduct] = useState<Product | null>(null);
  const [showCustomer, setShowCustomer] = useState(false);
  const [showDiscount, setShowDiscount] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [doneReceipt, setDoneReceipt] = useState<Receipt | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [scannerCode, setScannerCode] = useState("");
  const [scannerConnected, setScannerConnected] = useState(false);
  const [scannerAcks, setScannerAcks] = useState<ScanAck[]>([]);
  const [flash, setFlash] = useState<{ ok: boolean; text: string; id: number } | null>(null);
  // Uprawnienia menedżera/właściciela podniesione kartą – tylko na jeden paragon.
  const [elevated, setElevated] = useState<Staff | null>(null);
  // Promocje wyłączone tylko na ten paragon (nie zmieniają ustawień sklepu).
  const [promoOff, setPromoOff] = useState<Set<string>>(() => new Set());
  const [managerLogin, setManagerLogin] = useState<"cart" | "receipt" | null>(null);
  const [managerCamera, setManagerCamera] = useState(false);
  // Zgody menedżera na rabat niestandardowy lub wyłączenie promocji – ważne 2 minuty, jednorazowe.
  const [approvals, setApprovals] = useState<{ id: string; scope: DiscountScope; cartDigest: string }[]>([]);
  const [pendingApproval, setPendingApproval] = useState<{
    scope: DiscountScope;
    digest: string;
    nextApplied: AppliedDiscount[];
    nextPromoOff: Set<string>;
  } | null>(null);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [approvalError, setApprovalError] = useState("");
  const [oneTimeScanner, setOneTimeScanner] = useState(false);
  const [pointsFor, setPointsFor] = useState<Customer | null>(null);

  const canCustom = isManagerial || Boolean(elevated);
  // Listę klientów mogą przeglądać menedżer/właściciel oraz kasjer z podniesionymi uprawnieniami (tylko na ten paragon).
  const canBrowse = isManagerial || Boolean(elevated);

  // Referencje dla funkcji wołanych z zewnątrz (skaner) – zawsze aktualne dane.
  const linesRef = useRef(lines);
  const qtyRef = useRef(qty);
  const productsRef = useRef(products);
  const customersRef = useRef(customers);
  const couponsRef = useRef(coupons);
  const appliedCouponRef = useRef(appliedCoupon);
  const doneReceiptRef = useRef(doneReceipt);
  const staffListRef = useRef(staffList);
  const staffRef = useRef(staff);
  const managerLoginRef = useRef(managerLogin);
  const oneTimeScannerRef = useRef(oneTimeScanner);
  linesRef.current = lines;
  qtyRef.current = qty;
  productsRef.current = products;
  customersRef.current = customers;
  couponsRef.current = coupons;
  appliedCouponRef.current = appliedCoupon;
  doneReceiptRef.current = doneReceipt;
  staffListRef.current = staffList;
  staffRef.current = staff;
  managerLoginRef.current = managerLogin;
  oneTimeScannerRef.current = oneTimeScanner;

  const linkRef = useRef<ScanLink | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phoneSeenTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const customer = customers.find((c) => c.id === customerId) ?? null;

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 10000);
    return () => clearInterval(t);
  }, []);

  const loadWorkState = useCallback(async () => {
    try {
      const [shifts, ws, grants] = await Promise.all([
        backend.listShifts(store.id),
        loadWorkSettings(backend, store.id),
        loadOvertimeGrants(backend, store.id),
      ]);
      const open = shifts.filter((s) => !s.closedAt).sort((a, b) => b.openedAt.localeCompare(a.openedAt))[0] ?? null;
      setWorkShift(open);
      setWorkSettings(ws);
      setOvertimeGrants(grants);
      setNowMs(Date.now());
    } catch {
      // błąd odczytu nie może zablokować ekranu sprzedaży
    }
  }, [backend, store.id]);

  useEffect(() => {
    void loadWorkState();
    const t = setInterval(() => void loadWorkState(), 15000);
    const onFocus = () => void loadWorkState();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadWorkState]);

  const gate = useMemo(
    () => workGate(workShift, staff, workSettings, overtimeGrants, nowMs),
    [workShift, staff, workSettings, overtimeGrants, nowMs],
  );
  const gateRef = useRef(gate);
  gateRef.current = gate;

  const showFlashRef = useRef<(ok: boolean, text: string) => void>(() => {});
  /** Zwraca true, gdy akcja jest zablokowana (i pokazuje czytelny komunikat). */
  const blockIfCannotUse = useCallback((okMsg?: string) => {
    const g = gateRef.current;
    if (g.ok) return false;
    const reason = g.reason ?? "Nie możesz teraz korzystać z kasy.";
    showFlashRef.current(false, reason);
    if (okMsg) showFlashRef.current(false, `${reason} ${okMsg}`);
    return true;
  }, []);

  // Promocje działające teraz (włączone, nie wygasłe, z niewyczerpanym limitem) + kupon na ten paragon.
  const usablePromos = useMemo(
    () => promotions.filter((p) => isPromoUsable(p, nowMs) && !promoOff.has(p.id)),
    [promotions, promoOff, nowMs],
  );
  const couponPromo = useMemo(
    () => (appliedCoupon && couponIsActive(appliedCoupon, nowMs) ? couponToPromotion(appliedCoupon, products) : null),
    [appliedCoupon, products, nowMs],
  );
  const effectivePromos = useMemo(
    () => (couponPromo ? [...usablePromos, couponPromo] : usablePromos),
    [usablePromos, couponPromo],
  );
  const totals = useMemo(
    () => computeTotals(lines, applied, effectivePromos, Boolean(customerId), nowMs),
    [lines, applied, effectivePromos, customerId, nowMs],
  );
  const customerCoupons = useMemo(
    () => (customerId ? activeCouponsFor(coupons, customerId, nowMs) : []),
    [coupons, customerId, nowMs],
  );

  const sortedCategories = useMemo(() => [...categories].sort((a, b) => a.order - b.order), [categories]);

  const popular = useMemo(() => {
    const withPhoto = products.filter((p) => p.barcode);
    return withPhoto
      .map((p, i) => ({ p, k: (i * 2654435761) >>> 0 }))
      .sort((a, b) => a.k - b.k)
      .slice(0, 48)
      .map((x) => x.p);
  }, [products]);

  // Kategoria „Przeceny”: produkty z aktywną promocją na artykuł albo z promocją z kartą.
  const discounted = useMemo(() => {
    const ids = productsWithPromo(products, effectivePromos);
    return products.filter((p) => ids.has(p.id));
  }, [products, effectivePromos]);

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length >= 2) {
      return products.filter((p) => p.name.toLowerCase().includes(q) || (p.barcode && p.barcode.includes(q)));
    }
    if (tab === "popularne") return popular;
    if (tab === "przeceny") return discounted;
    return products.filter((p) => p.categoryId === tab);
  }, [products, search, tab, popular, discounted]);

  useEffect(() => {
    setLimit(60);
  }, [tab, search]);

  const showFlash = useCallback((ok: boolean, text: string) => {
    setFlash({ ok, text, id: Date.now() });
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 2600);
  }, []);
  showFlashRef.current = showFlash;

  /* ------------------------------ koszyk ------------------------------ */

  const addProduct = useCallback((product: Product, count: number) => {
    if (blockIfCannotUse()) return;
    const next = addToCart(linesRef.current, product, count);
    linesRef.current = next;
    setLines(next);
  }, [blockIfCannotUse]);

  // Wybór klienta: jeśli ma aktywne kupony, od razu pokazujemy okno kuponów (bez kuponów – nic nie wyskakuje).
  const selectCustomer = useCallback((c: Customer | null) => {
    setCustomerId(c?.id ?? null);
    setAppliedCoupon((cur) => (cur && cur.customerId !== c?.id ? null : cur));
    if (!c) {
      setAppliedCoupon(null);
      setShowCoupons(false);
      return;
    }
    const available = activeCouponsFor(couponsRef.current, c.id);
    setShowCoupons(available.length > 0);
  }, []);

  function applyCoupon(c: Coupon) {
    if (blockIfCannotUse()) return;
    const prod = c.productId ? products.find((p) => p.id === c.productId) ?? null : null;
    const needsProduct = c.type !== "percent" && c.type !== "amount";
    if (needsProduct && !prod) {
      showFlash(false, "Produkt z tego kuponu nie istnieje już w sklepie.");
      return;
    }
    if (prod) {
      const count =
        c.type === "bundle_price"
          ? Math.max(1, Math.floor(Number(c.minQty ?? 2) || 2))
          : c.type === "next_free"
            ? Math.max(1, Math.floor(Number(c.minQty ?? 2) || 2)) + Math.max(1, Math.floor(Number(c.extraQty ?? 1) || 1))
            : 1;
      addProduct(prod, count);
    }
    setAppliedCoupon(c);
    setShowCoupons(false);
    showFlash(true, `Kupon naliczony: ${c.name}`);
  }

  function tapProduct(p: Product) {
    if (blockIfCannotUse()) return;
    if (p.byWeight) {
      setWeightProduct(p);
      return;
    }
    addProduct(p, Math.floor(qty));
  }

  function onWeightAdd(kg: number) {
    if (blockIfCannotUse()) return;
    if (!weightProduct) return;
    addProduct(weightProduct, kg);
    setWeightProduct(null);
  }

  const subtotalNow = totals.subtotal;

  function applyDiscount(d: (typeof discounts)[number]) {
    if (blockIfCannotUse()) return;
    setApplied((prev) => (prev.some((a) => a.key === d.id) ? prev : [...prev, appliedFromDiscount(d)]));
  }

  function cartSnapshotFor(nextApplied: AppliedDiscount[], nextPromoOff: Set<string>, nextLines = lines, nextCustomerId = customerId): CartSnapshot {
    return {
      lines: nextLines.map((l) => ({ productId: l.productId, qty: l.qty })),
      customerId: nextCustomerId,
      applied: nextApplied.map((a) => ({ key: a.key, name: a.name, type: a.type, value: a.value })),
      promoOff: [...nextPromoOff],
    };
  }

  function requestApproval(scope: DiscountScope, nextApplied: AppliedDiscount[], nextPromoOff: Set<string>) {
    const snapshot = cartSnapshotFor(nextApplied, nextPromoOff);
    setApprovalError("");
    setPendingApproval({ scope, digest: cartDigest(snapshot), nextApplied, nextPromoOff });
  }

  function addCustomDiscount(name: string, type: "percent" | "amount", value: number) {
    if (blockIfCannotUse()) return;
    const scope = normalizeScope({ kind: "custom", type, value });
    if (!scope) {
      showFlash(false, "Nieprawidłowa wartość rabatu.");
      return;
    }
    const nextApplied = [...applied, { key: newId("cus"), name, type, value }];
    requestApproval(scope, nextApplied, promoOff);
  }

  /* ------------------------------ skaner ------------------------------ */

  const pushAck = useCallback((ack: Omit<ScanAck, "at">) => {
    const full = { ...ack, at: Date.now() };
    setScannerAcks((prev) => [full, ...prev].slice(0, 8));
    linkRef.current?.send({ type: "ack", from: "pos", ok: ack.ok, kind: ack.kind, text: ack.text });
  }, []);

  const unpairScanner = useCallback(
    (notify = false) => {
      try {
        linkRef.current?.send({ type: "bye", from: "pos" });
      } catch {
        // ignorujemy
      }
      scannerPairing.clearPos(store.id);
      if (phoneSeenTimer.current) clearTimeout(phoneSeenTimer.current);
      setScannerConnected(false);
      setScannerAcks([]);
      setScannerCode("");
      setShowScanner(false);
      setOneTimeScanner(false);
      if (notify) showFlash(true, "Skaner odłączony.");
    },
    [showFlash, store.id],
  );

  // Podniesienie uprawnień kartą menedżera/właściciela (tylko na jeden paragon).
  const finishManagerLogin = useCallback(
    (member: Staff) => {
      const mode = managerLoginRef.current;
      const usedOneTime = oneTimeScannerRef.current;
      setElevated(member);
      showFlash(true, `Uprawnienia: ${member.name} (${ROLE_LABEL[member.role]}) – tylko ten paragon`);
      setManagerLogin(null);
      setManagerCamera(false);
      setOneTimeScanner(false);
      if (mode === "receipt" && usedOneTime) unpairScanner();
    },
    [showFlash, unpairScanner],
  );

  const handleScan = useCallback(
    (raw: string, phoneQty: number) => {
      if (blockIfCannotUse()) {
        const reason = gateRef.current.reason ?? "Nie możesz teraz korzystać z kasy.";
        pushAck({ ok: false, kind: "unknown", text: reason });
        return;
      }
      const code = normalizeScanned(raw);
      if (!code) return;
      const effective = phoneQty > 0 ? Math.floor(phoneQty) : Math.max(1, Math.floor(qtyRef.current));
      const product = productsRef.current.find((p) => p.barcode === code) ?? null;
      if (product) {
        const count = product.byWeight ? 1 : effective;
        addProduct(product, count);
        const text = product.byWeight ? `Dodano: ${product.name} (1 szt.)` : `Dodano: ${product.name} ×${count}`;
        pushAck({ ok: true, kind: "product", text });
        showFlash(true, text);
        return;
      }
      // Karta menedżera/właściciela: kasjer (sprzedawca) podnosi uprawnienia na ten paragon.
      const manager =
        staffRef.current.role === "seller"
          ? staffListRef.current.find((s) => isManagerRole(s.role) && managerCardCode(s) === code) ?? null
          : null;
      if (manager) {
        pushAck({
          ok: true,
          kind: "manager",
          text: `Uprawnienia: ${manager.name} (${ROLE_LABEL[manager.role]}) – tylko ten paragon`,
        });
        finishManagerLogin(manager);
        return;
      }
      const cust = customersRef.current.find((c) => c.number === code) ?? null;
      if (cust) {
        selectCustomer(cust);
        const text = `Klient: ${cust.firstName} ${cust.lastName} (${cust.points.toFixed(2).replace(".", ",")} pkt)`;
        pushAck({ ok: true, kind: "customer", text });
        showFlash(true, text);
        return;
      }
      const text = `Nieznany kod: ${code}`;
      pushAck({ ok: false, kind: "unknown", text });
      showFlash(false, text);
    },
    [addProduct, pushAck, showFlash, finishManagerLogin, selectCustomer, blockIfCannotUse],
  );

  const handleScanRef = useRef(handleScan);
  handleScanRef.current = handleScan;

  const markPhoneSeen = useCallback(() => {
    setScannerConnected(true);
    if (phoneSeenTimer.current) clearTimeout(phoneSeenTimer.current);
    phoneSeenTimer.current = setTimeout(() => setScannerConnected(false), 12000);
  }, []);

  // Po wejściu na sprzedaż kasa odtwarza zapamiętane parowanie (localStorage).
  useEffect(() => {
    setScannerCode(scannerPairing.getPos(store.id) ?? "");
  }, [store.id]);

  // Połączenie ze skanerem żyje niezależnie od okna „Skaner” – zamyka je dopiero „Odłącz”.
  useEffect(() => {
    if (!scannerCode) return;
    let disposed = false;
    let link: ScanLink | null = null;
    setScannerConnected(false);
    (async () => {
      const l = await openScanLink(scannerCode);
      if (disposed) {
        void l.close();
        return;
      }
      link = l;
      linkRef.current = l;
      l.onMessage((msg) => {
        if (msg.type === "hello") {
          markPhoneSeen();
          l.send({ type: "state", from: "pos", storeName: store.name, staffName: staff.name, qty: qtyRef.current });
        } else if (msg.type === "scan") {
          markPhoneSeen();
          handleScanRef.current(msg.code, msg.qty);
        } else if (msg.type === "bye" && msg.from === "phone") {
          if (phoneSeenTimer.current) clearTimeout(phoneSeenTimer.current);
          setScannerConnected(false);
        }
      });
    })();
    return () => {
      disposed = true;
      if (phoneSeenTimer.current) clearTimeout(phoneSeenTimer.current);
      link?.close();
      if (linkRef.current === link) linkRef.current = null;
    };
  }, [scannerCode, store.id, store.name, staff.name, markPhoneSeen]);

  // Wysyłamy aktualną ilość z kasy do telefonu.
  useEffect(() => {
    if (!scannerCode) return;
    linkRef.current?.send({ type: "state", from: "pos", storeName: store.name, staffName: staff.name, qty });
  }, [qty, scannerCode, store.name, staff.name]);

  function openScanner() {
    if (blockIfCannotUse()) return;
    if (!scannerCode) {
      const code = sixDigitCode();
      scannerPairing.setPos(store.id, code);
      setScannerAcks([]);
      setScannerCode(code);
    }
    setShowScanner(true);
  }

  function closeScanner() {
    // Zamknięcie okna nie rozłącza skanera – połączenie zostaje.
    setShowScanner(false);
  }

  /* ------------------------------ logowanie menedżera, punkty, zwrot po zapłacie ------------------------------ */

  function submitManagerCode(raw: string): boolean {
    if (blockIfCannotUse()) return true;
    const code = normalizeScanned(raw).replace(/\D/g, "");
    if (!code) return false;
    const found = staffList.find((s) => isManagerRole(s.role) && managerCardCode(s) === code) ?? null;
    if (!found) return false;
    finishManagerLogin(found);
    return true;
  }

  function openManagerLogin(mode: "cart" | "receipt") {
    if (blockIfCannotUse()) return;
    setManagerCamera(false);
    setManagerLogin(mode);
  }

  function closeManagerLogin() {
    const usedOneTime = oneTimeScannerRef.current;
    setManagerLogin(null);
    setManagerCamera(false);
    setOneTimeScanner(false);
    if (usedOneTime) unpairScanner();
  }

  function startOneTimeScanner() {
    if (!scannerCode) {
      const code = sixDigitCode();
      scannerPairing.setPos(store.id, code);
      setScannerAcks([]);
      setScannerCode(code);
    }
    setOneTimeScanner(true);
  }

  function endElevation() {
    setElevated(null);
    setPromoOff(new Set());
    setOneTimeScanner(false);
  }

  function togglePromoForReceipt(id: string) {
    if (!canCustom || blockIfCannotUse()) return;
    const next = new Set(promoOff);
    if (next.has(id)) {
      next.delete(id);
      // Włączenie promocji z powrotem nie wymaga zgody – usuwa tylko wyjątek.
      setPromoOff(next);
      setApprovals((prev) => prev.filter((a) => a.scope.kind !== "promo_off"));
      return;
    }
    next.add(id);
    const scope = normalizeScope({ kind: "promo_off", promotionIds: [...next].sort() });
    if (!scope) return;
    requestApproval(scope, applied, next);
  }

  async function submitApproval(card: string, pin: string) {
    if (!pendingApproval || approvalBusy) return;
    setApprovalBusy(true);
    setApprovalError("");
    try {
      const response = await fetch("/api/kasa-discount-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-bank-request": "1" },
        body: JSON.stringify({
          action: "approve",
          card,
          pin,
          scope: pendingApproval.scope,
          cartDigest: pendingApproval.digest,
        }),
      });
      const data = (await response.json()) as { ok?: boolean; approval?: string; error?: string };
      if (!response.ok || !data.ok || !data.approval) {
        setApprovalError(data.error ?? "Nie udało się potwierdzić rabatu.");
        return;
      }
      const approvalId = data.approval;
      const approvedScope = pendingApproval.scope;
      const approvedDigest = pendingApproval.digest;
      setApprovals((prev) => [
        ...prev.filter((a) => !(a.scope.kind === approvedScope.kind && a.cartDigest !== approvedDigest)),
        { id: approvalId, scope: approvedScope, cartDigest: approvedDigest },
      ]);
      setApplied(pendingApproval.nextApplied);
      setPromoOff(new Set(pendingApproval.nextPromoOff));
      setPendingApproval(null);
      showFlash(true, "Wyjątek zatwierdzony PIN-em menedżera – tylko ten paragon.");
    } catch {
      setApprovalError("Usługa jest chwilowo niedostępna.");
    } finally {
      setApprovalBusy(false);
    }
  }

  async function saveCustomerPoints(c: Customer, newPoints: number) {
    const g = gateRef.current;
    if (!g.ok) throw new Error(g.reason ?? "Nie możesz teraz korzystać z kasy.");
    const next = { ...c, points: round2(newPoints) };
    await backend.saveCustomer(next);
    setCustomers((l) => l.map((x) => (x.id === next.id ? next : x)));
    toast(`Punkty klienta: ${fmtPoints(next.points)}.`);
  }

  function closeReceipt() {
    if (oneTimeScannerRef.current) unpairScanner();
    setDoneReceipt(null);
    setElevated(null);
    setPromoOff(new Set());
    setOneTimeScanner(false);
    setManagerLogin((m) => (m === "receipt" ? null : m));
    setManagerCamera(false);
  }

  async function refundFromReceipt(picks: Record<number, number>, method: "points" | "cash"): Promise<void> {
    const g = gateRef.current;
    if (!g.ok) throw new Error(g.reason ?? "Nie możesz teraz korzystać z kasy.");
    const receipt = doneReceiptRef.current;
    if (!receipt) return;
    // Zwrot liczony od kwoty zapłaconej po rabatach; cały paragon = dokładnie suma zapłacona.
    const refundCalc = computeReceiptRefund(receipt, picks);
    if (refundCalc.lines.length === 0 || refundCalc.total <= 0) return;
    const refundAmount = refundCalc.total;
    const cust = receipt.customerId ? customersRef.current.find((c) => c.id === receipt.customerId) ?? null : null;
    const items: RefundItem[] = refundCalc.lines.map((x) => ({
      productId: x.item.productId,
      name: x.item.name,
      qty: x.qty,
      byWeight: x.item.byWeight,
      amount: x.amount,
    }));
    const refund: Refund = {
      id: newId("ref"),
      storeId: store.id,
      receiptId: receipt.id,
      receiptNumber: receipt.number,
      createdAt: new Date().toISOString(),
      staffId: staff.id,
      staffName: staff.name,
      customerId: receipt.customerId,
      customerName: receipt.customerName,
      items,
      amount: refundAmount,
      method,
    };
    const pickedByIndex = new Map(refundCalc.lines.map((l) => [l.index, l.qty]));
    const itemsAfter = receipt.items.map((it, i) => {
      const q = pickedByIndex.get(i);
      return q ? { ...it, refundedQty: roundQty((it.refundedQty || 0) + q) } : it;
    });
    const receiptAfter: Receipt = { ...receipt, items: itemsAfter, refundedTotal: receipt.refundedTotal + refundAmount };
    const customerAfter: Customer | null =
      method === "points" && cust ? { ...cust, points: round2(cust.points + refundAmount / 100) } : null;

    await backend.saveRefund(refund);
    await backend.saveReceipt(receiptAfter);
    if (customerAfter) await backend.saveCustomer(customerAfter);

    setRefunds((l) => [refund, ...l]);
    setReceipts((l) => l.map((r) => (r.id === receiptAfter.id ? receiptAfter : r)));
    if (customerAfter) setCustomers((l) => l.map((c) => (c.id === customerAfter.id ? customerAfter : c)));
    setDoneReceipt(receiptAfter);
    toast(`Zwrot ${fmtPln(refundAmount)} zapisany.`);
  }

  /* ------------------------------ płatność ------------------------------ */

  // Idempotencja sprzedaży i płatności bankowej: ta sama operacja przy ponowieniu.
  const saleOperationRef = useRef<{ key: string; operation: string } | null>(null);
  function operationFor(key: string) {
    if (saleOperationRef.current?.key === key) return saleOperationRef.current.operation;
    const operation = crypto.randomUUID();
    saleOperationRef.current = { key, operation };
    return operation;
  }
  function clearOperation(operation: string) {
    if (saleOperationRef.current?.operation === operation) saleOperationRef.current = null;
  }
  function saleCartCommand() {
    const coupon = appliedCouponRef.current;
    return {
      lines: lines.map((l) => ({ productId: l.productId, qty: l.qty })),
      customerId,
      applied: applied.map((a) => ({ key: a.key, name: a.name, type: a.type, value: a.value })),
      promoOff: [...promoOff].sort(),
      couponId: coupon && couponIsActive(coupon, Date.now()) ? coupon.id : null,
    };
  }
  function selectedApprovals(snapshot: CartSnapshot, digest: string) {
    const result: { id: string; scope: DiscountScope; cartDigest: string }[] = [];
    const used = new Set<string>();
    for (const scope of requiredScopes(snapshot)) {
      const approval = approvals.find((a) => !used.has(a.id) && a.cartDigest === digest && scopeKey(a.scope) === scopeKey(scope));
      if (!approval) return null;
      used.add(approval.id);
      result.push({ id: approval.id, scope: approval.scope, cartDigest: approval.cartDigest });
    }
    return result;
  }
  function finalizeServerSale(receipt: Receipt, appliedPromoIds: string[], coupon: Coupon | null) {
    const counter = Number(receipt.number.split("/")[0]);
    setStore((s) => ({ ...s, receiptCounter: Number.isFinite(counter) && counter > 0 ? counter : s.receiptCounter }));
    if (receipt.customerId) {
      setCustomers((cs) =>
        cs.map((c) =>
          c.id === receipt.customerId
            ? { ...c, points: round2(c.points - receipt.pointsUsed + receipt.pointsEarned) }
            : c,
        ),
      );
    }
    const used = new Set(appliedPromoIds);
    setPromotions((ps) =>
      ps.map((p) => {
        if (!used.has(p.id)) return p;
        const usageCount = Math.max(0, p.usageCount ?? 0) + 1;
        const limit = p.usageLimit && p.usageLimit > 0 ? p.usageLimit : 0;
        return { ...p, usageCount, active: limit > 0 && usageCount >= limit ? false : p.active };
      }),
    );
    if (coupon && used.has(coupon.id)) {
      setCoupons((cs) =>
        cs.map((c) =>
          c.id === coupon.id ? { ...c, status: "used", usedAt: receipt.createdAt, usedReceiptId: receipt.id } : c,
        ),
      );
    }
    setReceipts((rs) => [receipt, ...rs]);
    linesRef.current = [];
    setLines([]);
    setApplied([]);
    setPromoOff(new Set());
    setApprovals([]);
    setCustomerId(null);
    setAppliedCoupon(null);
    setShowCoupons(false);
    setShowPayment(false);
    setDoneReceipt(receipt);
    toast(`Zapisano paragon ${receipt.number}`);
  }

  async function handlePayment(result: PaymentResult) {
    const g = gateRef.current;
    if (!g.ok) {
      showFlash(false, g.reason ?? "Nie możesz teraz korzystać z kasy.");
      throw new Error(g.reason ?? "Nie możesz teraz korzystać z kasy.");
    }
    // Wyjątki wymagają zgody menedżera związanej z koszykiem. Serwer sprawdza
    // i zużywa zgodę jednorazowo przy zapisie paragonu.
    const snapshot = cartSnapshotFor(applied, promoOff);
    const digest = cartDigest(snapshot);
    const chosen = approvalsCoverCart(snapshot, approvals) ? selectedApprovals(snapshot, digest) : null;
    if (!chosen) {
      setShowPayment(false);
      showFlash(false, "Koszyk lub rabat się zmienił. Potwierdź wyjątek PIN-em menedżera ponownie.");
      throw new Error("Brak zgody menedżera na wyjątek.");
    }
    const pointsGrosze = Math.round(result.pointsUsed * 100);
    const total = Math.max(0, totals.total - pointsGrosze);
    const command = saleCartCommand();
    const body = {
      ...command,
      expectedTotal: total,
      method: result.method,
      cashGiven: result.cashGiven,
      approvals: chosen,
    };
    const operation = operationFor("sale:" + JSON.stringify(body));
    try {
      const data = await postKasaSale<{ receipt: Receipt }>({ action: "sale", operation, ...body });
      clearOperation(operation);
      finalizeServerSale(data.receipt, totals.appliedPromotions.map((p) => p.id), appliedCouponRef.current);
    } catch (e) {
      if (e instanceof KasaSaleError && e.status >= 400 && e.status < 500 && e.status !== 409) clearOperation(operation);
      const message = e instanceof Error ? e.message : "Nie udało się zapisać paragonu.";
      showFlash(false, message);
      throw new Error(message);
    }
  }

  async function handleBankPayment(input: BankPaymentInput) {
    const g = gateRef.current;
    if (!g.ok) {
      setShowPayment(false);
      showFlash(false, g.reason ?? "Nie możesz teraz korzystać z kasy.");
      throw new Error(g.reason ?? "Nie możesz teraz korzystać z kasy.");
    }
    const snapshot = cartSnapshotFor(applied, promoOff);
    const digest = cartDigest(snapshot);
    const chosen = approvalsCoverCart(snapshot, approvals) ? selectedApprovals(snapshot, digest) : null;
    if (!chosen) {
      setShowPayment(false);
      showFlash(false, "Koszyk lub rabat się zmienił. Potwierdź wyjątek PIN-em menedżera ponownie.");
      throw new Error("Brak zgody menedżera na wyjątek.");
    }
    const pointsGrosze = Math.round(input.pointsUsed * 100);
    const total = Math.max(0, totals.total - pointsGrosze);
    const command = saleCartCommand();
    const reserveBody = {
      ...command, expectedTotal: total, approvals: chosen,
      ...(input.method === "cardpay" ? { bankMethod: "cardpay", loyaltyCardNumber: input.loyaltyCardNumber } : {}),
    };
    const operation = operationFor("bank:" + JSON.stringify({ ...reserveBody, approvals: chosen.map((a) => a.id) }));
    const promoIds = totals.appliedPromotions.map((p) => p.id);
    const coupon = appliedCouponRef.current;
    const checkoutStatus = async (op: string) => {
      try {
        const res = await postKasaSale<{ checkout: { status: string; receipt?: Receipt | null; binding?: string } | null }>({
          action: "checkout-status",
          operation: op,
        });
        return res.checkout;
      } catch {
        return null;
      }
    };
    const finishPaid = (receipt: Receipt) => {
      clearOperation(operation);
      finalizeServerSale(receipt, promoIds, coupon);
    };
    const decline = (status: "declined" | "cancelled") => {
      clearOperation(operation);
      setApprovals([]);
      const msg = status === "declined" ? "Bank odrzucił płatność." : "Płatność anulowana.";
      setShowPayment(false);
      showFlash(false, msg);
      return new Error(msg);
    };
    const failSafely = async (e: unknown): Promise<never> => {
      const status = await checkoutStatus(operation);
      if (status?.status === "paid" && status.receipt) {
        finishPaid(status.receipt);
        return undefined as never;
      }
      if (status?.status === "declined" || status?.status === "cancelled") throw decline(status.status);
      if (status?.status === "pending") {
        throw new Error("Nie udało się potwierdzić wyniku płatności. Ponów tę samą płatność – bank nie pobierze drugi raz.");
      }
      if (e instanceof KasaSaleError && /zgody menedżera/i.test(e.message)) {
        setApprovals([]);
        setShowPayment(false);
        showFlash(false, e.message);
      } else if (e instanceof KasaSaleError && e.status >= 400 && e.status < 500 && e.status !== 409) {
        clearOperation(operation);
      }
      throw e instanceof Error ? e : new Error("Nie udało się pobrać płatności z banku.");
    };
    try {
      const reserved = await postKasaSale<{ checkout: { status: string; receipt?: Receipt | null; binding?: string } | null }>({
        action: "checkout-reserve",
        operation,
        ...reserveBody,
      });
      let state = reserved.checkout;
      if (!state) throw new Error("Bank nie utworzył rezerwacji płatności.");
      if (state.status === "pending") {
        const chargeBody =
          input.method === "cardpay"
            ? { method: "cardpay", loyaltyCardNumber: input.loyaltyCardNumber, binding: state.binding }
            : input.method === "code"
              ? { method: "code", code: input.code, pin: input.pin }
              : { method: "card", cardNumber: input.cardNumber, barcode: input.barcode, pin: input.pin };
        const charged = await postKasaSale<{ checkout: { status: string; receipt?: Receipt | null } | null }>({
          action: "checkout-charge",
          operation,
          ...chargeBody,
        });
        state = charged.checkout;
      }
      if (state?.status === "paid" && state.receipt) {
        finishPaid(state.receipt);
        return;
      }
      if (state?.status === "declined" || state?.status === "cancelled") throw decline(state.status);
      throw new Error("Nie udało się potwierdzić wyniku płatności. Ponów tę samą płatność – bank nie pobierze drugi raz.");
    } catch (e) {
      if (
        e instanceof Error &&
        (e.message === "Bank odrzucił płatność." ||
          e.message === "Płatność anulowana." ||
          e.message.startsWith("Nie udało się potwierdzić wyniku płatności"))
      )
        throw e;
      return await failSafely(e);
    }
  }

  const totalQty = lines.reduce((s, l) => s + (l.byWeight ? 0 : l.qty), 0);
  const legacyDiscount = totals.discountTotal - totals.promotionDiscount;
  const couponApplied = Boolean(appliedCoupon && totals.appliedPromotions.some((a) => a.id === appliedCoupon.id));
  const pointsCustomer = pointsFor ? customers.find((c) => c.id === pointsFor.id) ?? pointsFor : null;
  const doneReceiptCustomer = doneReceipt?.customerId ? customers.find((c) => c.id === doneReceipt.customerId) ?? null : null;

  /* ------------------------------ widok ------------------------------ */

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
      {/* LEWA (na iPadzie w poziomie, większa część): produkty, kategorie, ilości, wyszukiwanie, skaner */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
        {/* pasek narzędzi */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Szukaj produktu lub kodu kreskowego…"
              className="h-12 bg-white pl-10 pr-9"
            />
            {search ? (
              <button onClick={() => setSearch("")} className="absolute right-2.5 top-1/2 grid h-7 w-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-slate-400 hover:bg-slate-100" aria-label="Wyczyść szukanie">
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200/70">
            <span className="pl-2 pr-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Ile sztuk</span>
            {QTY_OPTIONS.map((q) => (
              <button
                key={q}
                onClick={() => setQty(q)}
                className={cx(
                  "h-10 min-w-10 cursor-pointer rounded-xl px-2.5 text-base font-bold transition active:scale-95",
                  qty === q ? "bg-emerald-600 text-white shadow-sm" : "text-slate-700 hover:bg-slate-100",
                )}
              >
                ×{q}
              </button>
            ))}
          </div>

          <Btn
            variant="dark"
            onClick={() => openScanner()}
            className={cx("relative h-12", scannerConnected && "ring-2 ring-emerald-400 ring-offset-2")}
            title={scannerConnected ? "Skaner połączony" : "Połącz skaner"}
          >
            <ScanBarcode className="h-5 w-5" /> Skaner
            {scannerConnected ? (
              <span className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-400 shadow" aria-label="Skaner połączony" />
            ) : null}
          </Btn>
        </div>

        {!gate.ok ? (
          <Alert tone="warn">
            <span className="font-bold">{gate.reason}</span>{" "}
            {staff.role !== "owner" && staff.role !== "viewer" ? (
              <span>Przejdź do zakładki „Zmiana”, żeby rozpocząć pracę albo wrócić z przerwy.</span>
            ) : null}
          </Alert>
        ) : null}

        {/* kategorie */}
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <button
            onClick={() => setTab("popularne")}
            className={cx(
              "flex h-12 shrink-0 cursor-pointer items-center gap-2 rounded-2xl px-4 text-[15px] font-bold transition",
              tab === "popularne" && !search ? "bg-slate-900 text-white shadow-md" : "bg-white text-slate-700 ring-1 ring-slate-200/70 hover:bg-slate-50",
            )}
          >
            ⭐ Popularne
          </button>
          <button
            onClick={() => setTab("przeceny")}
            className={cx(
              "flex h-12 shrink-0 cursor-pointer items-center gap-2 rounded-2xl px-4 text-[15px] font-bold transition",
              tab === "przeceny" && !search ? "bg-rose-500 text-white shadow-md shadow-rose-500/25" : "bg-white text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50",
            )}
          >
            <BadgePercent className="h-4 w-4" /> Przeceny
            {discounted.length > 0 ? (
              <span className={cx("rounded-full px-1.5 py-0.5 text-[11px] font-extrabold", tab === "przeceny" && !search ? "bg-white/20 text-white" : "bg-rose-100 text-rose-700")}>
                {discounted.length}
              </span>
            ) : null}
          </button>
          {sortedCategories.map((c) => (
            <button
              key={c.id}
              onClick={() => setTab(c.id)}
              className={cx(
                "flex h-12 shrink-0 cursor-pointer items-center gap-2 rounded-2xl px-4 text-[15px] font-bold transition",
                tab === c.id && !search ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/25" : "bg-white text-slate-700 ring-1 ring-slate-200/70 hover:bg-slate-50",
              )}
            >
              <span aria-hidden>{c.emoji}</span>
              {c.name}
            </button>
          ))}
          <button
            onClick={() => setTab("rabaty")}
            className={cx(
              "flex h-12 shrink-0 cursor-pointer items-center gap-2 rounded-2xl px-4 text-[15px] font-bold transition",
              tab === "rabaty" && !search ? "bg-amber-400 text-slate-900 shadow-md shadow-amber-400/30" : "bg-white text-slate-700 ring-1 ring-slate-200/70 hover:bg-amber-50",
            )}
          >
            <Tag className="h-4 w-4" /> Rabaty
          </button>
        </div>

        {/* siatka */}
        <div className="min-h-0 flex-1 overflow-y-auto rounded-3xl bg-white/60 p-3 ring-1 ring-slate-200/60">
          {search.trim().length === 1 ? (
            <EmptyState icon={<Search className="h-10 w-10" />} title="Wpisz co najmniej 2 znaki" text="Szukamy po nazwie produktu lub kodzie kreskowym." />
          ) : tab === "rabaty" && !search ? (
            <div className="grid gap-3 p-1 sm:grid-cols-2 xl:grid-cols-3">
              {discounts.map((d) => {
                const active = applied.some((a) => a.key === d.id);
                return (
                  <button
                    key={d.id}
                    onClick={() => {
                      if (blockIfCannotUse()) return;
                      if (active) setApplied((p) => p.filter((a) => a.key !== d.id));
                      else applyDiscount(d);
                    }}
                    className={cx(
                      "flex cursor-pointer flex-col justify-between gap-4 rounded-3xl border-2 p-5 text-left transition active:scale-[0.98]",
                      active ? "border-emerald-500 bg-emerald-50 shadow-md shadow-emerald-500/10" : "border-amber-200 bg-gradient-to-br from-amber-50 to-white hover:border-amber-300 hover:shadow-md",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-amber-400 text-slate-900">
                        <BadgePercent className="h-6 w-6" />
                      </span>
                      {active ? <Badge color="emerald">Naliczony</Badge> : <Badge color="amber">Dotknij, aby dodać</Badge>}
                    </div>
                    <div>
                      <div className="text-lg font-extrabold text-slate-900">{d.name}</div>
                      <div className="mt-0.5 text-sm text-slate-500">
                        {d.type === "percent" ? `Rabat ${d.value}% na cały paragon` : `Rabat ${fmtPln(d.value)} na cały paragon`}
                      </div>
                    </div>
                  </button>
                );
              })}
              {discounts.length === 0 ? (
                <div className="sm:col-span-2 xl:col-span-3">
                  <EmptyState icon={<Tag className="h-10 w-10" />} title="Brak rabatów sklepu" text="Właściciel lub menedżer może dodać rabaty w zakładce Produkty → Rabaty." />
                </div>
              ) : null}
            </div>
          ) : tab === "przeceny" && !search && discounted.length === 0 ? (
            <EmptyState
              icon={<BadgePercent className="h-10 w-10" />}
              title="Brak przecenionych produktów"
              text="Dodaj promocję na artykuł albo z kartą lojalnościową w zakładce Promocje — produkty pojawią się tutaj automatycznie."
            />
          ) : visibleProducts.length === 0 ? (
            <EmptyState icon={<Search className="h-10 w-10" />} title="Nic nie znaleziono" text="Zmień frazę albo wybierz inną kategorię." />
          ) : (
            <>
              {search.trim().length >= 2 ? (
                <div className="px-1 pb-2 text-sm font-medium text-slate-500">Znaleziono: {visibleProducts.length}</div>
              ) : null}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                {visibleProducts.slice(0, limit).map((p) => (
                  <ProductTile key={p.id} product={p} qty={qty} promo={tilePromo(p, effectivePromos, qty)} onTap={() => tapProduct(p)} />
                ))}
              </div>
              {visibleProducts.length > limit ? (
                <div className="flex justify-center py-4">
                  <Btn variant="secondary" onClick={() => setLimit((l) => l + 60)}>
                    Pokaż więcej ({visibleProducts.length - limit})
                  </Btn>
                </div>
              ) : null}
            </>
          )}
        </div>
      </section>

      {/* PRAWA (na iPadzie w poziomie, ok. 1/3 szerokości): paragon / koszyk.
          W pionie (telefon): stała wysokość, lista pozycji przewija się w środku – produkty są zawsze widoczne. */}
      <aside className="flex h-[58%] w-full shrink-0 flex-col overflow-hidden rounded-3xl bg-white shadow-xl shadow-slate-300/20 ring-1 ring-slate-200/70 lg:h-auto lg:max-h-full lg:w-[33%] lg:min-w-[300px] lg:max-w-[440px]">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 sm:px-5 sm:py-4">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-emerald-600" />
            <h2 className="text-lg font-extrabold text-slate-900">Paragon</h2>
            {totalQty > 0 ? <Badge color="emerald">{totalQty} szt.</Badge> : null}
          </div>
          <button
            onClick={() => {
              if (!blockIfCannotUse()) setShowCustomer(true);
            }}
            className={cx(
              "flex h-10 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm font-bold transition",
              customer ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
          >
            <UserRound className="h-4 w-4" />
            {customer ? `${customer.firstName} ${customer.lastName[0]}.` : "Dodaj klienta"}
          </button>
        </div>

        {customer ? (
          <div className="flex shrink-0 items-center justify-between gap-2 bg-emerald-50/70 px-4 py-1.5 text-xs text-emerald-900 sm:px-5 sm:py-2 sm:text-sm">
            <span className="min-w-0 truncate">
              Karta <b className="font-mono">{customer.number}</b> · saldo <b>{customer.points.toFixed(2).replace(".", ",")} pkt</b>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              {canCustom ? (
                <button
                  onClick={() => {
                    if (!blockIfCannotUse()) setPointsFor(customer);
                  }}
                  className="cursor-pointer text-xs font-bold text-emerald-700 hover:underline"
                >
                  punkty
                </button>
              ) : null}
              <button
                onClick={() => {
                  if (!blockIfCannotUse()) setShowCustomer(true);
                }}
                className="cursor-pointer text-xs font-bold text-emerald-700 hover:underline"
              >
                zmień
              </button>
            </span>
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
          {lines.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-4 py-10 text-center text-slate-400">
              <ShoppingCart className="h-10 w-10 text-slate-300" />
              <div className="font-semibold text-slate-500">Koszyk jest pusty</div>
              <div className="text-sm">Dotknij kafelka produktu, aby dodać go do paragonu.</div>
            </div>
          ) : (
            <ul className="flex flex-col gap-1">
              {totals.lines.map((c) => (
                <CartRow
                  key={c.line.productId}
                  line={c.line}
                  total={c.total}
                  paidTotal={c.paidTotal}
                  discountShare={c.discountShare}
                  onInc={() => {
                    if (blockIfCannotUse()) return;
                    setLines((ls) => setLineQty(ls, c.line.productId, c.line.qty + 1));
                  }}
                  onDec={() => {
                    if (blockIfCannotUse()) return;
                    setLines((ls) => setLineQty(ls, c.line.productId, c.line.qty - 1));
                  }}
                  onRemove={() => {
                    if (blockIfCannotUse()) return;
                    setLines((ls) => removeLine(ls, c.line.productId));
                  }}
                />
              ))}
            </ul>
          )}
        </div>

        {/* Podsumowanie koszyka: kompaktowe, żeby lista pozycji zawsze miała miejsce.
            Promocje, rabaty i zasady łączenia są schowane w rozwijanej sekcji; na wypadek małego ekranu całość przewija się. */}
        <div className="max-h-[55%] shrink-0 overflow-y-auto border-t border-slate-100 px-4 py-2.5 sm:px-5 sm:py-3.5">
          {elevated ? (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-violet-50 px-2.5 py-1.5 text-xs text-violet-900 ring-1 ring-violet-200">
              <span className="flex min-w-0 items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Menedżer: {elevated.name}</span>
              </span>
              <button onClick={endElevation} className="shrink-0 cursor-pointer font-bold text-violet-700 hover:underline">
                Zakończ
              </button>
            </div>
          ) : null}
          {totals.appliedPromotions.length > 0 || applied.length > 0 || appliedCoupon ? (
            <details className="group mb-2 rounded-xl bg-amber-50/80 ring-1 ring-amber-200/70">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-1.5 text-xs font-bold text-amber-900 [&::-webkit-details-marker]:hidden">
                <span>
                  Promocje i rabaty
                  <span className="ml-1.5 tabular-nums text-amber-700">−{fmtPln(totals.discountTotal)}</span>
                  <span className="ml-1 font-semibold text-amber-700/80">({totals.appliedPromotions.length + applied.length + (appliedCoupon && !couponApplied ? 1 : 0)})</span>
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 transition group-open:rotate-180" />
              </summary>
              <div className="max-h-36 overflow-y-auto px-3 pb-2.5">
                {totals.appliedPromotions.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {totals.appliedPromotions.map((p) => (
                      <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-amber-100 py-0.5 pl-2 pr-1.5 text-[11px] font-bold text-amber-900">
                        {p.name}
                        <span className="tabular-nums text-amber-700">−{fmtPln(p.amount)}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
                {applied.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {applied.map((a) => (
                      <span key={a.key} className="inline-flex items-center gap-1 rounded-full bg-amber-100 py-0.5 pl-2 pr-0.5 text-[11px] font-bold text-amber-900">
                        {a.name}
                        <button
                          onClick={() => {
                            if (blockIfCannotUse()) return;
                            setApplied((p) => p.filter((x) => x.key !== a.key));
                          }}
                          className="grid h-4 w-4 cursor-pointer place-items-center rounded-full hover:bg-amber-200"
                          aria-label="Usuń rabat"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}
                {appliedCoupon ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className={cx("inline-flex items-center gap-1 rounded-full py-0.5 pl-2 pr-0.5 text-[11px] font-bold", couponPromo && totals.appliedPromotions.some((a) => a.id === appliedCoupon.id) ? "bg-amber-200 text-amber-950" : "bg-slate-200 text-slate-600")}>
                      <Ticket className="h-3 w-3" />
                      {appliedCoupon.name}
                      {!totals.appliedPromotions.some((a) => a.id === appliedCoupon.id) ? <span className="font-medium">(dodaj produkt z kuponu)</span> : null}
                      <button
                        onClick={() => {
                          if (blockIfCannotUse()) return;
                          setAppliedCoupon(null);
                        }}
                        className="grid h-4 w-4 cursor-pointer place-items-center rounded-full hover:bg-white/60"
                        aria-label="Usuń kupon"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  </div>
                ) : null}
                {totals.appliedPromotions.length > 0 ? (
                  <div className="mt-2 text-[11px] leading-snug text-amber-900/80">
                    Łączenie: 1 promocja na artykuł (największa; „kup N + M” liczy pełne grupy N+M szt.), procenty z karty i progu się sumują (maks. 100%), kwoty schodzą na końcu, na końcu rabaty ręczne.
                  </div>
                ) : null}
              </div>
            </details>
          ) : null}

          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs text-slate-500">
            <span>
              Suma <b className="font-semibold tabular-nums text-slate-700">{fmtPln(totals.subtotal)}</b>
            </span>
            {totals.promotionDiscount > 0 ? (
              <span className="text-amber-700">
                Promocje <b className="font-semibold tabular-nums">−{fmtPln(totals.promotionDiscount)}</b>
              </span>
            ) : null}
            {legacyDiscount > 0 ? (
              <span className="text-amber-700">
                Rabaty <b className="font-semibold tabular-nums">−{fmtPln(legacyDiscount)}</b>
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 flex items-end justify-between gap-2">
            <span className="text-[15px] font-bold text-slate-900">Do zapłaty</span>
            <span className="text-2xl font-extrabold tabular-nums tracking-tight text-slate-900 sm:text-3xl">{fmtPln(totals.total)}</span>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-1.5">
            <Btn
              variant="secondary"
              size="sm"
              className="px-2"
              onClick={() => {
                if (!blockIfCannotUse()) setShowDiscount(true);
              }}
            >
              <BadgePercent className="h-4 w-4" /> Rabaty
            </Btn>
            <Btn
              variant="secondary"
              size="sm"
              className="px-2"
              onClick={() => {
                if (!blockIfCannotUse()) setShowCustomer(true);
              }}
            >
              <UserRound className="h-4 w-4" /> Klient
            </Btn>
            <Btn
              variant={customerCoupons.length > 0 ? "amber" : "secondary"}
              size="sm"
              className="relative px-2"
              onClick={() => {
                if (blockIfCannotUse()) return;
                if (customer) setShowCoupons(true);
                else setShowCustomer(true);
              }}
              title={customer ? (customerCoupons.length > 0 ? `Kupony klienta: ${customerCoupons.length}` : "Klient nie ma aktywnych kuponów") : "Dodaj klienta, aby sprawdzić kupony"}
            >
              <Ticket className="h-4 w-4" /> Kupony
              {customerCoupons.length > 0 ? (
                <span className="ml-0.5 rounded-full bg-slate-900 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">{customerCoupons.length}</span>
              ) : null}
            </Btn>
          </div>
          {needsElevation && !elevated ? (
            <Btn variant="dark" size="sm" className="mt-1.5 w-full" onClick={() => openManagerLogin("cart")}>
              <KeyRound className="h-4 w-4" /> Logowanie menedżera
            </Btn>
          ) : null}
          <Btn
            size="md"
            className="mt-2 w-full text-base"
            disabled={lines.length === 0}
            onClick={() => {
              if (!blockIfCannotUse()) setShowPayment(true);
            }}
          >
            Do płatności <ArrowRight className="h-5 w-5" />
          </Btn>
        </div>
      </aside>

      {/* Komunikaty */}
      {flash ? (
        <div
          className={cx(
            "fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-2xl px-5 py-3 text-sm font-bold text-white shadow-2xl anim-slide",
            flash.ok ? "bg-emerald-600" : "bg-rose-600",
          )}
        >
          {flash.text}
        </div>
      ) : null}

      {/* Okna */}
      {weightProduct ? <WeightModal product={weightProduct} onClose={() => setWeightProduct(null)} onAdd={onWeightAdd} /> : null}

      {showCustomer ? (
        <CustomerModal
          customers={customers}
          current={customer}
          canBrowse={canBrowse}
          onSelect={(c) => {
            if (blockIfCannotUse()) return;
            selectCustomer(c);
            setShowCustomer(false);
            showFlash(true, `Dodano klienta: ${c.firstName} ${c.lastName}`);
          }}
          onClear={() => {
            if (blockIfCannotUse()) return;
            selectCustomer(null);
            setShowCustomer(false);
          }}
          onClose={() => setShowCustomer(false)}
        />
      ) : null}

      {showDiscount ? (
        <DiscountModal
          discounts={discounts}
          applied={applied}
          subtotal={subtotalNow}
          canCustom={canCustom}
          promotions={usablePromos}
          disabledPromos={promoOff}
          onTogglePromo={togglePromoForReceipt}
          onApply={applyDiscount}
          onRemove={(key) => setApplied((p) => p.filter((a) => a.key !== key))}
          onAddCustom={addCustomDiscount}
          onClose={() => setShowDiscount(false)}
        />
      ) : null}

      {showPayment ? (
        <PaymentModal
          total={totals.total}
          customer={customer}
          pointsPercent={store.pointsPercent}
          onConfirm={handlePayment}
          onBankConfirm={handleBankPayment}
          onClose={() => setShowPayment(false)}
        />
      ) : null}

      {doneReceipt ? (
        <ReceiptModal
          receipt={doneReceipt}
          store={store}
          title="Zapłacono! Paragon gotowy"
          subtitle={`Reszta: ${fmtPln(doneReceipt.change)}${doneReceipt.customerId ? ` · punkty +${doneReceipt.pointsEarned.toFixed(2).replace(".", ",")}` : ""}`}
          onClose={closeReceipt}
        >
          <ReceiptActionsPanel
            receipt={doneReceipt}
            customer={doneReceiptCustomer}
            canAct={canCustom}
            elevatedName={elevated?.name ?? null}
            onManagerLogin={() => openManagerLogin("receipt")}
            onRefund={refundFromReceipt}
            onEditPoints={() => {
              if (blockIfCannotUse()) return;
              if (doneReceiptCustomer) setPointsFor(doneReceiptCustomer);
            }}
          />
        </ReceiptModal>
      ) : null}

      {showCoupons && customer ? (
        <CouponModal
          customer={customer}
          coupons={customerCoupons}
          products={products}
          appliedId={appliedCoupon?.id ?? null}
          onPick={applyCoupon}
          onClear={() => {
            setAppliedCoupon(null);
            showFlash(true, "Kupon usunięty z paragonu.");
          }}
          onClose={() => setShowCoupons(false)}
        />
      ) : null}

      {pendingApproval ? (
        <ApprovalModal
          title={pendingApproval.scope.kind === "custom" ? "Potwierdź rabat niestandardowy" : "Potwierdź wyłączenie promocji"}
          busy={approvalBusy}
          error={approvalError}
          defaultCard={elevated ? managerCardCode(elevated) : ""}
          onSubmit={submitApproval}
          onClose={() => {
            setPendingApproval(null);
            setApprovalError("");
          }}
        />
      ) : null}

      {managerLogin ? (
        <ManagerLoginModal
          mode={managerLogin}
          scannerConnected={scannerConnected}
          scannerCode={scannerCode}
          oneTimeScanner={oneTimeScanner}
          onStartOneTimeScanner={startOneTimeScanner}
          onOpenScanner={openScanner}
          onCamera={() => setManagerCamera(true)}
          onSubmit={submitManagerCode}
          onClose={closeManagerLogin}
        />
      ) : null}

      {managerCamera ? (
        <CameraModal
          open
          onClose={() => setManagerCamera(false)}
          title="Skanuj kartę menedżera"
          subtitle="Skieruj kamerę na kod kreskowy karty menedżera lub właściciela."
          onDetected={(code) => {
            setManagerCamera(false);
            if (!submitManagerCode(code)) showFlash(false, "To nie jest karta menedżera ani właściciela.");
          }}
        />
      ) : null}

      {pointsCustomer ? (
        <PointsModal
          key={pointsCustomer.id}
          customer={pointsCustomer}
          onSave={(pts) => saveCustomerPoints(pointsCustomer, pts)}
          onClose={() => setPointsFor(null)}
        />
      ) : null}

      {showScanner ? (
        <ScannerModal
          code={scannerCode}
          qty={qty}
          connected={scannerConnected}
          acks={scannerAcks}
          onClose={closeScanner}
          onUnpair={() => unpairScanner(true)}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------ kafelek ------------------------------ */

function ProductTile({
  product,
  qty,
  promo,
  onTap,
}: {
  product: Product;
  qty: number;
  promo: { badge: string; oldPrice?: number; newPrice?: number } | null;
  onTap: () => void;
}) {
  const hasNewPrice = promo?.newPrice !== undefined && promo.newPrice < product.price;
  return (
    <button
      onClick={onTap}
      className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl bg-white text-left shadow-sm ring-1 ring-slate-200/80 transition hover:-translate-y-0.5 hover:shadow-lg hover:ring-emerald-300 active:scale-[0.97]"
    >
      <div className="relative aspect-square w-full overflow-hidden bg-slate-50">
        <img
          src={product.image}
          alt=""
          loading="lazy"
          draggable={false}
          className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.04]"
        />
        {product.byWeight ? (
          <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-900 shadow-sm">
            <Scale className="h-3 w-3" /> na wagę
          </span>
        ) : null}
        {qty > 1 && !product.byWeight ? (
          <span className="absolute right-1.5 top-1.5 rounded-full bg-slate-900/85 px-2 py-0.5 text-[11px] font-extrabold text-white shadow-sm">
            +{Math.floor(qty)}
          </span>
        ) : null}
        {promo ? (
          <span className="absolute bottom-1.5 left-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-rose-500/95 px-2 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
            {promo.badge}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-2.5 pt-2">
        <div className="line-clamp-2 min-h-[2.4em] text-[13px] font-semibold leading-[1.2] text-slate-800">{product.name}</div>
        <div className="mt-auto flex items-baseline justify-between gap-1">
          {hasNewPrice ? (
            <span className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="text-[15px] font-extrabold text-rose-600">{fmtPln(promo!.newPrice!)}</span>
              <s className="text-[11px] font-semibold text-slate-400">{fmtPln(product.price)}</s>
            </span>
          ) : (
            <span className="text-[15px] font-extrabold text-emerald-700">{fmtPln(product.price)}</span>
          )}
          {product.byWeight ? <span className="text-[11px] font-semibold text-slate-400">/ kg</span> : null}
        </div>
      </div>
    </button>
  );
}

/* ------------------------------ pozycja koszyka ------------------------------ */

function CartRow({
  line,
  total,
  paidTotal,
  discountShare,
  onInc,
  onDec,
  onRemove,
}: {
  line: CartLine;
  total: number;
  paidTotal: number;
  discountShare: number;
  onInc: () => void;
  onDec: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-start gap-2.5 rounded-2xl px-2 py-2 transition hover:bg-slate-50">
      <img src={line.image} alt="" className="h-11 w-11 shrink-0 rounded-xl bg-slate-100 object-cover" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold text-slate-800">{line.name}</div>
        <div className="text-xs text-slate-500">
          {line.byWeight ? (
            <>
              {String(line.qty).replace(".", ",")} kg × {fmtPln(line.unitPrice)}
            </>
          ) : (
            <>
              {line.qty} × {fmtPln(line.unitPrice)}
            </>
          )}
          {discountShare > 0 ? <s className="ml-1.5 text-slate-400">{fmtPln(total)}</s> : null}
        </div>
        {discountShare > 0 ? (
          <div className="text-xs font-bold text-amber-700">
            −{fmtPln(discountShare)} · po rabacie <span className="text-slate-900">{fmtPln(paidTotal)}</span>
          </div>
        ) : null}
      </div>
      {line.byWeight ? (
        <div className="shrink-0 text-right">
          <div className="text-sm font-extrabold tabular-nums text-slate-900">{fmtPln(paidTotal)}</div>
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-1 rounded-xl bg-slate-100 p-0.5">
          <button onClick={onDec} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-slate-600 transition hover:bg-white active:scale-90" aria-label="Mniej">
            <Minus className="h-4 w-4" />
          </button>
          <span className="min-w-7 text-center text-sm font-extrabold tabular-nums text-slate-900">{line.qty}</span>
          <button onClick={onInc} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-emerald-700 transition hover:bg-white active:scale-90" aria-label="Więcej">
            <Plus className="h-4 w-4" />
          </button>
        </div>
      )}
      <button onClick={onRemove} className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600" aria-label="Usuń pozycję">
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
}

/* ------------------------------ ZGODA MENEDŻERA NA WYJĄTEK ------------------------------ */

function ApprovalModal({
  title,
  busy,
  error,
  defaultCard,
  onSubmit,
  onClose,
}: {
  title: string;
  busy: boolean;
  error: string;
  defaultCard: string;
  onSubmit: (card: string, pin: string) => void;
  onClose: () => void;
}) {
  const [card, setCard] = useState(defaultCard);
  const [pin, setPin] = useState("");
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const cleanCard = card.replace(/\D/g, "");
    const cleanPin = pin.replace(/\D/g, "");
    if (cleanCard.length < 6 || cleanPin.length !== 4) return;
    onSubmit(cleanCard, cleanPin);
  }
  return (
    <Modal open onClose={onClose} title={title} subtitle="Karta menedżera lub właściciela tego sklepu i prywatny PIN" size="sm">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex items-start gap-3 rounded-2xl bg-violet-50 p-4 text-sm text-violet-900">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <b>Sam kod karty nie wystarczy.</b> Potwierdź wyjątek PIN-em menedżera. Zgoda działa tylko na ten koszyk, wygasa po 2 minutach i można jej użyć jeden raz.
          </div>
        </div>
        <Field label="Kod karty menedżera lub właściciela">
          <Input
            inputMode="numeric"
            value={card}
            onChange={(e) => setCard(e.target.value.replace(/\D/g, "").slice(0, 20))}
            placeholder="np. 812345678"
            className="text-center font-mono text-lg font-bold tracking-[0.2em]"
            autoFocus={!defaultCard}
          />
        </Field>
        <Field label="Prywatny PIN menedżera (4 cyfry)">
          <Input
            inputMode="numeric"
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="••••"
            className="text-center font-mono text-2xl font-bold tracking-[0.5em]"
            autoFocus={Boolean(defaultCard)}
          />
        </Field>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Btn type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Anuluj
          </Btn>
          <Btn type="submit" disabled={busy || card.replace(/\D/g, "").length < 6 || pin.replace(/\D/g, "").length !== 4}>
            <KeyRound className="h-4 w-4" /> {busy ? "Sprawdzam…" : "Potwierdź"}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
