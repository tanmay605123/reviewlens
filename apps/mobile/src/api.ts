import { createReviewLensClient } from "@reviewlens/shared";

export const MOBILE_API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

let inMemoryToken: string | null = null;

export function getMobileToken(): string | null {
  return inMemoryToken;
}

export function setMobileToken(token: string | null): void {
  inMemoryToken = token;
}

export const mobileApi = createReviewLensClient({
  baseUrl: MOBILE_API_BASE_URL,
  getToken: () => getMobileToken(),
});
