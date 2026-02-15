/**
 * RealEstateService
 * Integrates with RentCast (rentals) and ATTOM (sales) APIs.
 * Uses process.env for API keys. Falls back to mock mode when keys are missing.
 */

// ============================================
// RentCast API - Rental & Listing Structures
// ============================================

export interface RentCastListingAgent {
  name?: string;
  phone?: string;
  email?: string;
  website?: string;
}

export interface RentCastListingOffice {
  name?: string;
  phone?: string;
  email?: string;
  website?: string;
}

export interface RentCastHOA {
  fee?: number;
}

export interface RentalProperty {
  id: string;
  formattedAddress: string;
  addressLine1?: string;
  addressLine2?: string;
  city: string;
  state: string;
  zipCode: string;
  county?: string;
  latitude?: number;
  longitude?: number;
  propertyType?: string;
  bedrooms?: number;
  bathrooms?: number;
  squareFootage?: number;
  lotSize?: number;
  yearBuilt?: number;
  price: number; // rent amount
  status?: 'Active' | 'Inactive';
  listingType?: string;
  listedDate?: string;
  removedDate?: string;
  createdDate?: string;
  daysOnMarket?: number;
  hoa?: RentCastHOA;
  listingAgent?: RentCastListingAgent;
  listingOffice?: RentCastListingOffice;
}

// ============================================
// ATTOM API - Sale Property Structures
// ============================================

export interface AttomIdentifier {
  obPropId?: string;
  fips?: string;
  apn?: string;
  attomId?: number;
}

export interface AttomAddress {
  country?: string;
  countrySubd?: string;
  line1?: string;
  line2?: string;
  locality?: string;
  postalCode?: string;
  oneLine?: string;
}

export interface AttomBuilding {
  size?: { universalSize?: number; bldgSize?: number; livingSize?: number };
  rooms?: { beds?: number; bathstotal?: number };
}

export interface SaleProperty {
  identifier?: AttomIdentifier;
  address?: AttomAddress;
  building?: AttomBuilding;
  area?: { county?: string; munname?: string };
  vintage?: { lastModified?: string; pubDate?: string };
  // Sale-specific: listed price (ATTOM / combined sources)
  price?: number;
  saleAmount?: number;
  // Normalized for our use - listing price for offer calculation
  listingPrice: number;
}

// Extended type with offer estimate appended by our service
export interface SalePropertyWithOffer extends SaleProperty {
  offerEstimate: number | null;
}

// ============================================
// Unified response for fetchMatchedProperties
// ============================================

export type MatchedRentalProperty = RentalProperty;
export type MatchedSaleProperty = SalePropertyWithOffer;

// ============================================
// API Configuration
// ============================================

const RENTCAST_API_KEY = process.env.RENTCAST_API_KEY;
const ATTOM_API_KEY = process.env.ATTOM_API_KEY;

const isMockMode = !RENTCAST_API_KEY || !ATTOM_API_KEY;

// ============================================
// calculateOfferPrice
// ============================================

/**
 * Calculates offer price based on DTI (debt-to-income) ratio.
 * - DTI < 36%: offer = 97% of listing price
 * - 36% ≤ DTI ≤ 43%: offer = 93% of listing price
 * - DTI > 43%: null (not qualified)
 */
export function calculateOfferPrice(
  listingPrice: number,
  income: number,
  debt: number
): number | null {
  if (income <= 0) return null;
  const dti = debt / income;
  const dtiPercent = dti * 100;

  if (dtiPercent < 36) {
    return Math.round(listingPrice * 0.97 * 100) / 100;
  }
  if (dtiPercent <= 43) {
    return Math.round(listingPrice * 0.93 * 100) / 100;
  }
  return null;
}

// ============================================
// Mock Data for Development
// ============================================

function getMockRentalProperties(zip: string): RentalProperty[] {
  return [
    {
      id: 'mock-rent-1',
      formattedAddress: `123 Oak St, Mock City, CA ${zip}`,
      city: 'Mock City',
      state: 'CA',
      zipCode: zip,
      price: 1800,
      bedrooms: 2,
      bathrooms: 1.5,
      squareFootage: 1100,
      status: 'Active',
    },
    {
      id: 'mock-rent-2',
      formattedAddress: `456 Pine Ave, Mock City, CA ${zip}`,
      city: 'Mock City',
      state: 'CA',
      zipCode: zip,
      price: 2400,
      bedrooms: 3,
      bathrooms: 2,
      squareFootage: 1500,
      status: 'Active',
    },
    {
      id: 'mock-rent-3',
      formattedAddress: `789 Elm Blvd, Mock City, CA ${zip}`,
      city: 'Mock City',
      state: 'CA',
      zipCode: zip,
      price: 3200,
      bedrooms: 4,
      bathrooms: 3,
      squareFootage: 2200,
      status: 'Active',
    },
  ];
}

function getMockSaleProperties(zip: string): SaleProperty[] {
  return [
    {
      identifier: { attomId: 1 },
      address: { oneLine: `123 Oak St, Mock City, CA ${zip}` },
      building: { rooms: { beds: 2, bathstotal: 1.5 } },
      listingPrice: 450000,
    },
    {
      identifier: { attomId: 2 },
      address: { oneLine: `456 Pine Ave, Mock City, CA ${zip}` },
      building: { rooms: { beds: 3, bathstotal: 2 } },
      listingPrice: 620000,
    },
    {
      identifier: { attomId: 3 },
      address: { oneLine: `789 Elm Blvd, Mock City, CA ${zip}` },
      building: { rooms: { beds: 4, bathstotal: 3 } },
      listingPrice: 890000,
    },
  ];
}

// ============================================
// API Fetch Helpers
// ============================================

async function fetchRentCastListings(zip: string): Promise<RentalProperty[]> {
  if (isMockMode) {
    return getMockRentalProperties(zip);
  }

  const url = `https://api.rentcast.io/v1/listings/rental/long-term?zipCode=${zip}`;
  const res = await fetch(url, {
    headers: {
      'X-Api-Key': RENTCAST_API_KEY!,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error(`RentCast API error: ${res.status} ${res.statusText}`);
  }

  const data = await res.json();
  return Array.isArray(data) ? data : data.listings ?? data.properties ?? [];
}

async function fetchAttomSaleListings(zip: string): Promise<SaleProperty[]> {
  if (isMockMode) {
    return getMockSaleProperties(zip);
  }

  const url = `https://api.gateway.attomdata.com/propertyapi/v1.0.0/sale/snapshot?postalcode=${zip}`;
  const res = await fetch(url, {
    headers: {
      apikey: ATTOM_API_KEY!,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error(`ATTOM API error: ${res.status} ${res.statusText}`);
  }

  const data = await res.json();
  const properties = data.property ?? data.properties ?? [];
  return properties.map((p: Record<string, unknown>) => ({
    ...p,
    listingPrice: p.saleamt ?? p.price ?? p.listPrice ?? 0,
  }));
}

// ============================================
// fetchMatchedProperties
// ============================================

export interface FetchMatchedPropertiesOptions {
  income: number;
  debt: number;
}

/**
 * Fetches properties matching user financial criteria.
 * - rent: filters where rent < income * 0.3
 * - sale: fetches sale listings and appends offerEstimate via calculateOfferPrice
 */
export async function fetchMatchedProperties(
  type: 'rent' | 'sale',
  zip: string,
  options: FetchMatchedPropertiesOptions
): Promise<MatchedRentalProperty[] | MatchedSaleProperty[]> {
  const { income, debt } = options;
  const maxRent = income * 0.3;

  if (type === 'rent') {
    const listings = await fetchRentCastListings(zip);
    return listings.filter((p) => p.price < maxRent);
  }

  // type === 'sale'
  const listings = await fetchAttomSaleListings(zip);
  return listings.map((p) => {
    const listingPrice = p.listingPrice ?? p.price ?? 0;
    const offerEstimate = calculateOfferPrice(listingPrice, income, debt);
    return {
      ...p,
      listingPrice,
      offerEstimate,
    } as SalePropertyWithOffer;
  });
}

export { isMockMode };
