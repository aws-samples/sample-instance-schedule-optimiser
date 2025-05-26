// this file is used to export types from the API function types to other packages in this repo

export { BodyReturnType as GetPricing } from './functions/getCurrentApplicationCost';
export { BodyReturnType as GetRecommendations } from './functions/getRecommendations';
export type RuntimeConfig = {
  region: string;
  identityPoolId: string;
  userPoolId: string;
  userPoolWebClientId: string;
  apiUrl: string;
};
