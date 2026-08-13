import { getAccountTransactions as fetchTransactions } from './bankApi.js';

export const getTransactionsInputSchema = {};

export async function getTransactions() {
  return fetchTransactions();
}
