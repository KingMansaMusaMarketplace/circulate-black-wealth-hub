import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { serviceBookingError } from "./booking-rules.ts";

const service = { business_id: "business-1", is_active: true, price: 80, duration_minutes: 45 };

Deno.test("a service cannot be paired with another business's payment destination", () => {
  assertEquals(serviceBookingError(service, "business-1"), null);
  assertEquals(serviceBookingError({ ...service, business_id: "business-2" }, "business-1"), "Service not found for this business");
});

Deno.test("inactive services cannot be booked", () => {
  assertEquals(serviceBookingError({ ...service, is_active: false }, "business-1"), "This service is not currently available");
  assertEquals(serviceBookingError({ ...service, is_active: null }, "business-1"), "This service is not currently available");
});

Deno.test("service price and duration must be usable", () => {
  assertEquals(serviceBookingError({ ...service, price: -1 }, "business-1"), "This service has an invalid price");
  assertEquals(serviceBookingError({ ...service, duration_minutes: 0 }, "business-1"), "This service has an invalid duration");
  assertEquals(serviceBookingError({ ...service, duration_minutes: 1441 }, "business-1"), "This service has an invalid duration");
});
