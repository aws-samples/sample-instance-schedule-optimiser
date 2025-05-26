const aud = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });

export function displayPrice(amount: number) {
  return aud.format(amount);
}

export function displayAmountSaved(seconds: number, pricePerHour: number) {
  const totalSavingsPerHour = calculatePricePerHour(seconds, pricePerHour);
  return displayPrice(totalSavingsPerHour);
}

export function calculateSecondsSaved(periods: { to: number; from: number }[]) {
  let currentTotalSeconds = 0;
  periods.forEach((recommendation) => {
    currentTotalSeconds += recommendation.to - recommendation.from;
  });
  return currentTotalSeconds;
}

export function calculatePricePerHour(seconds: number, pricePerHour: number) {
  const hours = seconds / (60 * 60);
  return hours * pricePerHour;
}
