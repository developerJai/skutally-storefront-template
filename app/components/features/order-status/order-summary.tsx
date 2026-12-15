"use client";

import { Link } from "react-router";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Button } from "~/components/ui/button";
import { CaretDown, CaretUp, ArrowRight, Package } from "@phosphor-icons/react";
import { useState } from "react";
import { formatCurrency } from "./utils";
import type { OrderStatusOrder, OrderLineItem } from "./types";

interface OrderSummaryProps {
  order: OrderStatusOrder;
}

export function OrderSummary({ order }: OrderSummaryProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const lineItems = order.lineItems || [];
  
  // Calculate total item count by summing quantities
  const itemCount = lineItems.reduce((sum: number, item: OrderLineItem) => sum + (item.quantity || 0), 0);

  return (
    <Card className="border-border bg-card shadow-card overflow-hidden">
      {/* Two overrides of the CardHeader defaults, both about spacing:
          - no pb-*: Card's own flex gap-6 already separates header from
            content, so a pb-4 added to that gap instead of replacing it.
          - grid-rows-[auto]: the default grid-rows-[auto_auto] declares a
            second row for a CardDescription. We render only a title, so that
            row sits empty — but its 6px row-gap still counts, padding the
            header underneath the title and leaving the card bottom-heavy
            (26px above the title, 31px below). One explicit row drops the
            phantom gap; auto-rows-min keeps gap-1.5 working if a description
            is ever added. */}
      <CardHeader className="grid-rows-[auto]">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-lg font-display font-medium truncate">
            Order Details
          </CardTitle>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-sm text-muted-foreground whitespace-nowrap">
              {itemCount} {itemCount === 1 ? "item" : "items"}
            </span>
            <button
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-1 hover:bg-muted rounded-md transition-colors lg:hidden"
              aria-label={isExpanded ? "Collapse" : "Expand"}
            >
              {isExpanded ? (
                <CaretUp className="h-4 w-4 text-muted-foreground" />
              ) : (
                <CaretDown className="h-4 w-4 text-muted-foreground" />
              )}
            </button>
          </div>
        </div>
      </CardHeader>

      <CardContent className={`space-y-6 ${!isExpanded ? "hidden lg:block" : ""}`}>
        {/* Product List */}
        <div className="space-y-4 max-h-80 overflow-y-auto pr-1 -mx-2 px-2 sm:mx-0 sm:px-0">
          {lineItems.length === 0 ? (
            <div className="text-center py-4 text-muted-foreground">
              <Package className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No items in this order</p>
            </div>
          ) : (
            lineItems.map((item: OrderLineItem) => {
              const unitPrice = item.unitPrice || 0;
              const quantity = item.quantity || 0;
              const totalPrice = item.totalPrice || (unitPrice * quantity);
              const showUnitPrice = quantity > 1;
              
              return (
                <div
                  key={item.id}
                  className="flex gap-3 sm:gap-4 p-3 sm:p-4 rounded-lg border border-border bg-muted"
                >
                  {/* Thumbnail */}
                  <div className="h-16 w-16 sm:h-20 sm:w-20 shrink-0 rounded-lg border border-border bg-card overflow-hidden">
                    {item.variant?.mainPhoto?.url ? (
                      <img
                        src={item.variant.mainPhoto.url}
                        alt={item.variant?.product?.title || item.description || "Product"}
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                          (e.target as HTMLImageElement).parentElement?.classList.add('flex', 'items-center', 'justify-center');
                        }}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Package className="h-8 w-8 text-muted-foreground/30" />
                      </div>
                    )}
                  </div>

                  {/* Product Info */}
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate text-foreground">
                      {item.variant?.product?.title || item.description || "Unknown Product"}
                    </p>
                    {item.variant?.options && item.variant.options.filter(Boolean).length > 0 && (
                      <p className="text-sm text-muted-foreground mt-0.5">
                        {item.variant.options.filter(Boolean).join(" / ")}
                      </p>
                    )}
                    <p className="text-sm text-muted-foreground mt-2">
                      Qty: <span className="text-foreground font-medium">{quantity}</span>
                    </p>
                  </div>

                  {/* Price Section - Right aligned */}
                  <div className="flex flex-col items-end justify-center shrink-0 min-w-0">
                    {/* Total Price */}
                    <p className="font-display font-bold text-foreground text-base sm:text-lg">
                      ${totalPrice.toFixed(2)}
                    </p>
                    {/* Unit Price - only show if quantity > 1 */}
                    {showUnitPrice && (
                      <p className="text-xs sm:text-sm text-muted-foreground">
                        ${unitPrice.toFixed(2)} each
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pricing Breakdown. pt-6 mirrors the 24px the CardContent's
            space-y-6 puts above the divider, so every rule in this card sits
            midway between its sections — same rhythm as the main card. */}
        <div className="space-y-3 border-t border-border pt-6">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="text-foreground">
              {/* The reduced payable summary has no subtotal; totalLineItems
                  is the same figure under the name the summary carries. */}
              {formatCurrency(order.subtotal ?? order.totalLineItems ?? 0)}
            </span>
          </div>

          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Shipping</span>
            <span className="text-foreground">
              {formatCurrency(order.totalShipping || 0)}
            </span>
          </div>

          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">
              Tax {order.taxesIncluded && "(included)"}
            </span>
            <span className="text-foreground">
              {formatCurrency(order.totalTax || 0)}
            </span>
          </div>
        </div>

        {/* Total - its own section on the card's 24px rhythm: 24 above the
            divider (space-y-6) and 24 below it (pt-6). */}
        <div className="flex justify-between border-t border-border pt-6 font-display font-bold text-lg">
          <span className="text-foreground">Total</span>
          <span className="text-foreground">
            {formatCurrency(order.total || 0)}
          </span>
        </div>

        {/* Continue Shopping Button. No divider or extra padding here: the
            CardContent's space-y-6 supplies the 24px gap — same as the cart. */}
        <div>
          <Button asChild className="w-full">
            <Link to="/products">
              Continue Shopping
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
