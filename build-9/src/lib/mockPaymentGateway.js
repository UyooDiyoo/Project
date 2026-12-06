export async function charge({ decline = false } = {}) {
  return { status: decline ? 'declined' : 'success' };
}

export async function refund({ amountCents } = {}) {
  return { status: 'refunded', amountCents };
}

export const mockPaymentGateway = Object.freeze({ charge, refund });
