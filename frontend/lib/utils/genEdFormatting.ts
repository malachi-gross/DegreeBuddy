// lib/utils/genEdFormatting.ts

/**
 * Formats gen ed fulfillments to show Focus Capacity requirements as ORed options
 * while keeping other gen ed requirements as separate items
 */
export function formatGenEdFulfillments(fulfillments: string[]): Array<{
  text: string;
  isFocusCapacity: boolean;
  originalCodes: string[];
}> {
  if (!fulfillments || fulfillments.length === 0) {
    return [];
  }

  // Separate FC requirements from other gen ed requirements
  const fcRequirements = fulfillments.filter(code => code.startsWith('FC-'));
  const otherRequirements = fulfillments.filter(code => !code.startsWith('FC-'));

  const result: Array<{
    text: string;
    isFocusCapacity: boolean;
    originalCodes: string[];
  }> = [];

  // Add non-FC requirements as individual items
  otherRequirements.forEach(code => {
    result.push({
      text: code,
      isFocusCapacity: false,
      originalCodes: [code]
    });
  });

  // Add FC requirements as a single ORed item if there are multiple
  if (fcRequirements.length > 0) {
    if (fcRequirements.length === 1) {
      result.push({
        text: fcRequirements[0],
        isFocusCapacity: true,
        originalCodes: fcRequirements
      });
    } else {
      result.push({
        text: fcRequirements.join(' OR '),
        isFocusCapacity: true,
        originalCodes: fcRequirements
      });
    }
  }

  return result;
}

/**
 * Get display color classes for gen ed fulfillment badges
 */
export function getGenEdBadgeClasses(isFocusCapacity: boolean): string {
  if (isFocusCapacity) {
    return 'bg-orange-100 text-orange-800';
  }
  return 'bg-purple-100 text-purple-800';
}