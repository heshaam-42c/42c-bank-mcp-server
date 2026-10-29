import { getAccountPayees as fetchPayees } from './bankApi.js';

export const getPayeesInputSchema = {};

export async function getPayees(subject) {
  return fetchPayees(subject);
}
