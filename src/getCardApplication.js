import { getCardApplication as fetchCardApplication } from './bankApi.js';

export const getCardApplicationInputSchema = {};

export async function getCardApplication(subject) {
  return fetchCardApplication(subject);
}
