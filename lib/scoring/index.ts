export const pillars = { air: "Air quality", walk: "Walkability", quake: "Earthquake activity", flood: "River discharge" } as const;
export type Pillar = keyof typeof pillars;
export const pillarKeys = Object.keys(pillars) as Pillar[];
export type Weights = Record<Pillar, number>;
export type Scores = Record<Pillar, number | null>;
export const defaults: Weights = { air: 30, walk: 30, quake: 20, flood: 20 };
export const categoryWeights = { grocery: 20, transport: 20, health: 15, education: 15, dining: 10, recreation: 10, services: 10 } as const;
export type Category = keyof typeof categoryWeights;
export const categories = Object.keys(categoryWeights) as Category[];
export const categoryNames: Record<Category, string> = {
  grocery: "Groceries", transport: "Public transport", health: "Healthcare", education: "Education",
  dining: "Dining", recreation: "Recreation", services: "Essential services",
};

export const clamp = (value: number) => Math.min(100, Math.max(0, value));
export const classify = (score: number) => score >= 80 ? "Excellent" : score >= 60 ? "Good" : score >= 40 ? "Moderate" : score >= 20 ? "Poor" : "Very Poor";
export function aqiClass(aqi: number) {
  return aqi <= 50 ? "Good" : aqi <= 100 ? "Moderate" : aqi <= 150 ? "Unhealthy for Sensitive Groups" :
    aqi <= 200 ? "Unhealthy" : aqi <= 300 ? "Very Unhealthy" : "Hazardous";
}

export function airScore(aqi: number) {
  const points = [[0, 100], [50, 85], [100, 65], [150, 45], [200, 25], [300, 10], [500, 0]];
  const value = Math.min(500, Math.max(0, aqi));
  const index = points.findIndex(([x], i) => i > 0 && value <= x);
  const [x, score] = points[index - 1];
  const [end, nextScore] = points[index];
  return score + (nextScore - score) * (value - x) / (end - x);
}

export function walkScore(amenities: { category: Category; distance: number }[]) {
  return Math.round(categories.reduce((sum, category) => {
    const decay = amenities.filter(item => item.category === category).map(item => Math.exp(-item.distance / 650))
      .sort((a, b) => b - a).slice(0, 4);
    return sum + categoryWeights[category] * (0.75 * (decay[0] ?? 0) + 0.25 * decay.reduce((a, b) => a + b, 0) / 4);
  }, 0));
}

export function earthquakeScore(events: { magnitude: number; distance: number }[]) {
  const activity = events.reduce((sum, event) => sum +
    Math.min(25, 2 ** (event.magnitude - 4)) * Math.exp(-event.distance / 80000), 0);
  return clamp(100 * Math.exp(-activity / 24));
}

export function percentile(value: number, history: number[]) {
  return history.length ? 100 * history.reduce((count, sample) => count + (sample < value ? 1 : sample === value ? 0.5 : 0), 0) / history.length : null;
}
export const floodClass = (rank: number) => rank < 75 ? "Normal" : rank < 90 ? "Elevated" : rank <= 95 ? "High" : "Very High";
export const floodScore = (rank: number) => rank < 75 ? 100 - rank * 0.2 : clamp(85 - (rank - 75) * 3);

export function normalize(weights: Weights): Weights {
  const values = pillarKeys.map(key => Number.isFinite(weights[key]) ? clamp(weights[key]) : 0);
  const total = values.reduce((sum, value) => sum + value, 0);
  return total ? { air: 100 * values[0] / total, walk: 100 * values[1] / total, quake: 100 * values[2] / total, flood: 100 * values[3] / total } : defaults;
}

export function overall(scores: Scores, weights = defaults) {
  const normalized = normalize(weights);
  const missing = pillarKeys.filter(key => scores[key] === null || !Number.isFinite(scores[key]));
  const available = pillarKeys.filter(key => !missing.includes(key));
  const originalCoverage = available.reduce((sum, key) => sum + defaults[key], 0);
  const coverage = available.reduce((sum, key) => sum + normalized[key], 0);
  const score = originalCoverage < 60 || coverage < 59.999999 ? null :
    Math.round(available.reduce((sum, key) => sum + clamp(scores[key] ?? 0) * normalized[key], 0) / coverage);
  return { score, coverage: Math.round(coverage), originalCoverage, missing, provisional: missing.length > 0 && score !== null };
}
