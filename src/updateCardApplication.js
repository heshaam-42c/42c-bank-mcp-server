import { z } from 'zod';
import { updateCardApplication as putCardApplication } from './bankApi.js';

const addressSchema = z.object({
  addressLine: z
    .array(z.string().min(1).max(70))
    .max(5)
    .optional()
    .describe('Free-format address lines, e.g. ["101 Avenue de Nice", "Cagnes sur mer", "Nice"]'),
  postCode: z.string().min(1).max(16).describe('Postal code'),
  country: z.string().length(2).describe('ISO 3166-1 alpha-2 country code, e.g. "FR"'),
});

export const updateCardApplicationInputSchema = {
  referenceId: z.number().int().min(0).describe('The credit card application reference ID to update'),
  delivery: z.enum(['post', 'collect']).optional().describe('How the card should be delivered'),
  postalAddress: addressSchema.optional().describe('Delivery address, required when delivery is "post"'),
};

export async function updateCardApplication(params, subject) {
  const { referenceId, ...update } = params;
  return putCardApplication(referenceId, update, subject);
}
