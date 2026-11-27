export const FACILITY_PROFILES = [
  {
    type: 'Residential',
    daytimeSelfUse: 0.35,
    sizingGenerationShare: 0.60,
    loadAssumption: 'Lower daytime occupancy; more generation may be exported.',
  },
  {
    type: 'Commercial Building',
    daytimeSelfUse: 0.70,
    sizingGenerationShare: 0.75,
    loadAssumption: 'Moderate to high daytime HVAC, lighting, and business loads.',
  },
  {
    type: 'Industrial Plant',
    daytimeSelfUse: 0.85,
    sizingGenerationShare: 0.85,
    loadAssumption: 'Long operating hours and machinery loads increase daytime use.',
  },
  {
    type: 'School / Institution',
    daytimeSelfUse: 0.60,
    sizingGenerationShare: 0.60,
    loadAssumption: 'School-day schedule with reduced use on nights, weekends, and breaks.',
  },
  {
    type: 'Resort / Hotel',
    daytimeSelfUse: 0.75,
    sizingGenerationShare: 0.80,
    loadAssumption: 'Occupancy, cooling, kitchens, and continuous common-area loads.',
  },
] as const;

export type FacilityType = (typeof FACILITY_PROFILES)[number]['type'];

export const SOLAR_ESTIMATOR_ASSUMPTIONS = {
  // Country-average practical PVOUT from the World Bank / ESMAP Global Solar Atlas.
  // PVOUT is modeled energy output; do not apply a second generic system-loss factor.
  philippinesPvoutKwhPerKwpPerDay: 3.93,
  retailRatePhpPerKwh: 12,
  // Editable illustration only: actual net-metering credits use the host DU's blended generation cost.
  exportCreditPhpPerKwh: 5.5,
  annualDegradation: 0.005,
  // DOE 2022–2024 wind/solar combined margin for the Luzon–Visayas grid.
  co2GridFactorTonnesPerMwh: 0.7446,
  daysPerYear: 365,
  netMeteringIndicativeLimitKw: 100,
} as const;

export interface SolarEstimate {
  systemKwp: number;
  monthlyGenerationKwh: number;
  directUseKwh: number;
  exportKwh: number;
  directUseSavingsPhp: number;
  exportCreditPhp: number;
  monthlySavingsPhp: number;
  cumulative25YearSavingsPhp: number;
  annualCo2OffsetTonnes: number;
  monthlyConsumptionKwh: number;
  facilityProfile: (typeof FACILITY_PROFILES)[number];
  exceedsIndicativeNetMeteringLimit: boolean;
}

export function estimateSolarSavings(monthlyBillPhp: number, facilityType: FacilityType): SolarEstimate {
  const assumptions = SOLAR_ESTIMATOR_ASSUMPTIONS;
  const facilityProfile = FACILITY_PROFILES.find((profile) => profile.type === facilityType) ?? FACILITY_PROFILES[0];
  const monthlyConsumptionKwh = monthlyBillPhp / assumptions.retailRatePhpPerKwh;
  const monthlyYieldPerKwp = assumptions.philippinesPvoutKwhPerKwpPerDay * assumptions.daysPerYear / 12;
  const rawSystemKwp = (monthlyConsumptionKwh * facilityProfile.sizingGenerationShare) / monthlyYieldPerKwp;
  const systemKwp = Math.max(0.1, Math.round(rawSystemKwp * 10) / 10);
  const monthlyGenerationKwh = systemKwp * monthlyYieldPerKwp;

  function savingsForMonthlyGeneration(generationKwh: number) {
    const directUseKwh = Math.min(
      monthlyConsumptionKwh,
      generationKwh * facilityProfile.daytimeSelfUse,
    );
    const exportKwh = Math.max(0, generationKwh - directUseKwh);
    const directUseSavingsPhp = directUseKwh * assumptions.retailRatePhpPerKwh;
    const exportCreditPhp = exportKwh * assumptions.exportCreditPhpPerKwh;
    return { directUseKwh, exportKwh, directUseSavingsPhp, exportCreditPhp, monthlySavingsPhp: directUseSavingsPhp + exportCreditPhp };
  }

  const firstYear = savingsForMonthlyGeneration(monthlyGenerationKwh);
  let cumulative25YearSavingsPhp = 0;
  for (let year = 0; year < 25; year += 1) {
    const degradedGeneration = monthlyGenerationKwh * (1 - assumptions.annualDegradation) ** year;
    cumulative25YearSavingsPhp += savingsForMonthlyGeneration(degradedGeneration).monthlySavingsPhp * 12;
  }

  const annualCo2OffsetTonnes =
    (monthlyGenerationKwh * 12 * assumptions.co2GridFactorTonnesPerMwh) / 1000;

  return {
    systemKwp,
    monthlyGenerationKwh: Math.round(monthlyGenerationKwh),
    directUseKwh: Math.round(firstYear.directUseKwh),
    exportKwh: Math.round(firstYear.exportKwh),
    directUseSavingsPhp: Math.round(firstYear.directUseSavingsPhp),
    exportCreditPhp: Math.round(firstYear.exportCreditPhp),
    // Keep the displayed breakdown consistent with the displayed total.
    monthlySavingsPhp: Math.round(firstYear.directUseSavingsPhp) + Math.round(firstYear.exportCreditPhp),
    cumulative25YearSavingsPhp: Math.round(cumulative25YearSavingsPhp),
    annualCo2OffsetTonnes: Math.round(annualCo2OffsetTonnes * 100) / 100,
    monthlyConsumptionKwh: Math.round(monthlyConsumptionKwh),
    facilityProfile,
    exceedsIndicativeNetMeteringLimit: systemKwp > assumptions.netMeteringIndicativeLimitKw,
  };
}
