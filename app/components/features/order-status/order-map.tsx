"use client";

import { CheckoutMap } from "../checkout-map";
import type { OrderAddress, OrderLocation } from "./types";

interface OrderMapProps {
  destinationAddress?: OrderAddress;
  location?: OrderLocation;
  destinationType?: string;
}

export function OrderMap({ destinationAddress, location, destinationType }: OrderMapProps) {
  const isPickup = destinationType === "pick_up";
  
  // Get the address to display
  const address = isPickup ? location?.address : destinationAddress;
  
  if (!address) return null;

  // Transform to CheckoutMap format
  const mapLocation = {
    latitude: address.latitude,
    longitude: address.longitude,
    name: isPickup ? location?.name : (address.name || "Shipping Address"),
    address: {
      address1: address.address1,
      city: address.city,
      state: address.state,
      zipCode: address.zipCode,
      countryCode: address.countryCode,
    },
  };

  return (
    // space-y-6, matching the card's section gap, so the map box sits 24px
    // from its heading and 24px from the section below — even on both sides.
    <div className="space-y-6 overflow-hidden">
      <h3 className="text-base font-medium text-foreground">
        {isPickup ? "Pickup Location" : "Shipping Address"}
      </h3>

      {/* CheckoutMap draws its own rounded border — no wrapper border, which
          rendered as a doubled 2px edge. */}
      <CheckoutMap
        locations={[mapLocation]}
        fulfillmentType={isPickup ? "pick_up" : "ship"}
        className="h-48 w-full sm:h-56"
      />
    </div>
  );
}
