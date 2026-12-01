const FACTORY_ERROR_MESSAGES = Object.freeze({
  CONFLICT: (response) => response?.message || 'This record conflicts with current Factory data.',
  CANCEL_AFTER_CUTTING_REQUIRES_OVERRIDE: (response) => response?.message || 'Cancellation after cutting requires a management override reason.',
  IDEMPOTENCY_CONFLICT: 'This submission key was already used for a different request. Reopen the form before trying again.',
  FORBIDDEN: 'Your Factory role does not allow this action.',
  LAB_NOT_APPROVED: 'The fabric lot must be approved and released before issue.',
  NOT_FOUND: 'The requested Factory record could not be found.',
  QTY_EXCEEDS_ELIGIBLE: (response) => {
    const eligible = response?.eligible ?? response?.details?.eligible;
    const requested = response?.requested ?? response?.details?.requested;
    if (Number.isFinite(Number(eligible)) && Number.isFinite(Number(requested))) {
      return `Only ${eligible} pcs eligible, requested ${requested}.`;
    }
    return response?.message || 'The requested quantity exceeds the eligible quantity.';
  },
  VERSION_CONFLICT: 'This record changed in another session. Reload the latest version before saving.',
  VALIDATION_ERROR: 'Check the highlighted fields and try again.',
});

export const factoryErrorMessage = (error) => {
  const response = error?.response?.data;
  const mapped = FACTORY_ERROR_MESSAGES[response?.code || error?.code];
  if (typeof mapped === 'function') return mapped(response);
  return mapped || response?.message || error?.message || 'Factory request failed.';
};

export const factoryFieldErrors = (error) => {
  const details = error?.response?.data?.details;
  if (!Array.isArray(details)) return {};
  return Object.fromEntries(details
    .filter((entry) => entry?.field)
    .map((entry) => [entry.field, entry.message || 'Invalid value']));
};
