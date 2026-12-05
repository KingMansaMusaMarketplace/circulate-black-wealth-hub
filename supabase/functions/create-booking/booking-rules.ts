export interface BookableService {
  business_id: string;
  is_active: boolean | null;
  price: number;
  duration_minutes: number;
}

/** A listed service can only be booked for its own business and while active. */
export function serviceBookingError(service: BookableService | null, businessId: string): string | null {
  if (!service || service.business_id !== businessId) return "Service not found for this business";
  if (service.is_active !== true) return "This service is not currently available";
  if (!Number.isFinite(service.price) || service.price < 0) return "This service has an invalid price";
  if (!Number.isInteger(service.duration_minutes) || service.duration_minutes < 1 || service.duration_minutes > 1440) {
    return "This service has an invalid duration";
  }
  return null;
}
