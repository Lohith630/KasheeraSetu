export async function apiFetch<T>(
  url: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new Error(`Unexpected response (${res.status})`);
  }

  if (!res.ok) {
    throw new Error(String(data.error || `Request failed with status ${res.status}`));
  }

  return data as T;
}

export function calculateClientMilkPreview(
  litres: number,
  fat: number,
  snf: number,
  rule: {
    base_rate: number;
    fat_rate: number;
    snf_rate: number;
    incentive_amount: number;
    min_fat: number;
    min_snf: number;
    min_fat_normal: number;
    max_fat_normal: number;
    min_snf_normal: number;
    max_snf_normal: number;
  }
) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const fatBonusPerL = r2((fat - rule.min_fat) * rule.fat_rate);
  const snfBonusPerL = r2((snf - rule.min_snf) * rule.snf_rate);
  const pricePerLitre = Math.max(20, r2(rule.base_rate + fatBonusPerL + snfBonusPerL));
  const totalPrice = r2(litres * pricePerLitre);
  const totalIncentive = r2(litres * rule.incentive_amount);
  const finalPayment = r2(totalPrice + totalIncentive);
  const abnormal =
    fat < rule.min_fat_normal ||
    fat > rule.max_fat_normal ||
    snf < rule.min_snf_normal ||
    snf > rule.max_snf_normal;

  return {
    fatBonusPerL,
    snfBonusPerL,
    pricePerLitre,
    totalPrice,
    totalIncentive,
    finalPayment,
    abnormal,
  };
}
