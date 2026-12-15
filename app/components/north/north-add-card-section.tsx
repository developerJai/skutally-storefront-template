import { useCallback, useEffect, useRef, useState } from "react";
import { SpinnerGap, LockSimple, WarningCircle, Plus } from "@phosphor-icons/react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { northValidationErrors, useNorthCheckout } from "./north-checkout-provider";
import { emptyBody, type JsonBody } from "~/lib/json";

// The container North mounts its hosted card iframe into. Deliberately NOT the
// checkout section's id — the two must never fight over the same node.
const CONTAINER_ID = "north-add-card-fields";

export interface NorthAddCardSectionProps {
  /** Offer a nickname field ("Personal Visa") alongside the card entry. */
  withNickname?: boolean;
  /** Called with the freshly vaulted card once the server has verified it. */
  onSaved: (customerPaymentMethod: any) => void;
  onCancel?: () => void;
}

/**
 * "Add a card on file" — the storefront profile's card-entry panel.
 *
 * Sibling of <NorthCheckoutSection>, but for SAVING a card instead of charging
 * one: there is no amount, nothing is billed, and the session is created with
 * transactionType STORAGE. Submitting the hosted fields vaults the card at North
 * and yields a stored-credential BRIC, which our server reads back through the
 * session-status endpoint (StorefrontMutations::AddNorthCustomerPaymentMethod ->
 * PaymentMethods::North#save_card_from_storage_session!). The browser never
 * reports the outcome — it only carries the session token.
 *
 * Why STORAGE rather than reusing a sale's BRIC: North's certification team
 * flagged that a BRIC harvested from a Sale is only valid for 13 months, so
 * putting a card on file can't depend on making a purchase.
 *
 * There is deliberately NO postal-code field of our own: North's hosted form
 * collects and verifies it (enabled in Checkout Designer). A second field would
 * duplicate it and could disagree with what was actually verified.
 */
export function NorthAddCardSection({
  withNickname = true,
  onSaved,
  onCancel,
}: NorthAddCardSectionProps) {
  const { ready, loadError } = useNorthCheckout();
  const [mounting, setMounting] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sessionTokenRef = useRef<string | null>(null);

  const createStorageSession = useCallback(async (): Promise<string> => {
    const response = await fetch("/api/payment-methods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ intent: "createNorthStorageSession" }),
    });
    const json = await response.json<JsonBody>().catch(emptyBody);
    if (!response.ok || !json.token) {
      throw new Error(json.error || `Couldn't start the card form (${response.status})`);
    }
    return json.token as string;
  }, []);

  // Mount the hosted fields exactly once, as soon as checkout.js is ready.
  // checkout.mount() is effectively one-shot, so this must never be torn down
  // and re-run for the life of the panel — the caller gets a fresh instance by
  // remounting the whole component (a keyed dialog) instead.
  useEffect(() => {
    if (!ready || loadError) return;
    if (mounted || mounting) return;

    let cancelled = false;
    setMounting(true);
    setError(null);

    (async () => {
      try {
        const token = await createStorageSession();
        if (cancelled) return;
        sessionTokenRef.current = token;

        const container = document.getElementById(CONTAINER_ID);
        if (container) container.innerHTML = "";
        if (!window.checkout?.mount) throw new Error("North checkout.js is not ready.");

        await window.checkout.mount(token, CONTAINER_ID);
        if (cancelled) return;

        setMounted(true);
      } catch (e: any) {
        if (!cancelled) {
          sessionTokenRef.current = null;
          setError(e?.message || "Couldn't load the secure card fields.");
        }
      } finally {
        if (!cancelled) setMounting(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loadError]);

  const handleSave = async () => {
    if (!mounted || !sessionTokenRef.current || !window.checkout?.submit) {
      setError("The card fields aren't ready yet.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      // Vaults the card at North for real. Resolves for approvals AND declines;
      // throws on hard errors — the server call below is what tells us which.
      //
      // It also resolves when North's own field validation refuses the form, in
      // which case nothing was vaulted and the session is still good. Say which
      // fields are wrong, in North's words, instead of asking the server about a
      // card it was never given.
      const submitResult = await window.checkout.submit();
      const validationErrors = northValidationErrors(submitResult);
      if (validationErrors.length > 0) {
        throw new Error(validationErrors.join(" "));
      }

      const response = await fetch("/api/payment-methods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          intent: "addNorthCard",
          sessionToken: sessionTokenRef.current,
          name: name.trim() || null,
        }),
      });
      const json = await response.json<JsonBody>().catch(emptyBody);
      if (!response.ok || !json.success) {
        // North's own wording ("DECLINE ... auth_resp 05, avs N") comes through
        // here — it says what to fix, so surface it verbatim.
        throw new Error(json.error || `Couldn't save the card (${response.status})`);
      }

      onSaved(json.customerPaymentMethod);
    } catch (e: any) {
      setError(e?.message || "Couldn't save the card. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (loadError) {
    return (
      <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
        <WarningCircle size={18} className="mt-0.5 shrink-0" />
        <span>
          Couldn't load the secure card fields. North Embedded Checkout is US-only and may
          be blocked by an ad/privacy blocker, VPN, or network. Please disable blockers and retry.
        </span>
      </div>
    );
  }

  const busy = saving || mounting || !mounted;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LockSimple size={16} />
        <span>Your card is stored securely by North. We never see your card number.</span>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/20 bg-destructive/10 p-4">
          <div className="flex items-start gap-3">
            <WarningCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" weight="fill" />
            <p className="text-sm break-words text-destructive">{error}</p>
          </div>
        </div>
      )}

      {/* North serves the fields from another origin (checkout.north.com) and its
          checkout.js sizes the iframe inline with NO resize postMessage — nothing
          on our page can reach inside to measure it or hide its scrollbars. The
          iframe gets far more height than its content needs, so North never draws a
          scrollbar in the first place, and the clip box picks what is visible.

          THE CLIP HEIGHT IS THE SAME BUDGET AS <NorthCheckoutSection> — the two
          mount the same hosted form, so change both or neither. The long version of
          the reasoning lives there; the short version:

            tallest config (sandbox banner + Apple Pay + Google Pay above the card
            rows) — postal-code input bottom 522px, North's form card ends 545px.

          This panel sat at 420px while its sibling was raised to 540px, which is
          what hid the postal-code input: measured in the dialog at its real width
          (512px wide, 464px of content), with both wallet buttons and no sandbox
          banner, North's rows have a 108px pitch and the postal input ends 467px
          down — its label rendered and its input fell past the clipped edge.

          Undershooting hides an input; overshooting only shows more of North's own
          page under the form. So if their Checkout Designer config grows a row
          ("Name on Card", a billing-address block), this is the number to raise.

          WIDTH AND MAT are the checkout section's whole-pixel recipe, which this
          panel used to be missing — that's what "the modal is not displaying
          properly" turned out to be. North's form is full-bleed, so each input's
          side borders ARE the hosted page's first/last pixel columns; whenever the
          iframe's edges land off the device-pixel grid (display scaling, browser
          zoom — reproduced at deviceScaleFactor 1.1, and the report's screenshot
          was at ~1.79x), the rasteriser drops those columns and the inputs lose
          their side borders. round() pins the width to whole CSS pixels and the
          fixed margin-left (not margin auto, which halves the leftover and can
          re-introduce the half pixel) keeps both edges on the grid. The p-5 mat
          carries the SAME #1c1c1f North themes the form card with, so the
          full-bleed form reads as padded instead of running into our border —
          and light mode inverts the dark-themed iframe exactly as checkout does.
          Full rationale in <NorthCheckoutSection>; change these together too.

          North sets width/height inline, hence !important. */}
      <style>{`
        #${CONTAINER_ID} { width: 100%; height: 540px; box-sizing: border-box; overflow: hidden; }
        #${CONTAINER_ID} iframe {
          display: block;
          width: calc(100% - 12px) !important;
          width: round(down, calc(100% - 12px), 1px) !important;
          height: 800px !important;
          margin-left: 6px;
          border: 0;
        }
        .north-add-card-frame { background: #1c1c1f; }
        .light .north-add-card-frame { background: #e3e3e0; }
        .light #${CONTAINER_ID} iframe { filter: invert(1) hue-rotate(180deg); }
      `}</style>
      <div className="north-add-card-frame relative overflow-hidden rounded-xl border border-border p-5">
        {(mounting || !ready) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-background/95 text-sm text-muted-foreground">
            <SpinnerGap size={18} className="animate-spin" />
            Loading secure card fields…
          </div>
        )}
        {/* North mounts its hosted card iframe inside this element. Never put it
            (or any ancestor) in display:none while it's live — the cross-origin
            iframe blanks and mount() can't be re-run. */}
        <div id={CONTAINER_ID} />
      </div>

      {withNickname && (
        <div className="space-y-2">
          <Label htmlFor="north-card-nickname">Card name (optional)</Label>
          <Input
            id="north-card-nickname"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Personal Visa"
            maxLength={255}
            disabled={saving}
          />
        </div>
      )}

      <div className="flex justify-end gap-2 pt-1">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        )}
        <Button type="button" onClick={handleSave} disabled={busy}>
          {saving ? (
            <>
              <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
              Saving…
            </>
          ) : (
            <>
              <Plus className="mr-2 h-4 w-4" />
              Save card
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
