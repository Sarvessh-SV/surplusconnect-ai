/**
 * Strictly isolated illustrative demonstration dataset for the public Surplus Tour (/tour).
 * Never persisted to the production database or mixed into authenticated dashboard queries.
 */

export const TOUR_SECTIONS = [
  { id: 1, key: "intro", label: "Introduction" },
  { id: 2, key: "business", label: "Business / Donor" },
  { id: 3, key: "recipient", label: "Recipient Organization" },
  { id: 4, key: "ai-matching", label: "AI & Fallback Matching" },
  { id: 5, key: "delivery", label: "Delivery Partners" },
  { id: 6, key: "sponsor", label: "Sponsors" },
  { id: 7, key: "impact", label: "Impact" },
  { id: 8, key: "get-started", label: "Get Started" },
] as const;

export const TOUR_DEMO_INVENTORY = {
  id: "demo-lot-01",
  title: "Vegetable Biryani & Fresh Bakery Pack (Sample)",
  businessName: "GreenHarvest Kitchen (Illustrative Business)",
  category: "Prepared Meals",
  quantityKg: 30,
  servingsEstimate: 75,
  storageRequirement: "Refrigerated (0°C to 4°C)",
  expiryLabel: "14 hours remaining",
  safetyStatus: "Safety Checks Passed",
  packaging: "Sealed stainless food-grade containers",
  locationLabel: "Mylapore, Chennai (PIN 600004)",
  image: "/media/prepared-meals.jpg",
  safetyNotes: [
    "Temperature logged at preparation: 3.4°C",
    "Shelf-life window verified (> 6h minimum rule)",
    "Compatible with refrigerated & community kitchen cold rooms",
  ],
} as const;

export const TOUR_DEMO_RECIPIENT = {
  organizationName: "HopeKitchen Shelter (Illustrative NGO)",
  type: "Community Kitchen",
  locationLabel: "Adyar, Chennai (PIN 600020)",
  dailyCapacityKg: 150,
  openCapacityKg: 65,
  storageFacilities: ["Ambient", "Refrigerated"],
  sampleOffers: [
    {
      id: "demo-offer-1",
      title: "Vegetable Biryani & Bakery Pack",
      donor: "GreenHarvest Kitchen",
      kg: 20,
      distanceKm: 4.2,
      storage: "Refrigerated",
      matchScore: 94,
    },
    {
      id: "demo-offer-2",
      title: "Whole-Grain Bread & Croissants",
      donor: "Mylapore Artisan Bakers",
      kg: 10,
      distanceKm: 5.8,
      storage: "Ambient",
      matchScore: 89,
    },
  ],
} as const;

export const TOUR_AI_STANDARD_STEPS = [
  "Business lists surplus inventory with weight, storage, and expiry",
  "Food safety rules check expiry margin and storage suitability",
  "Nearby verified organizations are identified automatically",
  "Distance, receiving capacity, and storage fit are evaluated",
  "Eligible recipients are ranked transparently by match score",
  "Clear match suggestions and split options are presented",
] as const;

export const TOUR_FALLBACK_STEPS = [
  {
    radius: "10 km Primary Search",
    status: "No single recipient has 30 kg refrigerated capacity open",
  },
  {
    radius: "25 km Expanded Search",
    status: "Found two compatible verified organizations nearby",
  },
  {
    radius: "Split Allocation Active",
    status: "Allocated 20 kg to HopeKitchen + 10 kg to St. Mary Care Home",
  },
  {
    radius: "Safety Rule Priority",
    status: "Time-sensitive items are never delayed waiting for future matches",
  },
] as const;

export const TOUR_DELIVERY_STAGES = [
  { step: "Assigned", detail: "Verified Courier claims 20 kg refrigerated pickup" },
  { step: "Pickup OTP", detail: "Donor confirms handover (Temp: 3.2°C logged)" },
  { step: "In Transit", detail: "4.2 km OSRM route active (~14 min ETA)" },
  { step: "Delivered", detail: "Recipient signs handover proof (POD)" },
] as const;

export const TOUR_SPONSOR_SAMPLE = {
  campaignTitle: "Sponsor 30 kg Cold-Chain Food Rescue Route (Sample)",
  routeLabel: "GreenHarvest Kitchen → HopeKitchen Shelter (4.2 km)",
  targetUsd: 24.0,
  currentFundedUsd: 16.0,
  mealsFundedEst: 75,
  disclaimer:
    "Illustrative funding preview only — no PayPal transaction or real money charge occurs during the tour.",
} as const;

export const TOUR_ILLUSTRATIVE_IMPACT = {
  badge: "Illustrative Demo Metrics",
  foodRedistributedKg: 1240,
  donationsCompleted: 64,
  organizationsSupported: 18,
  deliveriesCompleted: 59,
  co2eAvoidedKg: 3100,
} as const;

