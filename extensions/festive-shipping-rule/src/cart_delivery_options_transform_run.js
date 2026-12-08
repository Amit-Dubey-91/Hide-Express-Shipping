// @ts-check

/**
 * @typedef {import("../generated/api").CartDeliveryOptionsTransformRunInput} CartDeliveryOptionsTransformRunInput
 * @typedef {import("../generated/api").CartDeliveryOptionsTransformRunResult} CartDeliveryOptionsTransformRunResult
 * @typedef {import("../generated/api").CartDeliveryOption} CartDeliveryOption
 * @typedef {import("../generated/api").Operation} Operation
 */

/**
 * @type {CartDeliveryOptionsTransformRunResult}
 */
const NO_CHANGES = {
  operations: [],
};

/**
 * Matches "express" as a standalone word (case-insensitive), allowing
 * delimiters such as spaces, hyphens, or underscores (e.g. "Express",
 * "Express Shipping", "Express Delivery", "EXPRESS_SHIPPING") while avoiding
 * unrelated words like "Expression".
 */
const EXPRESS_PATTERN = /(?:^|[^a-z0-9])express(?:[^a-z0-9]|$)/i;

/**
 * Checks whether a string value matches the Express shipping pattern.
 *
 * @param {string | null | undefined} value
 * @returns {boolean}
 */
function matchesExpress(value) {
  return typeof value === "string" && EXPRESS_PATTERN.test(value);
}

/**
 * Determines whether a delivery option represents an Express shipping method
 * based on its title or code.
 *
 * @param {Pick<CartDeliveryOption, "title" | "code"> | null | undefined} option
 * @returns {boolean}
 */
function isExpressOption(option) {
  if (!option) {
    return false;
  }

  return matchesExpress(option.title) || matchesExpress(option.code);
}

/**
 * Delivery Customization Function entry point.
 *
 * Reads the merchant-controlled `festive_day_active` boolean from the
 * app-owned `$app:store_settings` metaobject (`default` handle). When enabled,
 * hides every Express delivery option across all cart delivery groups.
 *
 * Note on single-option edge case: If Express is the only available option,
 * this Function still hides it per specification; merchants should ensure a
 * non-Express fallback (such as Standard) is configured in shipping profiles.
 *
 * @param {CartDeliveryOptionsTransformRunInput} input
 * @returns {CartDeliveryOptionsTransformRunResult}
 */
export function cartDeliveryOptionsTransformRun(input) {
  const festiveDayActive =
    input?.shop?.festiveSettings?.festiveDayActive?.jsonValue;

  // Fail open: only hide Express options when the flag is strictly boolean true.
  if (festiveDayActive !== true) {
    return NO_CHANGES;
  }

  const deliveryGroups = input?.cart?.deliveryGroups ?? [];
  if (deliveryGroups.length === 0) {
    return NO_CHANGES;
  }

  /** @type {Set<string>} */
  const hiddenHandles = new Set();

  /** @type {Operation[]} */
  const operations = [];

  for (const group of deliveryGroups) {
    const deliveryOptions = group?.deliveryOptions ?? [];
    for (const option of deliveryOptions) {
      if (
        typeof option?.handle === "string" &&
        option.handle.length > 0 &&
        isExpressOption(option) &&
        !hiddenHandles.has(option.handle)
      ) {
        hiddenHandles.add(option.handle);
        operations.push({
          deliveryOptionHide: {
            deliveryOptionHandle: option.handle,
          },
        });
      }
    }
  }

  return operations.length > 0 ? { operations } : NO_CHANGES;
}
