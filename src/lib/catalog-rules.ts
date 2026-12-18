/**
 * SKU format: letters, digits and . _ / - * + (no spaces). Brand codes such as
 * Samsonite's "AQ8*09001" use "*", so it must be allowed. SKUs are stored in upper case.
 */
export const SKU_PATTERN = /^[A-Za-z0-9._/*+-]+$/;
export const isValidSku = (v: string) => SKU_PATTERN.test(v.trim());
