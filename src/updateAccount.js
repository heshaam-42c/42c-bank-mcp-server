import { z } from 'zod';
import { updateAccount as putAccount } from './bankApi.js';

export const updateAccountInputSchema = {
  paperStatements: z.boolean().optional().describe('Whether to receive paper statements'),
  cardActivityAlerts: z.boolean().optional().describe('Whether to receive card activity alerts'),
  smsNotifications: z.boolean().optional().describe('Whether to receive SMS notifications'),
  accountType: z.string().optional().describe('The account type'),
};

export async function updateAccount(params, subject) {
  return putAccount(params, subject);
}
