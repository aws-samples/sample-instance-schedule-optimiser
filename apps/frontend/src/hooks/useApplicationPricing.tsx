import { useGetPricing } from '../providers/Api';

export default function useApplicationPricing(applicationId: string) {
  const pricing = useGetPricing();
  const applicationPricing = pricing.data ? pricing.data[applicationId] : undefined;
  if (pricing.data && !pricing.data[applicationId]) {
    console.log(`${applicationId} not in pricing data`, Object.keys(pricing.data));
  }
  return {
    isLoading: pricing.isLoading,
    isError: pricing.isError,
    data: applicationPricing,
  };
}
