"use client";

import { User, Envelope, Phone, MapPin, Storefront } from "@phosphor-icons/react";
import type { OrderStatusOrder, OrderAddress } from "./types";

interface ContactShippingSectionProps {
  customer: OrderStatusOrder["customer"];
  destinationAddress?: OrderStatusOrder["destinationAddress"];
  location?: OrderStatusOrder["location"];
  destinationType?: string;
}

export function ContactShippingSection({
  customer,
  destinationAddress,
  location,
  destinationType,
}: ContactShippingSectionProps) {
  const isPickup = destinationType === "pick_up";

  // Helper to format address in 2 lines max
  const formatAddress = (addr: OrderAddress | null | undefined) => {
    if (!addr) return null;
    
    // Line 1: Street address (combine address1 and address2 if present)
    const streetLine = addr.address2 
      ? `${addr.address1}, ${addr.address2}`
      : addr.address1;
    
    // Line 2: City, State ZIP, Country
    const cityStateZip = [addr.city, addr.state, addr.zipCode].filter(Boolean).join(" ");
    const locationLine = addr.countryCode 
      ? `${cityStateZip}, ${addr.countryCode}`
      : cityStateZip;
    
    return { streetLine, locationLine };
  };

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {/* Contact Information */}
      <div className="space-y-6">
        <h3 className="text-base font-medium text-foreground">
          Contact Information
        </h3>

        {/* Single-line rows: items-center keeps icon and text truly centered
            on each other, with no hand-tuned margin to drift when a line
            height changes. leading-5 pins the text to text-sm's 20px line so
            the base `p { leading-7 }` rule can't stretch the rows. */}
        <div className="space-y-2">
          {/* Name */}
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 shrink-0 text-muted-foreground" />
            <p className="mt-0 min-w-0 truncate text-sm leading-5 text-foreground">
              {customer?.businessName
                ? customer.businessName
                : `${customer?.firstName || ""} ${customer?.lastName || ""}`.trim() || "Customer"}
            </p>
          </div>

          {/* Email */}
          {customer?.email && (
            <div className="flex items-center gap-2">
              <Envelope className="h-4 w-4 shrink-0 text-muted-foreground" />
              <p className="mt-0 min-w-0 truncate text-sm leading-5 text-foreground">{customer.email}</p>
            </div>
          )}

          {/* Phone */}
          {(destinationAddress?.phone || location?.phoneNumber) && (
            <div className="flex items-center gap-2">
              <Phone className="h-4 w-4 shrink-0 text-muted-foreground" />
              <p className="mt-0 min-w-0 truncate text-sm leading-5 text-foreground">
                {destinationAddress?.phone || location?.phoneNumber}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Shipping/Pickup Address */}
      <div className="space-y-6">
        <h3 className="text-base font-medium text-foreground">
          {isPickup ? "Pickup Location" : "Shipping Address"}
        </h3>

        <div className="space-y-2">
          {/* leading-5 on each line: these p's carry no text-size utility, so
              the base `p { leading-7 }` rule would give 14px text a 28px line
              box and make this column read airier than the contact rows.
              space-y-2 then matches the contact column's row rhythm. mt-0 is
              load-bearing too: space-y-* sets margin-BOTTOM (Tailwind v4), so
              without it the base `p:not(:first-child)` rule stacks 24px of
              top margin between these lines. */}
          {isPickup && location ? (
            <div className="flex items-start gap-2">
              <Storefront className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-2 text-sm text-foreground">
                {location.name && (
                  <p className="mt-0 font-medium leading-5">{location.name}</p>
                )}
                {location.address && (
                  <>
                    {(() => {
                      const formatted = formatAddress(location.address);
                      return formatted ? (
                        <>
                          <p className="mt-0 leading-5">{formatted.streetLine}</p>
                          <p className="mt-0 leading-5">{formatted.locationLine}</p>
                        </>
                      ) : null;
                    })()}
                  </>
                )}
              </div>
            </div>
          ) : destinationAddress ? (
            <div className="flex items-start gap-2">
              <MapPin className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-2 text-sm text-foreground">
                {/* Recipient name */}
                {(destinationAddress.name && destinationAddress.name.length > 3 && !destinationAddress.name.match(/^(avenue|street|road|blvd|drive|lane|way|ave|st|rd|dr|ln)$/i)) ? (
                  <p className="mt-0 font-medium leading-5">
                    {destinationAddress.name}
                  </p>
                ) : destinationAddress.firstName || destinationAddress.lastName ? (
                  <p className="mt-0 font-medium leading-5">
                    {[destinationAddress.firstName, destinationAddress.lastName].filter(Boolean).join(" ")}
                  </p>
                ) : null}

                {/* Address - max 2 lines */}
                {(() => {
                  const formatted = formatAddress(destinationAddress);
                  return formatted ? (
                    <>
                      <p className="mt-0 leading-5">{formatted.streetLine}</p>
                      <p className="mt-0 leading-5">{formatted.locationLine}</p>
                    </>
                  ) : null;
                })()}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No address provided</p>
          )}
        </div>
      </div>
    </div>
  );
}
