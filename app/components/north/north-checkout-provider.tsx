import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

const CHECKOUT_JS = "https://checkout.north.com/checkout.js";

/**
 * The origin North serves both checkout.js AND the hosted-field iframe from —
 * and therefore the only origin whose postMessages we act on. Derived from the
 * script URL so the two can never drift apart.
 *
 * See the wallet handler in <NorthCheckoutSection>: Apple Pay / Google Pay are
 * rendered by North inside that iframe, and a postMessage is the only way we
 * hear that one of them went through.
 */
export const NORTH_CHECKOUT_ORIGIN = new URL(CHECKOUT_JS).origin;

interface NorthCheckoutContextValue {
  /** True once checkout.js is loaded and `window.checkout.mount` is callable. */
  ready: boolean;
  /** True if the script failed to load (region block, ad-blocker, network). */
  loadError: boolean;
}

const NorthCheckoutContext = createContext<NorthCheckoutContextValue | null>(null);

/**
 * Loads North's Embedded Checkout script (checkout.js) and exposes a `ready`
 * flag once the global `checkout` object is available. This is the React
 * analog of the backoffice `north_checkout_controller.js` loadScript() step —
 * no Propelr/Collect.js involved; North hosts the card fields entirely.
 *
 * The script tag carries no secrets. The session token (created server-side)
 * is what scopes a mount to a specific merchant + amount, and that's fetched
 * per-payment by <NorthCheckoutSection>.
 *
 * Embedded Checkout is US-only and the fields are domain-locked in Production
 * (CSP frame-ancestors) — each tenant storefront domain must be registered on
 * the North checkout config. Draft Mode relaxes this for localhost/staging.
 */
export function NorthCheckoutProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const markReady = () => {
      if (!cancelled) setReady(true);
    };

    // Already loaded (e.g. navigating back to checkout within the SPA).
    if (typeof window !== "undefined" && (window as any).checkout?.mount) {
      markReady();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-north-checkout="true"]`
    );

    const onLoad = () => {
      if ((window as any).checkout?.mount) markReady();
      else if (!cancelled) setLoadError(true);
    };
    const onError = () => {
      if (!cancelled) setLoadError(true);
    };

    if (existing) {
      existing.addEventListener("load", onLoad);
      existing.addEventListener("error", onError);
      // If it finished loading before we attached, check the global directly.
      if ((window as any).checkout?.mount) markReady();
    } else {
      const script = document.createElement("script");
      script.src = CHECKOUT_JS;
      script.async = true;
      script.dataset.northCheckout = "true";
      script.addEventListener("load", onLoad);
      script.addEventListener("error", onError);
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
      existing?.removeEventListener("load", onLoad);
      existing?.removeEventListener("error", onError);
    };
  }, []);

  const value = useMemo<NorthCheckoutContextValue>(
    () => ({ ready, loadError }),
    [ready, loadError]
  );

  return (
    <NorthCheckoutContext.Provider value={value}>
      {children}
    </NorthCheckoutContext.Provider>
  );
}

/**
 * North's OWN field validation, which runs inside the hosted iframe before it
 * ever contacts EPX. Captured against production on 2026-10-22 by calling
 * `checkout.submit()` with every field left empty:
 *
 *   { type: "failure",
 *     data: { validationErrors: {
 *       card: "Enter a valid card number.",
 *       expiration: "Enter a valid date as MM/YY.",
 *       cvv: "Enter your three digit card CVV.",
 *       "billing-zip": "Enter a valid postal code." } } }
 *
 * Two things follow, and both matter:
 *
 *   • `submit()` RESOLVES with this. Reading checkout.js, it only ever rejects
 *     on its own 10s timeout — so a discarded return value looks exactly like
 *     an approval to the caller.
 *   • Nothing was sent to North, so the session is NOT spent. The shopper can
 *     correct the fields and submit the same session again.
 *
 * Accepts the envelope North posts (`{ type: "submitResponse", data: <this> }`),
 * the value `submit()` resolves with, or a bare payload, because the SDK's
 * onPaymentComplete callback and the raw postMessage hand back different depths.
 */
export function northValidationErrors(payload: unknown): string[] {
  const p = payload as any;
  const errors =
    p?.data?.validationErrors ?? p?.data?.data?.validationErrors ?? p?.validationErrors;
  if (!errors || typeof errors !== "object") return [];

  return Object.values(errors).filter((message): message is string => typeof message === "string");
}

export function useNorthCheckout(): NorthCheckoutContextValue {
  const ctx = useContext(NorthCheckoutContext);
  if (!ctx) {
    throw new Error("useNorthCheckout must be used inside a <NorthCheckoutProvider>");
  }
  return ctx;
}
