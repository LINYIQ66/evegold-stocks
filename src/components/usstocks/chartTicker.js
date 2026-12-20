// Only allow an unqualified US equity ticker, including share classes.
export function chartTicker(value) {
  if (typeof value !== "string" || !/^[A-Za-z][A-Za-z0-9]{0,9}(?:[.-][A-Za-z0-9]{1,4})?$/.test(value)) return null;
  return value.toUpperCase();
}
