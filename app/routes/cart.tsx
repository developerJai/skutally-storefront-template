import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useRevalidator, useLocation } from "react-router";
import type { Route } from "./+types/cart";
import { MainLayout } from "~/components/layout";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Separator } from "~/components/ui/separator";

// Navigation state for product detail links
const CART_PRODUCT_LINK_STATE = { from: 'cart' as const };
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  ShoppingCart,
  ArrowRight,
  Package,
  Trash,
  Minus,
  Plus,
  SpinnerGap,
  Warning,
  MapPin,
  FloppyDisk,
} from "@phosphor-icons/react";
import { Badge } from "~/components/ui/badge";
import { getBrandLogoUrl, getBrandStoreName } from "~/lib/brand";
import { useCartStore } from "~/lib/stores";
import { useCartActions } from "~/lib/hooks";
import { apiFetch } from "~/lib/api-client";
import { cn } from "~/lib/utils";
import { toast } from "sonner";
import { FulfillmentSelector } from "~/components/features";
import type { CartItem, Address, Location, FulfillmentType } from "~/lib/types";
import { buildProductPath } from "~/lib/slug";
import { getBrandName } from "~/lib/seo/brand";
import { createApiClient, getAccount, getMe } from "~/lib/rest/api.server";
import { emptyBody, type JsonBody } from "~/lib/json";
import { getTokenFromSession } from "~/lib/session.server";

export function meta({ matches }: Route.MetaArgs) {
  const brand = getBrandName(matches);
  return [
    { title: `Cart | ${brand}` },
    { name: "description", content: "Your shopping cart" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

// No dummy data - everything is fetched dynamically from the API

export async function loader({ request }: Route.LoaderArgs) {
  const token = await getTokenFromSession(request);
  const client = await createApiClient(request);

  try {
    // Fetch both account and user data
    const [accountResponse, userResponse] = await Promise.all([
      getAccount(client),
      getMe(client).catch(() => ({ data: null, error: null })),
    ]);

    const criticalError = accountResponse.error || userResponse.error;
    const accountData = accountResponse.data;
    const userData = userResponse.data;

    // Extract pickup locations from account (skipping empty entries)
    const locations = (accountData?.locations || []).filter((loc: any) => loc != null);

    // Find primary pickup location (storefront_main_location or first enabled for online store)
    const pickupLocation = locations.find((loc: any) => loc.pickUpCartEnabled !== false) || locations[0] || null;

    // Extract shipping addresses from customer data (only if user is logged in)
    const shippingAddresses = userData?.customer?.addresses || [];

    return {
      account: {
        name: getBrandStoreName(),
        logoUrl: getBrandLogoUrl(),
      },
      shippingEnabled: accountData?.shippingEnabled ?? true,
      pickupLocation,
      shippingAddresses,
      isAuthenticated: !!token,
      apiError: criticalError || undefined,
    };
  } catch (error) {
    console.error("Cart loader error:", error);
    // Return empty data on error - no dummy fallbacks
    return {
      account: null,
      shippingEnabled: true,
      pickupLocation: null,
      shippingAddresses: [],
      isAuthenticated: false,
    };
  }
}

// The outline variant's hover is a few percent of white, which is almost
// invisible on the dark card. Tint the quantity steppers with the primary
// colour instead so the hover target is unmistakable in both themes.
const quantityButtonClasses =
  "h-8 w-8 hover:border-primary/50 hover:bg-primary/10 hover:text-primary dark:hover:border-primary/50 dark:hover:bg-primary/15 dark:hover:text-primary";

// Resting surface is the TextSwitch's selected-tab treatment (see
// text-switch.tsx), so the remove control reads as a raised target on the card
// rather than a bare glyph.
//
// The ghost variant hovers to the brand accent, which puts a red glyph on a
// yellow wash. Tint the remove button with the destructive colour instead so
// it reads as a delete action and stays legible in both themes. The dark wash
// stays light enough that the red glyph keeps its contrast against it.
const removeButtonClasses =
  "shrink-0 h-8 w-8 border border-border bg-background shadow-md text-muted-foreground " +
  "dark:border-white/25 dark:bg-white/[0.16] dark:shadow-black/60 dark:ring-1 dark:ring-inset dark:ring-white/5 " +
  "hover:bg-destructive/10 hover:text-destructive hover:border-destructive/40 " +
  "dark:hover:bg-destructive/10 dark:hover:text-destructive dark:hover:border-destructive/40";

export default function Cart({ loaderData }: Route.ComponentProps) {
  const { account, shippingEnabled, pickupLocation, shippingAddresses: loaderShippingAddresses, isAuthenticated } = loaderData;
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const [isNavigatingToCheckout, setIsNavigatingToCheckout] = useState(false);
  
  // Local state for shipping addresses to support optimistic updates
  const [shippingAddresses, setShippingAddresses] = useState<Address[]>(loaderShippingAddresses || []);
  
  // Sync with loader data when it changes (e.g., after revalidation)
  useEffect(() => {
    setShippingAddresses(loaderShippingAddresses || []);
  }, [loaderShippingAddresses]);
  const {
    totalItems,
    subtotal,
    isEmpty,
    isLoading: isCartLoading,
    fulfillmentType,
    selectedShippingAddressId,
    setFulfillmentType,
    setSelectedLocationId,
    setSelectedShippingAddressId,
  } = useCartStore();
  const { items, updateItemQuantity, removeItem, clearCart, clearCartItems, isItemLoading } = useCartActions();
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  // Save the current cart as a draft sales order ("Quote") that the user can
  // come back to and complete later. Same endpoint and intent as the checkout
  // page's previous behavior — moved here so users can save without having
  // to start the checkout flow first.
  const handleSaveAsDraft = async () => {
    setIsSavingDraft(true);
    try {
      const response = await apiFetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ intent: "requestQuote" }),
      });

      if (!response.ok) {
        const error = await response.json<JsonBody>().catch(emptyBody);
        throw new Error(error.error || "Failed to save draft");
      }

      const data = await response.json<JsonBody>();
      const draftNumber = data.salesOrder?.formattedNumber;

      clearCartItems();

      toast.success("Draft saved", {
        description: draftNumber ? `Quote ${draftNumber}` : undefined,
      });
      navigate("/orders?tab=quotes");
    } catch (error: any) {
      console.error("Failed to save draft:", error);
      toast.error("Failed to save draft", {
        description: error?.message,
      });
    } finally {
      setIsSavingDraft(false);
    }
  };

  // Force fulfillment type to pickup when shipping is disabled for this account
  useEffect(() => {
    if (!shippingEnabled && fulfillmentType === "ship") {
      setFulfillmentType("pick_up");
    }
  }, [shippingEnabled, fulfillmentType, setFulfillmentType]);

  // Track unshippable items highlight (shown when attempting to switch to shipping)
  const [showUnshippableHighlight, setShowUnshippableHighlight] = useState(false);

  const unshippableItems = useMemo(
    () => items.filter((item) => item.canBeShipped === false && item.availability !== 'out_of_stock'),
    [items]
  );

  const handleFulfillmentTypeChange = useCallback((type: FulfillmentType) => {
    // Prevent switching to shipping mode when unshippable items exist
    if (type === "ship" && unshippableItems.length > 0) {
      const count = unshippableItems.length;
      const suffix = count > 1 ? "s" : "";
      toast.error(`${count} item${suffix} cannot be shipped`, {
        description: `Please remove ${count === 1 ? "this item" : "these items"} from your cart to continue with shipping.`,
        duration: 5000,
      });
      // Show highlight on unshippable items (persists until items are removed)
      setShowUnshippableHighlight(true);
      // Prevent mode switch
      return;
    }
    
    // Clear highlight when switching to pickup or when no unshippable items
    if (type === "pick_up") {
      setShowUnshippableHighlight(false);
    }
    
    setFulfillmentType(type);
    if (type === "pick_up" && pickupLocation) {
      setSelectedLocationId(pickupLocation.id || null);
    } else if (type === "ship") {
      setSelectedLocationId(null);
    }
  }, [unshippableItems, setFulfillmentType, pickupLocation, setSelectedLocationId]);

  // Clear highlight when all unshippable items are removed
  useEffect(() => {
    if (unshippableItems.length === 0) {
      setShowUnshippableHighlight(false);
    }
  }, [unshippableItems]);

  // Refetch addresses after adding new one
  const refetchAddresses = () => {
    revalidator.revalidate();
  };

  // Handle newly created address — optimistically inject into addresses list
  // and select it immediately for a responsive UX
  const handleAddressCreated = (newAddress: Address) => {
    if (newAddress.id) {
      // Optimistically add the new address to the list
      setShippingAddresses((prev) => {
        const alreadyExists = prev.some((a) => a.id === newAddress.id);
        if (alreadyExists) return prev;
        return [...prev, newAddress];
      });
      // Select the new address immediately
      setSelectedShippingAddressId(newAddress.id);
    }
    // Still revalidate to ensure we have the latest server state
    refetchAddresses();
  };

  // Find selected shipping address (component handles fallback internally)
  const selectedShippingAddress = shippingAddresses?.find(
    (addr: Address) => addr.id === selectedShippingAddressId
  ) || null;

  const handleUpdateQuantity = (item: CartItem, newQuantity: number) => {
    if (newQuantity <= 0) {
      handleRemoveItem(item);
    } else if (newQuantity > item.stock && item.stock > 0) {
      toast.error("Not enough stock", {
        description: `Only ${item.stock} available`,
      });
    } else {
      updateItemQuantity(item.variantId, newQuantity);
    }
  };

  const handleRemoveItem = async (item: CartItem) => {
    await removeItem(item.variantId);
  };

  const handleClearCart = () => {
    clearCart();
    toast.success("Cart cleared", {
      description: "All items have been removed",
    });
  };

  return (
    <MainLayout>
      <div className="container mx-auto px-4 py-5 lg:py-6">
        {/* Header rhythm copied from the products page (same py-5 lg:py-6,
            mb-5 lg:mb-6, gap-3 lg:gap-4, mt-1 text-sm description): QA asked
            for the cart heading, description and heading-to-card spacing to
            match it exactly. */}
        <div className="mb-5 flex flex-col gap-3 lg:mb-6 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          {/* Left: Title + Clear Cart on mobile */}
          <div>
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-semibold tracking-tight">Your Cart</h1>
              {!isEmpty && (
                <Button variant="ghost" size="sm" onClick={handleClearCart} className="lg:hidden">
                  <Trash className="mr-2 h-4 w-4" />
                  Clear Cart
                </Button>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {totalItems} {totalItems === 1 ? "item" : "items"}
            </p>
          </div>

          {/* Right: Clear Cart (desktop) + Fulfillment Selector */}
          {!isEmpty && (
            <div className="flex items-center gap-4">
              {/* Clear Cart Button - hidden on mobile, shown on lg+ */}
              <Button variant="ghost" size="sm" onClick={handleClearCart} className="hidden lg:flex">
                <Trash className="mr-2 h-4 w-4" />
                Clear Cart
              </Button>

              {/* Inline Fulfillment Selector */}
              {/* pt-3.5/pb-1.5 like the products page box: the 28px address
                  row carries ~9px of empty slack below its text, so symmetric
                  padding read bottom-heavy — see products.tsx for the math. */}
              <div className="w-full lg:w-[380px] px-3.5 pt-3.5 pb-1.5 rounded-lg border border-border bg-card backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-200">
                <FulfillmentSelector
                  fulfillmentType={fulfillmentType}
                  onFulfillmentTypeChange={handleFulfillmentTypeChange}
                  pickupLocation={pickupLocation}
                  selectedShippingAddress={selectedShippingAddress}
                  shippingAddresses={shippingAddresses}
                  onShippingAddressChange={(addressId: string) => {
                    setSelectedShippingAddressId(addressId);
                  }}
                  isAuthenticated={isAuthenticated}
                  showAddAddress={isAuthenticated}
                  refetchAddresses={refetchAddresses}
                  onAddressCreated={handleAddressCreated}
                  shippingEnabled={shippingEnabled}
                />
              </div>
            </div>
          )}
        </div>

        {isCartLoading ? (
          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <div className="rounded-full bg-primary/10 p-6 mb-6">
                <SpinnerGap className="h-12 w-12 text-primary animate-spin" />
              </div>
              <h2 className="text-xl font-medium mb-2">
                Loading your cart...
              </h2>
              <p className="text-muted-foreground text-center max-w-md">
                Please wait while we fetch your cart items.
              </p>
            </CardContent>
          </Card>
        ) : isEmpty ? (
          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <div className="rounded-full bg-muted p-6 mb-6">
                <ShoppingCart className="h-12 w-12 text-muted-foreground" />
              </div>
              <h2 className="text-xl font-medium mb-2">
                Your cart is empty
              </h2>
              <p className="text-muted-foreground text-center max-w-md mb-6">
                Looks like you haven't added any products to your cart yet.
                Start shopping to fill it up!
              </p>
              <Button asChild>
                <Link to="/products">
                  Browse Products
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 lg:gap-8 lg:grid-cols-3">
            {/* Cart Items */}
            <div className="lg:col-span-2 space-y-4">
              {items.map((item) => {
                const loading = isItemLoading(item.variantId);
                const isUnshippable = item.canBeShipped === false && item.availability !== 'out_of_stock';
                // Show "Pickup Only" badge when in shipping mode with unshippable items
                const isPickupOnly = (showUnshippableHighlight && isUnshippable) || (fulfillmentType === "ship" && isUnshippable);
                const isHighlighted = showUnshippableHighlight && isUnshippable;
                return (
                  <Card
                    key={item.variantId}
                    className={`border-border bg-card overflow-hidden transition-all duration-300 ${loading ? 'opacity-70' : ''} ${isHighlighted ? 'ring-2 ring-yellow-500 border-yellow-500 bg-yellow-500/5' : ''}`}
                  >
                    <CardContent className="p-0">
                      <div className="flex gap-4 px-4">
                        {/* Product Image */}
                        <Link
                          to={buildProductPath(item.variantId, item.name, item.options)}
                          state={CART_PRODUCT_LINK_STATE}
                          className="shrink-0"
                        >
                          <div className="h-24 w-24 rounded-lg bg-muted flex items-center justify-center overflow-hidden relative">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Package className="h-8 w-8 text-muted-foreground" />
                            )}
                            {/* Loading overlay */}
                            {loading && (
                              <div className="absolute inset-0 bg-background/50 flex items-center justify-center">
                                <SpinnerGap className="h-6 w-6 animate-spin text-primary" />
                              </div>
                            )}
                          </div>
                        </Link>

                        {/* Product Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-mono text-muted-foreground">
                                {item.sku}
                              </p>
                              <Link to={buildProductPath(item.variantId, item.name, item.options)} state={CART_PRODUCT_LINK_STATE}>
                                <h3 className="font-medium text-lg hover:text-primary transition-colors line-clamp-2">
                                  {item.name}
                                </h3>
                              </Link>
                              {item.options && item.options.filter(Boolean).length > 0 && (
                                <p className="text-xs text-muted-foreground mt-1">
                                  {item.options.filter(Boolean).join(" / ")}
                                </p>
                              )}
                              {/* Low Stock Badge */}
                              {item.availability === 'low_stock' && !isPickupOnly && (
                                <Badge 
                                  variant="outline" 
                                  className="mt-2 w-fit border-amber-600/25 bg-amber-50 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300"
                                >
                                  <Warning className="mr-1 h-3 w-3" />
                                  Low Stock
                                </Badge>
                              )}
                              {/* Inline alert for unshippable items when shipping mode */}
                              {isPickupOnly && (
                                <Badge 
                                  variant="outline" 
                                  className="mt-2 w-fit border-destructive bg-destructive/10 text-destructive"
                                >
                                  <MapPin className="mr-1 h-3 w-3" />
                                  Pickup Only
                                </Badge>
                              )}
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove ${item.name} from cart`}
                              className={removeButtonClasses}
                              onClick={() => handleRemoveItem(item)}
                              disabled={loading}
                            >
                              {/* Bold weight: the regular stroke is thin
                                  enough that antialiasing washes the red out
                                  against the dark card. */}
                              <Trash className="h-4 w-4" weight="bold" aria-hidden="true" />
                            </Button>
                          </div>

                          {/* Price and Quantity */}
                          <div className="mt-4 flex items-center justify-between">
                            {/* Quantity Controls with Dropdown */}
                            <div className="flex items-center gap-2">
                              <Button
                                variant="outline"
                                size="icon"
                                aria-label={`Decrease quantity of ${item.name}`}
                                className={quantityButtonClasses}
                                onClick={() =>
                                  handleUpdateQuantity(item, item.quantity - 1)
                                }
                                disabled={loading}
                              >
                                <Minus className="h-3 w-3" aria-hidden="true" />
                              </Button>
                              <div className={`relative ${loading ? 'opacity-60' : ''}`}>
                                <Select
                                  value={item.quantity.toString()}
                                  onValueChange={(value) =>
                                    handleUpdateQuantity(item, parseInt(value))
                                  }
                                >
                                  <SelectTrigger
                                    aria-label={`Quantity for ${item.name}`}
                                    className="w-16 h-8 text-center text-sm px-2 justify-center [&>svg]:hidden"
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {/* Generate stock list from 1 to item.stock (same as old Ionic project) */}
                                    {Array.from(Array(item.stock > 0 ? item.stock : 99).keys())
                                      .map((i) => i + 1)
                                      .map((qty) => (
                                        <SelectItem key={qty} value={qty.toString()}>
                                          {qty}
                                        </SelectItem>
                                      ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <Button
                                variant="outline"
                                size="icon"
                                aria-label={`Increase quantity of ${item.name}`}
                                className={quantityButtonClasses}
                                onClick={() =>
                                  handleUpdateQuantity(item, item.quantity + 1)
                                }
                                disabled={
                                  loading || (item.stock > 0 && item.quantity >= item.stock)
                                }
                              >
                                <Plus className="h-3 w-3" aria-hidden="true" />
                              </Button>
                            </div>

                            {/* Item Total */}
                            <div className="text-right">
                              <p className="text-base font-bold text-foreground">
                                ${(item.price * item.quantity).toFixed(2)}
                              </p>
                              {item.quantity > 1 && (
                                // mt-0 cancels the global "p:not(:first-child)"
                                // 24px margin, which would otherwise push this
                                // unit price away from the total it belongs to.
                                <p className="mt-0 text-xs text-muted-foreground">
                                  ${item.price.toFixed(2)} each
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Right Column: Order Summary */}
            <div className="lg:col-span-1 space-y-4">
              {/* Order Summary Card */}
              <Card className="border-border bg-card sticky top-24">
                {/* px-6 only: Card already supplies the 24px vertical padding,
                    so p-6 here would double it to 48px. */}
                <CardContent className="px-6">
                  <h2 className="text-base font-medium mb-4">
                    Order Summary
                  </h2>

                  <div className="space-y-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Subtotal ({totalItems} items)
                      </span>
                      <span>${subtotal.toFixed(2)}</span>
                    </div>
                    {fulfillmentType !== "pick_up" && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Shipping</span>
                        <span className="text-muted-foreground">
                          Calculated at checkout
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Tax</span>
                      <span className="text-muted-foreground">
                        Calculated at checkout
                      </span>
                    </div>
                  </div>

                  <Separator className="my-4" />

                  <div className="flex justify-between font-bold text-base">
                    <span>Estimated Total</span>
                    <span className="text-foreground">${subtotal.toFixed(2)}</span>
                  </div>

                  {/*
                    Cart actions:
                    - Authenticated: Proceed to Checkout (3/4 width) + Save as
                      Draft (1/4 width) side-by-side on sm+ screens, stacked
                      on mobile.
                    - Unauthenticated: Proceed to Checkout takes full width
                      (Save as Draft is hidden because drafts are per-customer).
                  */}
                  {/* mt-4, not mt-6: keeps the gap after Estimated Total on the
                      same 16px rhythm as the heading (mb-4) and separator (my-4). */}
                  <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 mt-4">
                    <Button
                      size="lg"
                      className={cn(
                        "w-full",
                        isAuthenticated && "sm:w-auto sm:flex-[2_1_auto]"
                      )}
                      disabled={isNavigatingToCheckout}
                      onClick={() => {
                        if (fulfillmentType === "ship" && unshippableItems.length > 0) {
                          const count = unshippableItems.length;
                          const suffix = count > 1 ? "s" : "";
                          toast.error(`${count} item${suffix} cannot be shipped`, {
                            description: `Please remove ${count === 1 ? "this item" : "these items"} from your cart to continue with shipping.`,
                            duration: 5000,
                          });
                          // Show highlight on unshippable items (persists until items are removed)
                          setShowUnshippableHighlight(true);
                          // Don't navigate to checkout - user needs to fix the issue first
                          return;
                        }
                        setIsNavigatingToCheckout(true);
                        navigate("/checkout");
                      }}
                    >
                      {isNavigatingToCheckout ? (
                        <>
                          <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
                          Loading Checkout...
                        </>
                      ) : (
                        <>
                          Proceed to Checkout
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </>
                      )}
                    </Button>

                    {isAuthenticated && (
                      <Button
                        size="lg"
                        variant="outline"
                        className="w-full sm:w-auto sm:flex-[1_0_auto]"
                        onClick={handleSaveAsDraft}
                        disabled={isSavingDraft || isNavigatingToCheckout}
                      >
                        {isSavingDraft ? (
                          <>
                            <SpinnerGap className="mr-2 h-4 w-4 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          <>
                            <FloppyDisk className="mr-2 h-4 w-4" />
                            Save as Draft
                          </>
                        )}
                      </Button>
                    )}
                  </div>

                  <Button
                    variant="outline"
                    className="w-full mt-3"
                    asChild
                  >
                    <Link to="/products">Continue Shopping</Link>
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
