import { getAccountBalances as fetchBalances } from './bankApi.js';

export const getBalancesInputSchema = {};

export async function getBalances() {
  return fetchBalances();
}
