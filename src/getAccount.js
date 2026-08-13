import { getAccount as fetchAccount } from './bankApi.js';

export const getAccountInputSchema = {};

export async function getAccount() {
  return fetchAccount();
}
