function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSearchRegex(value, maxLength = 120) {
  const cleaned = String(value || '').trim().slice(0, maxLength);
  if (!cleaned) return null;
  return new RegExp(escapeRegex(cleaned), 'i');
}

module.exports = {
  escapeRegex,
  buildSearchRegex
};
