export async function charge({ decline = false } = {}) {
  return { status: decline ? 'declined' : 'success' };
}
