import { z } from 'zod';
import { createPayee } from './bankApi.js';

export const addPayeeInputSchema = {
  payeeType: z.enum(['utility', 'contact']).describe('Type of payee being added'),
  name: z
    .string()
    .describe(
      'For payeeType "utility": one of "electricity bill" or "gas bill". ' +
        'For payeeType "contact": the contact\'s name, e.g. "Lisa Laurent".'
    ),
  accountNumber: z
    .string()
    .optional()
    .describe('Required for payeeType "utility": the utility account number (8-12 uppercase letters/digits), e.g. "BT2221801".'),
  iban: z
    .string()
    .optional()
    .describe('Required for payeeType "contact": the contact\'s IBAN, e.g. "IE12BOFI90000112777777".'),
};

export async function addPayee(params, subject) {
  const { payeeType, name, accountNumber, iban } = params;

  if (payeeType === 'utility') {
    return createPayee({ payeeType, name, accountNumber }, subject);
  }

  if (payeeType === 'contact') {
    return createPayee({ payeeType, name, iban }, subject);
  }

  throw new Error(`Unsupported payeeType: ${payeeType}`);
}
