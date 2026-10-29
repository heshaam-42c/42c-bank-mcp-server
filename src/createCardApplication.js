import { z } from 'zod';
import { createCardApplication as postCardApplication } from './bankApi.js';

export const createCardApplicationInputSchema = {
  delivery: z.enum(['post', 'collect']).optional().describe('How the card should be delivered'),
};

export async function createCardApplication(params, subject) {
  return postCardApplication(params, subject);
}
